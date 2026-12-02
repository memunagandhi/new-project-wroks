"""Location-led website for a multi-branch dental clinic (FICTIONAL clinic: names, addresses, phone numbers and hours are made up).

One data model links each branch to the services it offers, and branch pages, service pages and the enquiry form all read from it,
so a visitor cannot ask a branch for a service it does not provide. Opening hours are stored per branch and weekday (split shifts and
closed days included) and a live "Open now / Closed" badge is shown in Indian time.

Enquiry only: the form asks for a preferred time but never promises a slot. No reviews, no medical claims.
Run:  ADMIN_PASSWORD=<10+ chars> SECRET_KEY=<24+ chars> python app.py
"""
import csv
import hmac
import io
import os
import re
import secrets
import sqlite3
import time
from datetime import date, datetime, timedelta, timezone
from urllib.parse import quote

from flask import Flask, Response, abort, g, redirect, render_template, request, session, url_for

IST = timezone(timedelta(hours=5, minutes=30))          # India has no daylight saving, so a fixed offset is exact
DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
WINDOWS = ["Morning (9-12)", "Afternoon (12-4)", "Evening (4-8)"]
STATUSES = ["new", "contacted", "closed"]
MOBILE = re.compile(r"^(?:\+?91|0)?([6-9]\d{9})$")
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MIN_PASSWORD, MIN_SECRET = 10, 24
BOOK_AHEAD_DAYS = 60

SCHEMA = """
CREATE TABLE IF NOT EXISTS branches (id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, city TEXT NOT NULL, area TEXT NOT NULL, address TEXT NOT NULL, phone TEXT NOT NULL, whatsapp TEXT, map_url TEXT, intro TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS services (id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, summary TEXT NOT NULL, description TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS branch_services (branch_id INTEGER NOT NULL REFERENCES branches(id), service_id INTEGER NOT NULL REFERENCES services(id), PRIMARY KEY (branch_id, service_id));
CREATE TABLE IF NOT EXISTS hours (id INTEGER PRIMARY KEY, branch_id INTEGER NOT NULL REFERENCES branches(id), weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6), opens TEXT NOT NULL, closes TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS enquiries (id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, branch_id INTEGER NOT NULL REFERENCES branches(id), service_id INTEGER NOT NULL REFERENCES services(id), name TEXT NOT NULL, mobile TEXT NOT NULL, email TEXT,
  preferred_date TEXT NOT NULL, preferred_window TEXT NOT NULL, consent INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'new');
"""


# ------------------------------------------------------------------ opening hours
def _t(s):
    h, m = s.split(":")
    return int(h) * 60 + int(m)


def open_status(slots, now):
    """slots: list of (weekday, 'HH:MM', 'HH:MM'). now: aware datetime. Returns (is_open, message)."""
    wd, minute = now.weekday(), now.hour * 60 + now.minute
    today = sorted((_t(o), _t(c)) for d, o, c in slots if d == wd)
    for o, c in today:
        if o <= minute < c:
            return True, f"Open now · closes at {c // 60:02d}:{c % 60:02d}"
    for o, _ in today:
        if minute < o:
            return False, f"Closed · opens today at {o // 60:02d}:{o % 60:02d}"
    for step in range(1, 8):
        d = (wd + step) % 7
        nxt = sorted(_t(o) for dd, o, c in slots if dd == d)
        if nxt:
            return False, f"Closed · opens {'tomorrow' if step == 1 else DAYS[d]} at {nxt[0] // 60:02d}:{nxt[0] % 60:02d}"
    return False, "Closed"


def day_summary(slots):
    out = []
    for d in range(7):
        s = sorted((o, c) for dd, o, c in slots if dd == d)
        out.append((DAYS[d], " and ".join(f"{o} to {c}" for o, c in s) if s else "Closed"))
    return out


def normalise_mobile(raw):
    m = MOBILE.match(re.sub(r"[\s-]", "", raw or ""))          # people type spaces and hyphens inside a number
    return m.group(1) if m else None


# ------------------------------------------------------------------ app
def create_app(config=None, mailer=None, clock=None):
    app = Flask(__name__)
    cfg = {"ADMIN_PASSWORD": os.environ.get("ADMIN_PASSWORD", ""), "SECRET_KEY": os.environ.get("SECRET_KEY", ""), "DATABASE_PATH": os.environ.get("DATABASE_PATH", os.path.join(os.path.dirname(__file__), "data", "clinic.db")),
           "SEED_DEMO": os.environ.get("SEED_DEMO", "1") == "1", "SITE_ORIGIN": os.environ.get("SITE_ORIGIN", ""), "ENQUIRY_LIMIT": 5, "NOTIFY_EMAIL": os.environ.get("NOTIFY_EMAIL", ""),
           "SESSION_COOKIE_SECURE": os.environ.get("SESSION_COOKIE_SECURE", "") == "1"}
    cfg.update(config or {})
    if len(cfg["ADMIN_PASSWORD"]) < MIN_PASSWORD:
        raise RuntimeError(f"Refusing to start: ADMIN_PASSWORD must be at least {MIN_PASSWORD} characters.")
    if len(cfg["SECRET_KEY"]) < MIN_SECRET:
        raise RuntimeError(f"Refusing to start: SECRET_KEY must be at least {MIN_SECRET} characters.")
    app.config.update(SECRET_KEY=cfg["SECRET_KEY"], SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax", SESSION_COOKIE_SECURE=cfg["SESSION_COOKIE_SECURE"], PERMANENT_SESSION_LIFETIME=8 * 3600, MAX_CONTENT_LENGTH=64 * 1024)
    os.makedirs(os.path.dirname(cfg["DATABASE_PATH"]) or ".", exist_ok=True)
    now = clock or (lambda: datetime.now(IST))
    hits = {}

    def connect():
        c = sqlite3.connect(cfg["DATABASE_PATH"])
        c.row_factory = sqlite3.Row
        c.execute("PRAGMA foreign_keys = ON")
        return c

    boot = connect()
    boot.executescript(SCHEMA)
    if cfg["SEED_DEMO"] and not boot.execute("SELECT 1 FROM branches LIMIT 1").fetchone():
        from seed import seed
        seed(boot)
    boot.commit()
    boot.close()

    def db():
        if "db" not in g:
            g.db = connect()
        return g.db

    @app.teardown_appcontext
    def close(_):
        d = g.pop("db", None)
        if d is not None:
            d.close()

    # ---- helpers
    def origin():
        return (cfg["SITE_ORIGIN"] or request.host_url).rstrip("/")

    def csrf():
        if "csrf" not in session:
            session["csrf"] = secrets.token_urlsafe(24)
        return session["csrf"]

    def csrf_ok():
        t = request.form.get("csrf_token", "")
        return bool(t) and hmac.compare_digest(t, session.get("csrf", ""))

    def branch_slots(branch_id):
        return [(r["weekday"], r["opens"], r["closes"]) for r in db().execute("SELECT weekday, opens, closes FROM hours WHERE branch_id = ? ORDER BY weekday, opens", (branch_id,))]

    def branch_view(b):
        slots = branch_slots(b["id"])
        is_open, msg = open_status(slots, now())
        return {**dict(b), "slots": slots, "open": is_open, "status_text": msg, "days": day_summary(slots)}

    def branch_services(branch_id):
        return db().execute("SELECT s.* FROM services s JOIN branch_services bs ON bs.service_id = s.id WHERE bs.branch_id = ? ORDER BY s.name", (branch_id,)).fetchall()

    def service_branches(service_id):
        return db().execute("SELECT b.* FROM branches b JOIN branch_services bs ON bs.branch_id = b.id WHERE bs.service_id = ? ORDER BY b.city, b.area", (service_id,)).fetchall()

    app.jinja_env.globals.update(csrf_token=csrf, quote=quote, site_name="Smile Harbour Dental", WINDOWS=WINDOWS, STATUSES=STATUSES)

    @app.after_request
    def headers(r):
        r.headers["X-Content-Type-Options"] = "nosniff"
        r.headers["X-Frame-Options"] = "DENY"
        r.headers["Referrer-Policy"] = "same-origin"
        r.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'; form-action 'self'"
        if request.path.startswith("/admin"):
            r.headers["X-Robots-Tag"] = "noindex, nofollow"
            r.headers["Cache-Control"] = "no-store"
        return r

    @app.errorhandler(404)
    def not_found(_):
        return render_template("404.html", title="Page not found", description="That page does not exist."), 404

    # ---- public pages
    @app.get("/")
    def home():
        branches = [branch_view(b) for b in db().execute("SELECT * FROM branches ORDER BY city, area")]
        services = db().execute("SELECT * FROM services ORDER BY name").fetchall()
        return render_template("home.html", branches=branches, services=services, title="Smile Harbour Dental | Dental clinics in Surat and Vadodara",
                               description="Find your nearest Smile Harbour Dental branch, see which services it offers and whether it is open now, then send an enquiry.", canonical=origin() + "/")

    @app.get("/branches/")
    def branches():
        city = request.args.get("city", "").strip()
        rows = db().execute("SELECT * FROM branches WHERE (? = '' OR city = ?) ORDER BY city, area", (city, city)).fetchall()
        cities = [r[0] for r in db().execute("SELECT DISTINCT city FROM branches ORDER BY city")]
        return render_template("branches.html", branches=[branch_view(b) for b in rows], cities=cities, city=city, title="Our branches" + (f" in {city}" if city else "") + " | Smile Harbour Dental",
                               description="All Smile Harbour Dental branches with addresses, opening hours and the services each one offers.", canonical=origin() + "/branches/")

    @app.get("/branches/<slug>/")
    def branch(slug):
        b = db().execute("SELECT * FROM branches WHERE slug = ?", (slug,)).fetchone() or abort(404)
        v = branch_view(b)
        schema = {"@context": "https://schema.org", "@type": "Dentist", "name": b["name"], "url": f"{origin()}/branches/{slug}/", "telephone": b["phone"],
                  "address": {"@type": "PostalAddress", "streetAddress": b["address"].split(",")[0], "addressLocality": b["city"], "addressCountry": "IN"},
                  "openingHoursSpecification": [{"@type": "OpeningHoursSpecification", "dayOfWeek": DAYS[d], "opens": o, "closes": c} for d, o, c in v["slots"]]}
        return render_template("branch.html", b=v, schema=schema, services=branch_services(b["id"]), title=f"{b['name']} | Opening hours and services",
                               description=f"{b['name']}, {b['address']}. Opening hours, services offered and how to send an enquiry.", canonical=f"{origin()}/branches/{slug}/", origin=origin(), DAYS=DAYS)

    @app.get("/services/")
    def services():
        return render_template("services.html", services=db().execute("SELECT * FROM services ORDER BY name").fetchall(), title="Dental services | Smile Harbour Dental",
                               description="The dental services offered across our branches. Each service page shows which branches provide it.", canonical=origin() + "/services/")

    @app.get("/services/<slug>/")
    def service(slug):
        s = db().execute("SELECT * FROM services WHERE slug = ?", (slug,)).fetchone() or abort(404)
        return render_template("service.html", s=s, branches=[branch_view(b) for b in service_branches(s["id"])], title=f"{s['name']} | Smile Harbour Dental", description=s["summary"], canonical=f"{origin()}/services/{slug}/")

    # ---- enquiry
    def offered():
        return {(r["branch_id"], r["service_id"]) for r in db().execute("SELECT branch_id, service_id FROM branch_services")}

    def contact_ctx(values=None, errors=None):
        bs = [dict(b) for b in db().execute("SELECT id, slug, name FROM branches ORDER BY city, area")]
        sv = [dict(s) for s in db().execute("SELECT id, slug, name FROM services ORDER BY name")]
        links = {}
        for b_id, s_id in sorted(offered()):
            links.setdefault(b_id, []).append(s_id)
        today = now().date()
        return dict(branches=bs, services=sv, links=links, values=values or {}, errors=errors or {}, min_date=today.isoformat(), max_date=(today + timedelta(days=BOOK_AHEAD_DAYS)).isoformat(),
                    title="Send an enquiry | Smile Harbour Dental", description="Send an enquiry to your chosen branch. We will contact you to confirm a time; the form does not book a slot.", canonical=origin() + "/contact/")

    @app.get("/contact/")
    def contact():
        v = {}
        b = db().execute("SELECT id FROM branches WHERE slug = ?", (request.args.get("branch", ""),)).fetchone()
        s = db().execute("SELECT id FROM services WHERE slug = ?", (request.args.get("service", ""),)).fetchone()
        if b:
            v["branch_id"] = str(b["id"])
        if s:
            v["service_id"] = str(s["id"])
        return render_template("contact.html", **contact_ctx(v))

    @app.post("/contact/")
    def contact_post():
        f = request.form
        ip = request.headers.get("X-Forwarded-For", request.remote_addr or "local").split(",")[0].strip()
        if not csrf_ok():
            return render_template("contact.html", **contact_ctx(f.to_dict(), {"_": "The form expired. Please try again."})), 400
        if f.get("company_website"):                    # honeypot: a person never sees this field
            return redirect(url_for("thanks"))
        t = time.time()
        recent = [x for x in hits.get(ip, []) if t - x < 600]
        if len(recent) >= cfg["ENQUIRY_LIMIT"]:
            return render_template("contact.html", **contact_ctx(f.to_dict(), {"_": "Too many enquiries from this connection. Please try again later."})), 429
        errors = {}
        try:
            branch_id, service_id = int(f.get("branch_id", "")), int(f.get("service_id", ""))
        except ValueError:
            branch_id = service_id = None
        branch_row = db().execute("SELECT * FROM branches WHERE id = ?", (branch_id,)).fetchone() if branch_id else None
        service_row = db().execute("SELECT * FROM services WHERE id = ?", (service_id,)).fetchone() if service_id else None
        if not branch_row:
            errors["branch_id"] = "Please choose a branch."
        if not service_row:
            errors["service_id"] = "Please choose a service."
        if branch_row and service_row and (branch_id, service_id) not in offered():
            errors["service_id"] = f"{branch_row['name']} does not offer {service_row['name']}. Please choose another service or branch."
        name = f.get("name", "").strip()
        if not 2 <= len(name) <= 80:
            errors["name"] = "Please enter your name."
        mobile = normalise_mobile(f.get("mobile"))
        if not mobile:
            errors["mobile"] = "Please enter a valid 10-digit Indian mobile number."
        email = f.get("email", "").strip()
        if email and (not EMAIL.match(email) or len(email) > 120):
            errors["email"] = "Please enter a valid email address or leave it empty."
        try:
            pref = date.fromisoformat(f.get("preferred_date", ""))
            today = now().date()
            if pref < today:
                errors["preferred_date"] = "Please choose today or a later date."
            elif pref > today + timedelta(days=BOOK_AHEAD_DAYS):
                errors["preferred_date"] = f"Please choose a date within the next {BOOK_AHEAD_DAYS} days."
        except ValueError:
            errors["preferred_date"] = "Please choose a date."
        if f.get("preferred_window") not in WINDOWS:
            errors["preferred_window"] = "Please choose a time window."
        if f.get("consent") != "yes":
            errors["consent"] = "Please tick the box so we can contact you about this enquiry."
        if errors:
            return render_template("contact.html", **contact_ctx(f.to_dict(), errors)), 400
        recent.append(t)
        hits[ip] = recent
        cur = db().execute("INSERT INTO enquiries (created_at, branch_id, service_id, name, mobile, email, preferred_date, preferred_window, consent) VALUES (?,?,?,?,?,?,?,?,1)",
                           (now().strftime("%Y-%m-%d %H:%M"), branch_id, service_id, name, mobile, email or None, pref.isoformat(), f["preferred_window"]))
        db().commit()
        if mailer and cfg["NOTIFY_EMAIL"]:              # best-effort: the enquiry is saved even if email fails
            try:
                mailer(cfg["NOTIFY_EMAIL"], f"New enquiry #{cur.lastrowid}: {service_row['name']} at {branch_row['name']}",
                       f"{name} ({mobile}) asked about {service_row['name']} at {branch_row['name']}.\nPreferred: {pref.isoformat()}, {f['preferred_window']}.\nThis is a request, not a booked slot.")
            except Exception:                           # noqa: BLE001
                pass
        session["thanks"] = True
        return redirect(url_for("thanks"))

    @app.get("/contact/thank-you/")
    def thanks():
        return render_template("thanks.html", title="Enquiry received | Smile Harbour Dental", description="Your enquiry has been received.", canonical=None, noindex=True)

    # ---- admin
    def admin_only(view):
        def wrapped(*a, **kw):
            if not session.get("admin"):
                return redirect(url_for("admin_login"))
            return view(*a, **kw)
        wrapped.__name__ = view.__name__
        return wrapped

    @app.route("/admin/login", methods=["GET", "POST"])
    def admin_login():
        error = None
        if request.method == "POST":
            ip = request.headers.get("X-Forwarded-For", request.remote_addr or "local").split(",")[0].strip()
            t = time.time()
            tries = [x for x in hits.get("login:" + ip, []) if t - x < 600]
            if len(tries) >= 8:
                return render_template("login.html", error="Too many attempts. Try again later.", title="Staff sign in", description="Staff sign in.", noindex=True, canonical=None), 429
            if not csrf_ok():
                abort(400)
            if hmac.compare_digest(request.form.get("password", "").encode(), cfg["ADMIN_PASSWORD"].encode()):
                session.clear()
                session["admin"] = True
                session.permanent = True
                return redirect(url_for("admin_enquiries"))
            tries.append(t)
            hits["login:" + ip] = tries
            error = "Wrong password."
        return render_template("login.html", error=error, title="Staff sign in", description="Staff sign in.", noindex=True, canonical=None), (401 if error else 200)

    @app.post("/admin/logout")
    def admin_logout():
        if not csrf_ok():
            abort(400)
        session.clear()
        return redirect(url_for("admin_login"))

    def enquiry_rows(args):
        where, params = [], []
        if args.get("status") in STATUSES:
            where.append("e.status = ?"); params.append(args["status"])
        if args.get("branch", "").isdigit():
            where.append("e.branch_id = ?"); params.append(int(args["branch"]))
        q = args.get("q", "").strip()
        if q:
            like = "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
            where.append("(e.name LIKE ? ESCAPE '\\' OR e.mobile LIKE ? ESCAPE '\\')"); params += [like, like]
        sql = ("SELECT e.*, b.name AS branch, s.name AS service FROM enquiries e JOIN branches b ON b.id = e.branch_id JOIN services s ON s.id = e.service_id"
               + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY e.id DESC")
        return db().execute(sql, params).fetchall()

    @app.get("/admin/enquiries")
    @admin_only
    def admin_enquiries():
        return render_template("admin.html", rows=enquiry_rows(request.args), branches=db().execute("SELECT id, name FROM branches ORDER BY name").fetchall(), args=request.args, title="Enquiries", description="Enquiries.", noindex=True, canonical=None)

    @app.post("/admin/enquiries/<int:eid>/status")
    @admin_only
    def admin_status(eid):
        if not csrf_ok():
            abort(400)
        new = request.form.get("status")
        if new not in STATUSES:
            abort(400)
        if not db().execute("UPDATE enquiries SET status = ? WHERE id = ?", (new, eid)).rowcount:
            abort(404)
        db().commit()
        return redirect(request.referrer if (request.referrer or "").startswith(request.host_url) else url_for("admin_enquiries"))

    def safe(v):
        return "'" + v if isinstance(v, str) and v[:1] in ("=", "+", "-", "@", "\t", "\r") else v

    @app.get("/admin/enquiries.csv")
    @admin_only
    def admin_csv():
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(["ID", "Received", "Branch", "Service", "Name", "Mobile", "Email", "Preferred date", "Window", "Status"])
        for r in enquiry_rows(request.args):
            w.writerow([r["id"], r["created_at"], r["branch"], r["service"], safe(r["name"]), r["mobile"], safe(r["email"] or ""), r["preferred_date"], r["preferred_window"], r["status"]])
        return Response("﻿" + buf.getvalue(), mimetype="text/csv", headers={"Content-Disposition": 'attachment; filename="enquiries.csv"'})

    # ---- machine files
    @app.get("/healthz")
    def healthz():
        return "ok"

    @app.get("/robots.txt")
    def robots():
        return Response(f"User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: {origin()}/sitemap.xml\n", mimetype="text/plain")

    @app.get("/sitemap.xml")
    def sitemap():
        urls = ["/", "/branches/", "/services/", "/contact/"] + [f"/branches/{r[0]}/" for r in db().execute("SELECT slug FROM branches ORDER BY slug")] + [f"/services/{r[0]}/" for r in db().execute("SELECT slug FROM services ORDER BY slug")]
        return Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "\n".join(f"  <url><loc>{origin()}{u}</loc></url>" for u in urls) + "\n</urlset>\n", mimetype="application/xml")

    return app


if __name__ == "__main__":
    create_app().run(host="127.0.0.1", port=int(os.environ.get("PORT", 5000)))

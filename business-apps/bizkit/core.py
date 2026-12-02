"""bizkit: a small spec-driven framework for internal business apps (Flask + SQLite).

An app is a SPEC dict (entities, fields, dashboard, rules). bizkit supplies: sign-in with roles (admin, staff), CSRF protection,
login rate limit, list/search/filter/sort/paginate, add/edit/delete with validation, per-entity actions, CSV export,
a dashboard, an audit log, user management and security headers.
Start-up is refused without ADMIN_PASSWORD (10+ characters) and SECRET_KEY (24+ characters).
"""
import csv
import hmac
import io
import os
import secrets
import sqlite3
import time
from datetime import datetime
from functools import wraps

from flask import Flask, Response, abort, flash, g, redirect, render_template, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

from . import charts as C
from . import logos
from . import fields as F

MIN_PASSWORD, MIN_SECRET, SESSION_HOURS, PER_PAGE = 10, 24, 8, 25
LOGIN_LIMIT, LOGIN_WINDOW = 8, 600
ROLES = ("admin", "staff")


class ActionError(Exception):
    """Raised by actions and hooks to show a plain message instead of changing anything."""


def create_app(spec, config=None):
    app = Flask(__name__, template_folder="templates", static_folder="static")
    cfg = {
        "ADMIN_PASSWORD": os.environ.get("ADMIN_PASSWORD", ""), "SECRET_KEY": os.environ.get("SECRET_KEY", ""),
        "DATABASE_PATH": os.environ.get("DATABASE_PATH", os.path.join(os.getcwd(), "data", spec["slug"] + ".db")),
        "SEED_DEMO": os.environ.get("SEED_DEMO", "") == "1", "SESSION_COOKIE_SECURE": os.environ.get("SESSION_COOKIE_SECURE", "") == "1",
        "COOKIE_NAME": spec["slug"] + "_session",
    }
    cfg.update(config or {})
    if len(cfg["ADMIN_PASSWORD"]) < MIN_PASSWORD:
        raise RuntimeError(f"Refusing to start: ADMIN_PASSWORD must be at least {MIN_PASSWORD} characters.")
    if len(cfg["SECRET_KEY"]) < MIN_SECRET:
        raise RuntimeError(f"Refusing to start: SECRET_KEY must be at least {MIN_SECRET} characters.")
    app.config.update(SECRET_KEY=cfg["SECRET_KEY"], PERMANENT_SESSION_LIFETIME=SESSION_HOURS * 3600, SESSION_COOKIE_HTTPONLY=True,
                      SESSION_COOKIE_SAMESITE="Lax", SESSION_COOKIE_SECURE=cfg["SESSION_COOKIE_SECURE"], SESSION_COOKIE_NAME=cfg["COOKIE_NAME"], MAX_CONTENT_LENGTH=spec.get("max_upload", 256 * 1024))
    app.spec = spec
    ENT = spec["entities"]
    path = cfg["DATABASE_PATH"]
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    attempts = {}
    currency = spec.get("currency", "₹")

    # ------------------------------------------------------------ database
    def connect():
        c = sqlite3.connect(path)
        c.row_factory = sqlite3.Row
        c.execute("PRAGMA foreign_keys = ON")
        return c

    def db():
        if "db" not in g:
            g.db = connect()
        return g.db

    @app.teardown_appcontext
    def close_db(_):
        d = g.pop("db", None)
        if d is not None:
            d.close()

    def col_sql(f):
        s = f'"{f["name"]}" {F.SQL_TYPES[f["type"]]}'
        if f.get("required") and f["type"] != "bool":
            s += " NOT NULL"
        if f.get("unique"):
            s += " UNIQUE"
        if f["type"] == "fk":
            s += f' REFERENCES "{ENT[f["to"]]["table"]}"(id)'
        return s

    def init_db():
        c = connect()
        c.execute("""CREATE TABLE IF NOT EXISTS _users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
                     role TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL)""")
        c.execute("""CREATE TABLE IF NOT EXISTS _audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, username TEXT NOT NULL, action TEXT NOT NULL, entity TEXT, row_id INTEGER, detail TEXT)""")
        for key, e in ENT.items():
            cols = ", ".join(["id INTEGER PRIMARY KEY AUTOINCREMENT"] + [col_sql(f) for f in e["fields"]] + ["created_at TEXT NOT NULL DEFAULT (datetime('now'))"])
            c.execute(f'CREATE TABLE IF NOT EXISTS "{e["table"]}" ({cols})')
        for stmt in spec.get("extra_sql", []):
            c.execute(stmt)
        if not c.execute("SELECT 1 FROM _users LIMIT 1").fetchone():
            c.execute("INSERT INTO _users (username, password_hash, role, created_at) VALUES (?,?,?,?)",
                      ("admin", generate_password_hash(cfg["ADMIN_PASSWORD"]), "admin", now()))
        first = next(iter(ENT.values()))
        if cfg["SEED_DEMO"] and spec.get("seed") and not c.execute(f'SELECT 1 FROM "{first["table"]}" LIMIT 1').fetchone():
            spec["seed"](c)
        c.commit()
        c.close()

    def now():
        return datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    init_db()

    # ------------------------------------------------------------ helpers
    def csrf():
        if "csrf" not in session:
            session["csrf"] = secrets.token_urlsafe(24)
        return session["csrf"]

    def user():
        if "user" not in g:
            g.user = None
            uid = session.get("uid")
            if uid:
                row = db().execute("SELECT * FROM _users WHERE id = ? AND active = 1", (uid,)).fetchone()
                g.user = row
        return g.user

    def audit(action, entity=None, row_id=None, detail=None):
        u = user()
        db().execute("INSERT INTO _audit (at, username, action, entity, row_id, detail) VALUES (?,?,?,?,?,?)", (now(), u["username"] if u else "-", action, entity, row_id, detail))

    def login_required(roles=None):
        def deco(view):
            @wraps(view)
            def wrapped(*a, **kw):
                u = user()
                if not u:
                    return redirect(url_for("login", next=request.script_root + request.full_path.rstrip("?")))
                if roles and u["role"] not in roles:
                    abort(403)
                return view(*a, **kw)
            return wrapped
        return deco

    def safe_next(t):
        return t if t and t.startswith("/") and not t.startswith("//") and "\\" not in t else url_for("dashboard")

    def label(f):
        return f.get("label") or f["name"].replace("_", " ").capitalize()

    def fk_options(f):
        e = ENT[f["to"]]
        show = f.get("show") or e.get("title") or "name"
        rows = db().execute(f'SELECT id, "{show}" AS label FROM "{e["table"]}" ORDER BY label COLLATE NOCASE').fetchall()
        return [(r["id"], r["label"]) for r in rows]

    def money(v):
        return "" if v is None else f"{currency}{v:,.2f}"

    app.jinja_env.globals.update(csrf_token=csrf, spec=spec, label=label, input_type=F.input_type, current_user=user, money=money, now=now, ENT=ENT, portal_apps=cfg.get("PORTAL_APPS") or [], logo=logos.badge)

    def cell(e, f, row):
        v = row[f["name"]]
        if v is None or v == "":
            return ""
        if f["type"] == "fk":
            return row[f["name"] + "__label"] or ""
        if f["type"] == "money":
            return money(v)
        if f["type"] == "bool":
            return "Yes" if v else "No"
        return v

    app.jinja_env.globals["cell"] = cell

    # ------------------------------------------------------------ hooks: csrf, headers
    @app.before_request
    def protect():
        if request.method == "POST":
            tok = request.form.get("csrf_token") or request.headers.get("X-CSRF-Token")
            if not tok or not hmac.compare_digest(str(tok), session.get("csrf", "")):
                abort(400)

    @app.after_request
    def headers(resp):
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["X-Frame-Options"] = "DENY"
        resp.headers["Referrer-Policy"] = "no-referrer"
        resp.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'; form-action 'self'"
        resp.headers["X-Robots-Tag"] = "noindex, nofollow"
        if request.endpoint != "static":
            resp.headers["Cache-Control"] = "no-store"
        return resp

    @app.errorhandler(400)
    def e400(_):
        return render_template("message.html", title="Bad request", text="The request could not be checked (security token). Reload the page and try again."), 400

    @app.errorhandler(403)
    def e403(_):
        return render_template("message.html", title="Not allowed", text="Your role cannot do that."), 403

    @app.errorhandler(413)
    def too_large(_e):
        return render_template("message.html", title="File too large", text="That upload is larger than this app accepts. Use a smaller file."), 413

    @app.errorhandler(404)
    def e404(_):
        return render_template("message.html", title="Not found", text="That page or record does not exist."), 404

    # ------------------------------------------------------------ auth
    @app.route("/login", methods=["GET", "POST"])
    def login():
        error = None
        if request.method == "POST":
            ip = request.headers.get("X-Forwarded-For", request.remote_addr or "local").split(",")[0].strip()
            t = time.time()
            recent = [x for x in attempts.get(ip, []) if t - x < LOGIN_WINDOW]
            if len(recent) >= LOGIN_LIMIT:
                return render_template("login.html", error="Too many attempts. Try again later."), 429
            row = db().execute("SELECT * FROM _users WHERE username = ? AND active = 1", (request.form.get("username", "").strip().lower(),)).fetchone()
            ok = row is not None and check_password_hash(row["password_hash"], request.form.get("password", ""))
            if not row:
                check_password_hash(generate_password_hash("x"), request.form.get("password", ""))   # similar timing for unknown users
            if ok:
                attempts.pop(ip, None)
                keep = session.get("csrf")
                session.clear()
                session["uid"] = row["id"]
                session["csrf"] = keep or secrets.token_urlsafe(24)
                session.permanent = True
                g.user = row
                audit("login")
                db().commit()
                return redirect(safe_next(request.args.get("next")))
            recent.append(t)
            attempts[ip] = recent
            error = "Wrong username or password."
        return render_template("login.html", error=error), (401 if error else 200)

    @app.post("/logout")
    def logout():
        session.clear()
        return redirect(url_for("login"))

    @app.get("/logo.svg")
    def logo_svg():
        return Response(str(logos.badge_standalone(spec.get("slug", ""), 64)), mimetype="image/svg+xml", headers={"Cache-Control": "public, max-age=86400"})

    @app.get("/healthz")
    def healthz():
        return "ok"

    # ------------------------------------------------------------ dashboard
    @app.get("/")
    @login_required()
    def dashboard():
        d = spec.get("dashboard", {})
        if spec.get("refresh"):
            spec["refresh"](db())
            db().commit()
        cards = [{"label": c["label"], "value": fmt(db().execute(c["sql"]).fetchone()[0], c.get("format")), "hint": c.get("hint", "")} for c in d.get("cards", [])]
        tables = []
        for t in d.get("tables", []):
            cur = db().execute(t["sql"])
            cols = [x[0] for x in cur.description]
            tables.append({"title": t["title"], "columns": t.get("columns") or cols, "rows": [[(money(r[i]) if (t.get("money") and cols[i] in t["money"]) else r[i]) for i in range(len(cols))] for r in cur.fetchall()]})
        chart_list = [C.render(c, db().execute(c["sql"]).fetchall(), currency) for c in d.get("charts", [])]
        return render_template("dashboard.html", cards=cards, tables=tables, buttons=d.get("buttons", []), charts=chart_list)

    def fmt(v, kind):
        if v is None:
            v = 0
        if kind == "money":
            return money(v)
        if kind == "percent":
            return f"{v:.0f}%"
        return f"{v:,}" if isinstance(v, int) else (f"{v:,.2f}" if isinstance(v, float) else v)

    # ------------------------------------------------------------ generic CRUD
    def entity(key):
        e = ENT.get(key)
        if not e:
            abort(404)
        return e

    def select_sql(e, where="", params=(), order="", limit=None, offset=None):
        parts = [f'"{e["table"]}".*']
        for f in e["fields"]:
            if f["type"] == "fk":
                te = ENT[f["to"]]
                show = f.get("show") or te.get("title") or "name"
                parts.append(f'(SELECT "{show}" FROM "{te["table"]}" WHERE id = "{e["table"]}"."{f["name"]}") AS "{f["name"]}__label"')
        sql = f'SELECT {", ".join(parts)} FROM "{e["table"]}"' + (f" WHERE {where}" if where else "") + (f" ORDER BY {order}" if order else "")
        if limit is not None:
            sql += f" LIMIT {int(limit)} OFFSET {int(offset or 0)}"
        return sql, params

    def list_query(key, e):
        where, params = [], []
        q = request.args.get("q", "").strip()
        if q and e.get("search"):
            like = "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
            where.append("(" + " OR ".join(f'"{e["table"]}"."{s}" LIKE ? ESCAPE \'\\\'' for s in e["search"]) + ")")
            params += [like] * len(e["search"])
        for fl in e.get("filters", []):
            v = request.args.get(fl, "").strip()
            if v:
                where.append(f'"{e["table"]}"."{fl}" = ?')
                params.append(v)
        names = [f["name"] for f in e["fields"]] + ["id"]
        sort = request.args.get("sort") if request.args.get("sort") in names else None
        direction = "DESC" if request.args.get("dir") == "desc" else "ASC"
        order = f'"{e["table"]}"."{sort}" {direction}' if sort else e.get("order", f'"{e["table"]}".id DESC')
        return " AND ".join(where), params, order

    @app.get("/e/<key>/")
    @login_required()
    def listing(key):
        e = entity(key)
        where, params, order = list_query(key, e)
        total = db().execute(f'SELECT COUNT(*) FROM "{e["table"]}"' + (f" WHERE {where}" if where else ""), params).fetchone()[0]
        page = max(1, request.args.get("page", 1, type=int) or 1)
        sql, p = select_sql(e, where, params, order, PER_PAGE, (page - 1) * PER_PAGE)
        rows = db().execute(sql, p).fetchall()
        by = {f["name"]: f for f in e["fields"]}
        cols = [by[c] for c in e["list"]]
        filters = []
        for fl in e.get("filters", []):
            f = by[fl]
            pairs = [[c, c] for c in f["choices"]] if f["type"] == "choice" else [[str(i), l] for i, l in fk_options(f)] if f["type"] == "fk" else []
            filters.append({"name": fl, "label": label(f), "options": pairs, "value": request.args.get(fl, "")})
        acts = [a for a in e.get("actions", []) if user()["role"] in a.get("roles", ROLES)]
        return render_template("list.html", key=key, e=e, rows=rows, cols=cols, total=total, page=page, pages=max(1, -(-total // PER_PAGE)), q=request.args.get("q", ""),
                               filters=filters, actions=acts, args=request.args, title_field=e.get("title") or "name")

    def form_values(e, row=None):
        vals = {}
        for f in e["fields"]:
            if row is not None:
                v = row[f["name"]]
                vals[f["name"]] = "" if v is None else ("1" if f["type"] == "bool" and v else v)
            else:
                d = F.default_of(f)
                vals[f["name"]] = "" if d is None else d
        return vals

    def validate_form(key, e, row_id=None):
        data, errors = {}, {}
        for f in e["fields"]:
            if f.get("hidden") or (f.get("readonly") and row_id is not None):
                continue
            opts = {i for i, _ in fk_options(f)} if f["type"] == "fk" else None
            v, err = F.parse(f, request.form.get(f["name"]), opts)
            if err:
                errors[f["name"]] = err
            else:
                data[f["name"]] = v
        if not errors and e.get("validate"):
            try:
                extra = e["validate"](db(), data, row_id)
            except ActionError as ex:
                extra = {"_": str(ex)}
            errors.update(extra or {})
        return data, errors

    def render_form(key, e, values, errors, row_id=None):
        selects = {f["name"]: fk_options(f) for f in e["fields"] if f["type"] == "fk"}
        return render_template("form.html", key=key, e=e, values=values, errors=errors, selects=selects, row_id=row_id), (400 if errors else 200)

    @app.route("/e/<key>/new", methods=["GET", "POST"])
    @login_required()
    def create(key):
        e = entity(key)
        if request.method == "POST":
            data, errors = validate_form(key, e)
            if errors:
                return render_form(key, e, request.form.to_dict(), errors)
            cols = list(data)
            try:
                cur = db().execute(f'INSERT INTO "{e["table"]}" ({", ".join(chr(34) + c + chr(34) for c in cols)}) VALUES ({", ".join("?" * len(cols))})', [data[c] for c in cols])
            except sqlite3.IntegrityError:
                return render_form(key, e, request.form.to_dict(), {"_": "That value already exists or refers to a missing record."})
            if e.get("after_save"):
                e["after_save"](db(), cur.lastrowid, data, True)
            audit("create", key, cur.lastrowid)
            db().commit()
            flash(f"{e['singular']} added.", "ok")
            return redirect(url_for("listing", key=key))
        return render_form(key, e, form_values(e), {})

    def get_row(e, row_id):
        sql, p = select_sql(e, f'"{e["table"]}".id = ?', (row_id,))
        row = db().execute(sql, p).fetchone()
        if not row:
            abort(404)
        return row

    @app.route("/e/<key>/<int:row_id>/edit", methods=["GET", "POST"])
    @login_required()
    def edit(key, row_id):
        e = entity(key)
        row = get_row(e, row_id)
        if request.method == "POST":
            data, errors = validate_form(key, e, row_id)
            if errors:
                return render_form(key, e, request.form.to_dict(), errors, row_id)
            sets = ", ".join(f'"{c}" = ?' for c in data)
            try:
                db().execute(f'UPDATE "{e["table"]}" SET {sets} WHERE id = ?', [*data.values(), row_id])
            except sqlite3.IntegrityError:
                return render_form(key, e, request.form.to_dict(), {"_": "That value already exists or refers to a missing record."}, row_id)
            if e.get("after_save"):
                e["after_save"](db(), row_id, data, False)
            audit("update", key, row_id)
            db().commit()
            flash(f"{e['singular']} updated.", "ok")
            return redirect(url_for("listing", key=key))
        return render_form(key, e, form_values(e, row), {}, row_id)

    @app.post("/e/<key>/<int:row_id>/delete")
    @login_required(roles=("admin",))
    def delete(key, row_id):
        e = entity(key)
        get_row(e, row_id)
        try:
            db().execute(f'DELETE FROM "{e["table"]}" WHERE id = ?', (row_id,))
        except sqlite3.IntegrityError:
            flash("This record is used by other records, so it cannot be deleted. Change its status instead.", "err")
            return redirect(url_for("listing", key=key))
        audit("delete", key, row_id)
        db().commit()
        flash(f"{e['singular']} deleted.", "ok")
        return redirect(url_for("listing", key=key))

    @app.post("/e/<key>/<int:row_id>/do/<action>")
    @login_required()
    def do_action(key, row_id, action):
        e = entity(key)
        a = next((x for x in e.get("actions", []) if x["name"] == action), None)
        if not a or user()["role"] not in a.get("roles", ROLES):
            abort(403 if a else 404)
        row = get_row(e, row_id)
        try:
            msg = a["fn"](db(), row, user(), request.form)
        except ActionError as ex:
            db().rollback()
            flash(str(ex), "err")
            return redirect(request.referrer if (request.referrer or "").startswith(request.host_url) else url_for("listing", key=key))
        audit("action:" + action, key, row_id)
        db().commit()
        flash(msg or "Done.", "ok")
        return redirect(request.referrer if (request.referrer or "").startswith(request.host_url) else url_for("listing", key=key))

    # ------------------------------------------------------------ CSV export
    def safe_cell(v):
        return "'" + v if isinstance(v, str) and v[:1] in ("=", "+", "-", "@", "\t", "\r") else v

    @app.get("/e/<key>/export.csv")
    @login_required()
    def export(key):
        e = entity(key)
        where, params, order = list_query(key, e)
        sql, p = select_sql(e, where, params, order)
        rows = db().execute(sql, p).fetchall()
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(["ID"] + [label(f) for f in e["fields"]])
        for r in rows:
            w.writerow([r["id"]] + [safe_cell(cell(e, f, r)) for f in e["fields"]])
        audit("export", key, None, f"{len(rows)} rows")
        db().commit()
        return Response("﻿" + buf.getvalue(), mimetype="text/csv", headers={"Content-Disposition": f'attachment; filename="{key}.csv"'})

    # ------------------------------------------------------------ users and audit (admin only)
    @app.route("/users", methods=["GET", "POST"])
    @login_required(roles=("admin",))
    def users():
        error = None
        if request.method == "POST":
            name = request.form.get("username", "").strip().lower()
            pw, role = request.form.get("password", ""), request.form.get("role", "staff")
            if not name or len(name) > 40 or not name.replace("_", "").replace(".", "").isalnum():
                error = "Username must be letters, numbers, dots or underscores."
            elif role not in ROLES:
                error = "Unknown role."
            elif len(pw) < MIN_PASSWORD:
                error = f"Password must be at least {MIN_PASSWORD} characters."
            else:
                try:
                    db().execute("INSERT INTO _users (username, password_hash, role, created_at) VALUES (?,?,?,?)", (name, generate_password_hash(pw), role, now()))
                    audit("user-create", None, None, name)
                    db().commit()
                    flash(f"User {name} created.", "ok")
                    return redirect(url_for("users"))
                except sqlite3.IntegrityError:
                    error = "That username is taken."
        return render_template("users.html", rows=db().execute("SELECT * FROM _users ORDER BY username").fetchall(), error=error, roles=ROLES), (400 if error else 200)

    @app.post("/users/<int:uid>/toggle")
    @login_required(roles=("admin",))
    def toggle_user(uid):
        if uid == user()["id"]:
            flash("You cannot deactivate your own account.", "err")
        else:
            db().execute("UPDATE _users SET active = 1 - active WHERE id = ?", (uid,))
            audit("user-toggle", None, uid)
            db().commit()
        return redirect(url_for("users"))

    @app.get("/audit")
    @login_required(roles=("admin",))
    def audit_log():
        return render_template("audit.html", rows=db().execute("SELECT * FROM _audit ORDER BY id DESC LIMIT 200").fetchall())

    if spec.get("register"):
        spec["register"](app, {"db": db, "user": user, "login_required": login_required, "audit": audit, "money": money, "ActionError": ActionError, "now": now})
    return app

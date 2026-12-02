"""Fashion e-commerce store (FICTIONAL brand "Loom & Lane") with checkout, COD and online payment, and a private seller dashboard.

* Prices, discounts, shipping and stock are always recalculated on the server; the browser only sends product ids, sizes and quantities.
* Stock is reserved atomically at checkout (a single UPDATE that cannot go below zero), so two buyers cannot take the last item.
* Online payments are confirmed only after an HMAC signature check. The built-in test gateway works offline; see payments.py for the Razorpay notes.
* Cart and wishlist live in the browser (localStorage). No customer account is needed.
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
from datetime import datetime, timedelta
from urllib.parse import quote

from flask import Flask, Response, abort, g, jsonify, redirect, render_template, request, send_from_directory, session, url_for

import payments
from seed import ART_STYLES, CATEGORIES, POSTS, SIZES, seed as seed_demo

STAGES = ["Placed", "Confirmed", "Packed", "Shipped", "Out for delivery", "Delivered"]
FREE_SHIP_AT, FLAT_SHIP, MAX_QTY, MAX_LINES, PER_PAGE = 999, 79, 10, 20, 12
MIN_PASSWORD, MIN_SECRET = 10, 24
PHONE = re.compile(r"^(?:\+?91|0)?([6-9]\d{9})$")
PIN = re.compile(r"^[1-9]\d{5}$")
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
MAGIC = [(b"\x89PNG\r\n\x1a\n", "png", "image/png"), (b"\xff\xd8\xff", "jpg", "image/jpeg")]
SORTS = {"trending": "p.trending DESC, p.id DESC", "newest": "p.created_at DESC, p.id DESC", "price_asc": "p.price * (100 - p.discount) ASC, p.id", "price_desc": "p.price * (100 - p.discount) DESC, p.id"}
STORE = "Loom & Lane"

SCHEMA = """
CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL, art_style TEXT NOT NULL, price INTEGER NOT NULL CHECK (price > 0), discount INTEGER NOT NULL DEFAULT 0 CHECK (discount BETWEEN 0 AND 90),
  trending INTEGER NOT NULL DEFAULT 0, description TEXT NOT NULL, image TEXT NOT NULL, created_at TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS stock (product_id INTEGER NOT NULL REFERENCES products(id), size TEXT NOT NULL, qty INTEGER NOT NULL CHECK (qty >= 0), PRIMARY KEY (product_id, size));
CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, number TEXT UNIQUE NOT NULL, created_at TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, city TEXT NOT NULL, pincode TEXT NOT NULL, state TEXT NOT NULL,
  payment_method TEXT NOT NULL, payment_status TEXT NOT NULL, gateway_order_id TEXT, gateway_payment_id TEXT, subtotal INTEGER NOT NULL, shipping INTEGER NOT NULL, total INTEGER NOT NULL, stage_index INTEGER NOT NULL DEFAULT 0, cancelled INTEGER NOT NULL DEFAULT 0, cancel_reason TEXT);
CREATE TABLE IF NOT EXISTS order_lines (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id), product_id INTEGER NOT NULL, name TEXT NOT NULL, size TEXT NOT NULL, qty INTEGER NOT NULL, unit_price INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, at TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, message TEXT NOT NULL);
"""


def sale_price(price, discount):
    return int(round(price * (100 - discount) / 100))


def shipping_for(subtotal):
    return 0 if subtotal == 0 or subtotal >= FREE_SHIP_AT else FLAT_SHIP


def normalise_phone(raw):
    m = PHONE.match(re.sub(r"[\s-]", "", raw or ""))
    return m.group(1) if m else None


def create_app(config=None, clock=None, upload_dir=None):
    app = Flask(__name__)
    cfg = {"ADMIN_PASSWORD": os.environ.get("ADMIN_PASSWORD", ""), "SECRET_KEY": os.environ.get("SECRET_KEY", ""), "DATABASE_PATH": os.environ.get("DATABASE_PATH", os.path.join(os.path.dirname(__file__), "data", "store.db")),
           "UPLOAD_DIR": upload_dir or os.environ.get("UPLOAD_DIR", os.path.join(os.path.dirname(__file__), "data", "uploads")), "SEED_DEMO": os.environ.get("SEED_DEMO", "1") == "1", "SITE_ORIGIN": os.environ.get("SITE_ORIGIN", ""),
           "PAYMENT_GATEWAY": os.environ.get("PAYMENT_GATEWAY", "test"), "RAZORPAY_KEY_ID": os.environ.get("RAZORPAY_KEY_ID", ""), "RAZORPAY_KEY_SECRET": os.environ.get("RAZORPAY_KEY_SECRET", ""),
           "UNPAID_MINUTES": 30, "CHECKOUT_LIMIT": 10, "SESSION_COOKIE_SECURE": os.environ.get("SESSION_COOKIE_SECURE", "") == "1"}
    cfg.update(config or {})
    if len(cfg["ADMIN_PASSWORD"]) < MIN_PASSWORD:
        raise RuntimeError(f"Refusing to start: ADMIN_PASSWORD must be at least {MIN_PASSWORD} characters.")
    if len(cfg["SECRET_KEY"]) < MIN_SECRET:
        raise RuntimeError(f"Refusing to start: SECRET_KEY must be at least {MIN_SECRET} characters.")
    app.config.update(SECRET_KEY=cfg["SECRET_KEY"], SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax", SESSION_COOKIE_SECURE=cfg["SESSION_COOKIE_SECURE"], PERMANENT_SESSION_LIFETIME=8 * 3600, MAX_CONTENT_LENGTH=3 * 1024 * 1024)
    os.makedirs(os.path.dirname(cfg["DATABASE_PATH"]) or ".", exist_ok=True)
    os.makedirs(cfg["UPLOAD_DIR"], exist_ok=True)
    gateway = payments.get_gateway(cfg)
    app.gateway = gateway
    now = clock or datetime.now
    ts = lambda d=None: (d or now()).strftime("%Y-%m-%d %H:%M:%S")
    hits = {}

    def connect():
        c = sqlite3.connect(cfg["DATABASE_PATH"], isolation_level=None)      # autocommit; transactions are explicit where they matter
        c.row_factory = sqlite3.Row
        c.execute("PRAGMA foreign_keys = ON")
        return c

    boot = connect()
    boot.executescript(SCHEMA)
    if cfg["SEED_DEMO"] and not boot.execute("SELECT 1 FROM products LIMIT 1").fetchone():
        seed_demo(boot, now)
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

    # ------------------------------------------------------------------ helpers
    def origin():
        return (cfg["SITE_ORIGIN"] or request.host_url).rstrip("/")

    def csrf():
        if "csrf" not in session:
            session["csrf"] = secrets.token_urlsafe(24)
        return session["csrf"]

    def csrf_ok():
        t = request.headers.get("X-CSRF-Token") or request.form.get("csrf_token", "")
        return bool(t) and hmac.compare_digest(str(t), session.get("csrf", ""))

    def throttle(key, limit, window=600):
        t = time.time()
        recent = [x for x in hits.get(key, []) if t - x < window]
        if len(recent) >= limit:
            hits[key] = recent
            return True
        recent.append(t)
        hits[key] = recent
        return False

    def ip():
        return request.headers.get("X-Forwarded-For", request.remote_addr or "local").split(",")[0].strip()

    def image_url(p):
        img = p["image"]
        return url_for("placeholder", slug=p["slug"]) if img.startswith("placeholder:") else url_for("media", name=img)

    def decorate(p):
        d = dict(p)
        d["sale"] = sale_price(p["price"], p["discount"])
        d["image_url"] = image_url(p)
        d["sizes"] = db().execute("SELECT size, qty FROM stock WHERE product_id = ? ORDER BY rowid", (p["id"],)).fetchall()
        d["in_stock"] = any(s["qty"] > 0 for s in d["sizes"])
        d["category_name"] = CATEGORIES[p["category"]]["name"]
        return d

    app.jinja_env.globals.update(csrf_token=csrf, STORE=STORE, CATEGORIES=CATEGORIES, STAGES=STAGES, FREE_SHIP_AT=FREE_SHIP_AT, FLAT_SHIP=FLAT_SHIP, quote=quote, ART_STYLES=ART_STYLES)

    @app.before_request
    def protect():
        if request.method == "POST" and request.endpoint not in ("api_payment_verify",):     # that endpoint is authenticated by the gateway signature
            if not csrf_ok():
                if request.path.startswith("/api/"):
                    return jsonify(error="Please reload the page and try again (security token)."), 400
                abort(400)

    @app.after_request
    def headers(r):
        r.headers["X-Content-Type-Options"] = "nosniff"
        r.headers["X-Frame-Options"] = "DENY"
        r.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        r.headers["Content-Security-Policy"] = "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'; base-uri 'self'"
        if request.path.startswith(("/seller", "/api/", "/checkout", "/pay/", "/order/")):
            r.headers["Cache-Control"] = "no-store"
        if request.path.startswith(("/seller", "/api/", "/checkout", "/pay/", "/order/", "/wishlist")):
            r.headers["X-Robots-Tag"] = "noindex, nofollow"
        return r

    @app.errorhandler(404)
    def e404(_):
        return render_template("message.html", title="Page not found", description="That page does not exist.", heading="Page not found", text="Sorry, we could not find that page.", noindex=True), 404

    @app.errorhandler(400)
    def e400(_):
        return render_template("message.html", title="Bad request", description="Bad request.", heading="Please try again", text="The request could not be checked. Reload the page and try again.", noindex=True), 400

    @app.errorhandler(413)
    def e413(_):
        return render_template("message.html", title="File too large", description="File too large.", heading="That file is too large", text="Photos can be up to 2 MB.", noindex=True), 413

    # ------------------------------------------------------------------ stock, orders
    def validate_items(items):
        if not isinstance(items, list) or not items or len(items) > MAX_LINES:
            return None, "Your bag is empty or has too many items."
        merged = {}
        for it in items:
            try:
                pid, size, qty = int(it["id"]), str(it["size"]), int(it["qty"])
            except (KeyError, TypeError, ValueError):
                return None, "Some items in your bag are not valid."
            if not 1 <= qty <= MAX_QTY:
                return None, f"You can buy 1 to {MAX_QTY} of each item."
            merged[(pid, size)] = merged.get((pid, size), 0) + qty
        if any(q > MAX_QTY for q in merged.values()):
            return None, f"You can buy 1 to {MAX_QTY} of each item."
        return merged, None

    def price_lines(merged):
        lines, subtotal, problems = [], 0, []
        for (pid, size), qty in merged.items():
            p = db().execute("SELECT * FROM products WHERE id = ? AND active = 1", (pid,)).fetchone()
            s = db().execute("SELECT qty FROM stock WHERE product_id = ? AND size = ?", (pid, size)).fetchone() if p else None
            if not p or not s:
                problems.append("An item in your bag is no longer available.")
                continue
            unit = sale_price(p["price"], p["discount"])
            lines.append({"id": pid, "name": p["name"], "slug": p["slug"], "size": size, "qty": qty, "unit": unit, "line": unit * qty, "available": s["qty"], "image": image_url(p)})
            subtotal += unit * qty
            if qty > s["qty"]:
                problems.append(f"{p['name']} ({size}): only {s['qty']} left.")
        return lines, subtotal, problems

    def restore_stock(order_id):
        for ln in db().execute("SELECT product_id, size, qty FROM order_lines WHERE order_id = ?", (order_id,)).fetchall():
            db().execute("UPDATE stock SET qty = qty + ? WHERE product_id = ? AND size = ?", (ln["qty"], ln["product_id"], ln["size"]))

    def cancel_order(order, reason):
        db().execute("BEGIN IMMEDIATE")
        try:
            row = db().execute("SELECT * FROM orders WHERE id = ?", (order["id"],)).fetchone()
            if row["cancelled"]:
                db().execute("ROLLBACK")
                return False
            restore_stock(row["id"])
            status = "refund_due" if row["payment_status"] == "paid" and row["payment_method"] == "online" else row["payment_status"]
            db().execute("UPDATE orders SET cancelled = 1, cancel_reason = ?, payment_status = ? WHERE id = ?", (reason[:120], status, row["id"]))
            db().execute("COMMIT")
            return True
        except Exception:
            db().execute("ROLLBACK")
            raise

    def release_unpaid():
        limit = ts(now() - timedelta(minutes=cfg["UNPAID_MINUTES"]))
        for o in db().execute("SELECT * FROM orders WHERE payment_method = 'online' AND payment_status = 'pending' AND cancelled = 0 AND created_at < ?", (limit,)).fetchall():
            cancel_order(o, "Payment not completed in time")

    def confirm_payment(order, payment_id, signature):
        """Returns (ok, message, http_status)."""
        if order["cancelled"]:
            return False, "This order was cancelled.", 409
        if order["payment_status"] == "paid":
            return (True, "Payment already recorded.", 200) if order["gateway_payment_id"] == payment_id else (False, "This order is already paid with a different payment.", 409)
        if not gateway.verify(order["gateway_order_id"], payment_id, signature):
            return False, "The payment could not be verified.", 400
        db().execute("UPDATE orders SET payment_status = 'paid', gateway_payment_id = ? WHERE id = ?", (payment_id, order["id"]))
        return True, "Payment confirmed.", 200

    def order_by_number(number):
        return db().execute("SELECT * FROM orders WHERE number = ?", (number,)).fetchone() or abort(404)

    # ------------------------------------------------------------------ catalogue pages
    def listing(category=None):
        args = request.args
        where, params = ["p.active = 1"], []
        if category:
            where.append("p.category = ?"); params.append(category)
        q = args.get("q", "").strip()[:60]
        if q:
            like = "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
            where.append("(p.name LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\')"); params += [like, like]
        style = args.get("style", "")
        if style in ART_STYLES:
            where.append("p.art_style = ?"); params.append(style)
        sort = args.get("sort") if args.get("sort") in SORTS else "trending"
        limit = min(max(args.get("limit", PER_PAGE, type=int) or PER_PAGE, PER_PAGE), 120)
        w = " AND ".join(where)
        total = db().execute(f"SELECT COUNT(*) FROM products p WHERE {w}", params).fetchone()[0]
        rows = db().execute(f"SELECT p.* FROM products p WHERE {w} ORDER BY {SORTS[sort]} LIMIT ?", [*params, limit]).fetchall()
        return [decorate(r) for r in rows], total, limit, sort, q, style

    @app.get("/")
    def home():
        trending = [decorate(r) for r in db().execute("SELECT * FROM products WHERE active = 1 ORDER BY trending DESC, id DESC LIMIT 4")]
        return render_template("home.html", trending=trending, title=f"{STORE} | Kurtas, kurtis and accessories", description="Shop block print, hand-painted and embroidered kurtas, kurtis and accessories. Free shipping above ₹999 and cash on delivery available.", canonical=origin() + "/",
                               schema=[{"@context": "https://schema.org", "@type": "Organization", "name": STORE, "url": origin() + "/"}])

    @app.get("/shop/")
    def shop():
        products, total, limit, sort, q, style = listing()
        return render_template("listing.html", products=products, total=total, limit=limit, sort=sort, q=q, style=style, cat=None, base=url_for("shop"), heading="All products", title="Shop all products | " + STORE,
                               description="Browse every kurta, kurti and accessory. Filter by art style and sort by price or what is trending.", canonical=origin() + "/shop/", noindex=bool(q), faq=None, crumbs=[("Home", "/"), ("Shop", "/shop/")])

    @app.get("/category/<slug>/")
    def category(slug):
        c = CATEGORIES.get(slug) or abort(404)
        products, total, limit, sort, q, style = listing(slug)
        schema = [{"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": a, "acceptedAnswer": {"@type": "Answer", "text": b}} for a, b in c["faq"]]}]
        return render_template("listing.html", products=products, total=total, limit=limit, sort=sort, q=q, style=style, cat=slug, base=url_for("category", slug=slug), heading=c["name"], title=f"{c['name']} kurtas and more | {STORE}" if slug != "accessories" else f"Accessories | {STORE}",
                               description=f"{c['banner']} Shop {c['name']} with free shipping above ₹999 and cash on delivery.", canonical=f"{origin()}/category/{slug}/", faq=c["faq"], schema=schema, theme=c["theme"], banner=c["banner"], noindex=bool(q or style or request.args.get("sort") or request.args.get("limit")),
                               crumbs=[("Home", "/"), (c["name"], f"/category/{slug}/")])

    @app.get("/product/<slug>/")
    def product(slug):
        row = db().execute("SELECT * FROM products WHERE slug = ? AND active = 1", (slug,)).fetchone() or abort(404)
        p = decorate(row)
        related = [decorate(r) for r in db().execute("SELECT * FROM products WHERE category = ? AND id != ? AND active = 1 ORDER BY trending DESC LIMIT 4", (p["category"], p["id"]))]
        schema = [{"@context": "https://schema.org", "@type": "Product", "name": p["name"], "description": p["description"], "sku": f"LL-{p['id']}", "category": p["category_name"], "image": origin() + p["image_url"],
                   "offers": {"@type": "Offer", "url": f"{origin()}/product/{slug}/", "price": str(p["sale"]), "priceCurrency": "INR", "availability": "https://schema.org/InStock" if p["in_stock"] else "https://schema.org/OutOfStock"}}]
        return render_template("product.html", p=p, related=related, title=f"{p['name']} | {p['category_name']} | {STORE}", description=f"{p['description']} ₹{p['sale']}, {p['art_style'].lower()}.", canonical=f"{origin()}/product/{slug}/", schema=schema,
                               crumbs=[("Home", "/"), (p["category_name"], f"/category/{p['category']}/"), (p["name"], f"/product/{slug}/")])

    @app.get("/wishlist/")
    def wishlist():
        return render_template("wishlist.html", title="Your wishlist | " + STORE, description="Items you saved on this device.", noindex=True)

    @app.get("/api/products")
    def api_products():
        ids = [int(x) for x in request.args.get("ids", "").split(",") if x.strip().isdigit()][:40]
        out = []
        for pid in ids:
            r = db().execute("SELECT * FROM products WHERE id = ? AND active = 1", (pid,)).fetchone()
            if r:
                out.append({"id": r["id"], "name": r["name"], "slug": r["slug"], "price": sale_price(r["price"], r["discount"]), "image": image_url(r)})
        return jsonify(out)

    @app.get("/blog/")
    def blog():
        return render_template("blog.html", posts=POSTS, title=f"Style guides | {STORE}", description="Short guides on styling and caring for kurtas, kurtis and stoles.", canonical=origin() + "/blog/")

    @app.get("/blog/<slug>/")
    def post(slug):
        p = next((x for x in POSTS if x[0] == slug), None) or abort(404)
        schema = [{"@context": "https://schema.org", "@type": "BlogPosting", "headline": p[1], "description": p[2], "mainEntityOfPage": f"{origin()}/blog/{slug}/", "datePublished": "2026-11-20", "author": {"@type": "Organization", "name": STORE}},
                  {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": a, "acceptedAnswer": {"@type": "Answer", "text": b}} for a, b in p[4]]}]
        return render_template("post.html", p=p, title=f"{p[1]} | {STORE}", description=p[2], canonical=f"{origin()}/blog/{slug}/", schema=schema)

    @app.route("/contact/", methods=["GET", "POST"])
    def contact():
        error, done = None, False
        if request.method == "POST":
            f = request.form
            name, email, msg = f.get("name", "").strip(), f.get("email", "").strip(), f.get("message", "").strip()
            if f.get("website"):
                done = True
            elif throttle("contact:" + ip(), 5):
                return render_template("contact.html", error="Too many messages from this connection. Please try again later.", done=False, v=f, title="Contact | " + STORE, description="Contact us.", canonical=origin() + "/contact/"), 429
            elif not 2 <= len(name) <= 80 or not EMAIL.match(email) or not 5 <= len(msg) <= 1000:
                error = "Please enter your name, a valid email and a message of at least 5 characters."
            else:
                db().execute("INSERT INTO messages (at, name, email, message) VALUES (?,?,?,?)", (ts(), name, email, msg)); done = True
            if error:
                return render_template("contact.html", error=error, done=False, v=f, title="Contact | " + STORE, description="Contact us.", canonical=origin() + "/contact/"), 400
        return render_template("contact.html", error=error, done=done, v={}, title=f"Contact | {STORE}", description="Send us a question about an order, a size or a product.", canonical=origin() + "/contact/")

    # ------------------------------------------------------------------ cart and checkout API
    @app.post("/api/cart/price")
    def api_cart_price():
        merged, err = validate_items((request.get_json(silent=True) or {}).get("items"))
        if err:
            return jsonify(lines=[], subtotal=0, shipping=0, total=0, free_ship_left=FREE_SHIP_AT, problems=[])
        lines, subtotal, problems = price_lines(merged)
        ship = shipping_for(subtotal)
        return jsonify(lines=lines, subtotal=subtotal, shipping=ship, total=subtotal + ship, free_ship_left=max(0, FREE_SHIP_AT - subtotal), problems=problems)

    @app.get("/checkout/")
    def checkout_page():
        return render_template("checkout.html", title="Checkout | " + STORE, description="Checkout.", noindex=True, gateway=gateway.name)

    @app.post("/api/checkout")
    def api_checkout():
        data = request.get_json(silent=True) or {}
        if throttle("checkout:" + ip(), cfg["CHECKOUT_LIMIT"]):
            return jsonify(error="Too many orders from this connection. Please try again later."), 429
        release_unpaid()
        merged, err = validate_items(data.get("items"))
        if err:
            return jsonify(error=err), 400
        c = data.get("customer") or {}
        name, email, address, city, state, pin = (str(c.get(k, "")).strip() for k in ("name", "email", "address", "city", "state", "pincode"))
        phone = normalise_phone(str(c.get("phone", "")))
        method = data.get("method")
        errors = {}
        if not 2 <= len(name) <= 80: errors["name"] = "Please enter your name."
        if not EMAIL.match(email) or len(email) > 120: errors["email"] = "Please enter a valid email address."
        if not phone: errors["phone"] = "Please enter a valid 10-digit mobile number."
        if not 10 <= len(address) <= 300: errors["address"] = "Please enter your full address (at least 10 characters)."
        if not 2 <= len(city) <= 60: errors["city"] = "Please enter your city."
        if not 2 <= len(state) <= 40: errors["state"] = "Please enter your state."
        if not PIN.match(pin): errors["pincode"] = "Please enter a valid 6-digit pincode."
        if method not in ("cod", "online"): errors["method"] = "Please choose how you will pay."
        if errors:
            return jsonify(error="Please check the highlighted fields.", fields=errors), 400
        lines, subtotal, problems = price_lines(merged)            # prices come from the database, never from the browser
        if problems or len(lines) != len(merged):
            return jsonify(error=problems[0] if problems else "An item in your bag is no longer available.", problems=problems), 409
        ship = shipping_for(subtotal)
        number = "LL-" + "".join(secrets.choice(ALPHABET) for _ in range(10))
        db().execute("BEGIN IMMEDIATE")
        try:
            for ln in lines:                                       # reserve stock: one UPDATE that can never take it below zero
                if not db().execute("UPDATE stock SET qty = qty - ? WHERE product_id = ? AND size = ? AND qty >= ?", (ln["qty"], ln["id"], ln["size"], ln["qty"])).rowcount:
                    left = db().execute("SELECT qty FROM stock WHERE product_id = ? AND size = ?", (ln["id"], ln["size"])).fetchone()["qty"]
                    db().execute("ROLLBACK")
                    return jsonify(error=f"{ln['name']} ({ln['size']}): only {left} left.", problems=[f"{ln['name']} ({ln['size']}): only {left} left."]), 409
            cur = db().execute("INSERT INTO orders (number, created_at, name, email, phone, address, city, pincode, state, payment_method, payment_status, subtotal, shipping, total) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                               (number, ts(), name, email.lower(), phone, address, city, pin, state, method, "cod" if method == "cod" else "pending", subtotal, ship, subtotal + ship))
            for ln in lines:
                db().execute("INSERT INTO order_lines (order_id, product_id, name, size, qty, unit_price) VALUES (?,?,?,?,?,?)", (cur.lastrowid, ln["id"], ln["name"], ln["size"], ln["qty"], ln["unit"]))
            if method == "online":
                try:
                    db().execute("UPDATE orders SET gateway_order_id = ? WHERE id = ?", (gateway.create_order(subtotal + ship, number), cur.lastrowid))
                except Exception:                                   # noqa: BLE001
                    db().execute("ROLLBACK")
                    return jsonify(error="Online payment is not available right now. Please try cash on delivery."), 502
            db().execute("COMMIT")
        except Exception:
            try:
                db().execute("ROLLBACK")
            except sqlite3.OperationalError:
                pass
            raise
        return jsonify(number=number, next=url_for("pay" if method == "online" else "order_page", number=number)), 201

    @app.post("/api/payment/verify")
    def api_payment_verify():
        d = request.get_json(silent=True) or {}
        o = db().execute("SELECT * FROM orders WHERE gateway_order_id = ?", (str(d.get("gateway_order_id", "")),)).fetchone()
        if not o:
            return jsonify(error="Unknown payment order."), 404
        ok, msg, status = confirm_payment(o, str(d.get("payment_id", "")), str(d.get("signature", "")))
        return jsonify(ok=ok, message=msg, order=o["number"]), status

    # ------------------------------------------------------------------ order pages and the test gateway
    @app.get("/order/<number>")
    def order_page(number):
        o = order_by_number(number)
        lines = db().execute("SELECT * FROM order_lines WHERE order_id = ?", (o["id"],)).fetchall()
        return render_template("order.html", o=o, lines=lines, title=f"Order {number} | {STORE}", description="Your order.", noindex=True)

    @app.get("/pay/<number>")
    def pay(number):
        o = order_by_number(number)
        if o["payment_method"] != "online" or gateway.name != "test":
            abort(404)
        return render_template("pay.html", o=o, title=f"Pay for order {number} | {STORE}", description="Test payment.", noindex=True)

    @app.post("/pay/<number>/complete")
    def pay_complete(number):
        o = order_by_number(number)
        if o["payment_method"] != "online" or gateway.name != "test" or not o["gateway_order_id"]:
            abort(404)
        if request.form.get("outcome") == "success":
            pid = "pay_test_" + secrets.token_hex(6)
            ok, _, _ = confirm_payment(o, pid, payments.sign(cfg["SECRET_KEY"], o["gateway_order_id"], pid))
            return redirect(url_for("order_page", number=number))
        if o["payment_status"] == "pending" and not o["cancelled"]:
            db().execute("UPDATE orders SET payment_status = 'failed' WHERE id = ?", (o["id"],))
            cancel_order(db().execute("SELECT * FROM orders WHERE id = ?", (o["id"],)).fetchone(), "Payment failed")
        return redirect(url_for("order_page", number=number))

    # ------------------------------------------------------------------ seller dashboard
    def seller_only(view):
        def wrapped(*a, **kw):
            if not session.get("seller"):
                return redirect(url_for("seller_login"))
            return view(*a, **kw)
        wrapped.__name__ = view.__name__
        return wrapped

    @app.route("/seller/login", methods=["GET", "POST"])
    def seller_login():
        error = None
        if request.method == "POST":
            if throttle("login:" + ip(), 8):
                return render_template("seller_login.html", error="Too many attempts. Try again later.", title="Seller sign in", description="Seller sign in.", noindex=True), 429
            if hmac.compare_digest(request.form.get("password", "").encode(), cfg["ADMIN_PASSWORD"].encode()):
                session.clear(); session["seller"] = True; session.permanent = True
                return redirect(url_for("seller_dashboard"))
            error = "Wrong password."
        return render_template("seller_login.html", error=error, title="Seller sign in", description="Seller sign in.", noindex=True), (401 if error else 200)

    @app.post("/seller/logout")
    def seller_logout():
        session.clear()
        return redirect(url_for("seller_login"))

    @app.get("/seller/")
    @seller_only
    def seller_dashboard():
        release_unpaid()
        m = db().execute("""SELECT COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN total END),0) AS revenue, SUM(cancelled = 0) AS orders, SUM(cancelled = 0 AND stage_index < 5) AS in_progress FROM orders""").fetchone()
        products = db().execute("SELECT COUNT(*) FROM products WHERE active = 1").fetchone()[0]
        recent = db().execute("SELECT * FROM orders ORDER BY id DESC LIMIT 8").fetchall()
        low = db().execute("SELECT p.name, s.size, s.qty FROM stock s JOIN products p ON p.id = s.product_id WHERE p.active = 1 AND s.qty <= 2 ORDER BY s.qty, p.name LIMIT 8").fetchall()
        return render_template("seller_dash.html", m=m, products=products, recent=recent, low=low, title="Seller dashboard", description="Seller dashboard.", noindex=True)

    def order_rows(args):
        where, params = [], []
        if args.get("stage", "").isdigit() and int(args["stage"]) < 6:
            where.append("stage_index = ? AND cancelled = 0"); params.append(int(args["stage"]))
        if args.get("state") == "cancelled":
            where.append("cancelled = 1")
        if args.get("payment") in ("cod", "pending", "paid", "failed", "refund_due"):
            where.append("payment_status = ?"); params.append(args["payment"])
        q = args.get("q", "").strip()
        if q:
            like = "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
            where.append("(number LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\')"); params += [like] * 3
        return db().execute("SELECT * FROM orders" + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY id DESC", params).fetchall()

    @app.get("/seller/orders")
    @seller_only
    def seller_orders():
        return render_template("seller_orders.html", rows=order_rows(request.args), args=request.args, title="Orders", description="Orders.", noindex=True)

    @app.get("/seller/orders.csv")
    @seller_only
    def seller_orders_csv():
        safe = lambda v: "'" + v if isinstance(v, str) and v[:1] in ("=", "+", "-", "@", "\t", "\r") else v
        buf = io.StringIO(); w = csv.writer(buf)
        w.writerow(["Order", "Placed", "Name", "Phone", "City", "Payment", "Payment status", "Total", "Stage", "Cancelled"])
        for o in order_rows(request.args):
            w.writerow([o["number"], o["created_at"], safe(o["name"]), o["phone"], safe(o["city"]), o["payment_method"], o["payment_status"], o["total"], STAGES[o["stage_index"]], "yes" if o["cancelled"] else "no"])
        return Response("﻿" + buf.getvalue(), mimetype="text/csv", headers={"Content-Disposition": 'attachment; filename="orders.csv"'})

    @app.get("/seller/orders/<int:oid>")
    @seller_only
    def seller_order(oid):
        o = db().execute("SELECT * FROM orders WHERE id = ?", (oid,)).fetchone() or abort(404)
        lines = db().execute("SELECT * FROM order_lines WHERE order_id = ?", (oid,)).fetchall()
        wa = f"https://wa.me/91{o['phone']}?text=" + quote(f"Hi {o['name']}, this is {STORE} about your order {o['number']} (total ₹{o['total']}). Current status: {'Cancelled' if o['cancelled'] else STAGES[o['stage_index']]}.")
        return render_template("seller_order.html", o=o, lines=lines, wa=wa, title=f"Order {o['number']}", description="Order.", noindex=True)

    @app.post("/seller/orders/<int:oid>/advance")
    @seller_only
    def seller_advance(oid):
        o = db().execute("SELECT * FROM orders WHERE id = ?", (oid,)).fetchone() or abort(404)
        if o["cancelled"] or o["stage_index"] >= 5:
            return redirect(url_for("seller_order", oid=oid))
        if o["payment_method"] == "online" and o["payment_status"] != "paid":
            return render_template("message.html", title="Payment pending", description="Payment pending.", heading="Payment not received", text="An online order cannot move forward until its payment is confirmed.", noindex=True), 409
        nxt = o["stage_index"] + 1
        db().execute("UPDATE orders SET stage_index = ? WHERE id = ?", (nxt, oid))
        if nxt == 5 and o["payment_method"] == "cod":
            db().execute("UPDATE orders SET payment_status = 'paid' WHERE id = ?", (oid,))        # cash collected on delivery
        return redirect(url_for("seller_order", oid=oid))

    @app.post("/seller/orders/<int:oid>/cancel")
    @seller_only
    def seller_cancel(oid):
        o = db().execute("SELECT * FROM orders WHERE id = ?", (oid,)).fetchone() or abort(404)
        if o["cancelled"] or o["stage_index"] >= 3:
            return render_template("message.html", title="Cannot cancel", description="Cannot cancel.", heading="This order cannot be cancelled", text="Orders can only be cancelled before they are shipped.", noindex=True), 409
        cancel_order(o, request.form.get("reason", "").strip() or "Cancelled by the seller")
        return redirect(url_for("seller_order", oid=oid))

    def save_upload(file):
        data = file.read(2 * 1024 * 1024 + 1)
        if not data or len(data) > 2 * 1024 * 1024:
            return None, "The photo must be a PNG, JPEG or WebP image up to 2 MB."
        ext = next((e for sig, e, _ in MAGIC if data.startswith(sig)), None) or ("webp" if data[:4] == b"RIFF" and data[8:12] == b"WEBP" else None)
        if not ext:
            return None, "The photo must be a PNG, JPEG or WebP image up to 2 MB."
        name = secrets.token_hex(10) + "." + ext
        with open(os.path.join(cfg["UPLOAD_DIR"], name), "wb") as fh:
            fh.write(data)
        return name, None

    @app.route("/seller/products", methods=["GET", "POST"])
    @seller_only
    def seller_products():
        error = None
        if request.method == "POST":
            f = request.form
            name, cat, style, desc = f.get("name", "").strip(), f.get("category", ""), f.get("art_style", ""), f.get("description", "").strip()
            try:
                price, disc = int(f.get("price", "")), int(f.get("discount", "0") or 0)
            except ValueError:
                price = disc = None
            sizes = {}
            for sz in SIZES.get(cat, []):
                try:
                    q = int(f.get("stock_" + sz.replace(" ", "_"), "0") or 0)
                except ValueError:
                    q = -1
                sizes[sz] = q
            if not 2 <= len(name) <= 80: error = "Please enter a product name (2 to 80 characters)."
            elif cat not in CATEGORIES: error = "Please choose a category."
            elif style not in ART_STYLES: error = "Please choose an art style."
            elif price is None or not 1 <= price <= 100000: error = "Price must be a whole number of rupees from 1 to 100000."
            elif not 0 <= disc <= 90: error = "Discount must be from 0 to 90 percent."
            elif not 5 <= len(desc) <= 500: error = "Please add a description (5 to 500 characters)."
            elif any(q < 0 or q > 10000 for q in sizes.values()): error = "Stock must be a whole number, 0 or more."
            elif "photo" not in request.files or not request.files["photo"].filename: error = "Please add a photo."
            if not error:
                photo, error = save_upload(request.files["photo"])
            if not error:
                base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "product"
                slug, n = base, 1
                while db().execute("SELECT 1 FROM products WHERE slug = ?", (slug,)).fetchone():
                    n += 1; slug = f"{base}-{n}"
                cur = db().execute("INSERT INTO products (slug, name, category, art_style, price, discount, trending, description, image, created_at, active) VALUES (?,?,?,?,?,?,0,?,?,?,1)", (slug, name, cat, style, price, disc, desc, photo, ts()))
                for sz, q in sizes.items():
                    db().execute("INSERT INTO stock (product_id, size, qty) VALUES (?,?,?)", (cur.lastrowid, sz, q))
                return redirect(url_for("seller_products"))
        rows = [decorate(r) for r in db().execute("SELECT * FROM products WHERE active = 1 ORDER BY id DESC")]
        return render_template("seller_products.html", rows=rows, error=error, SIZES=SIZES, title="Products", description="Products.", noindex=True), (400 if error else 200)

    @app.post("/seller/products/<int:pid>/delete")
    @seller_only
    def seller_delete(pid):
        p = db().execute("SELECT * FROM products WHERE id = ?", (pid,)).fetchone() or abort(404)
        if db().execute("SELECT 1 FROM order_lines WHERE product_id = ?", (pid,)).fetchone():
            db().execute("UPDATE products SET active = 0 WHERE id = ?", (pid,))             # past orders keep their snapshot, so hide instead of delete
        else:
            db().execute("DELETE FROM stock WHERE product_id = ?", (pid,))
            db().execute("DELETE FROM products WHERE id = ?", (pid,))
            if not p["image"].startswith("placeholder:"):
                try:
                    os.remove(os.path.join(cfg["UPLOAD_DIR"], p["image"]))
                except OSError:
                    pass
        return redirect(url_for("seller_products"))

    @app.get("/seller/messages")
    @seller_only
    def seller_messages():
        return render_template("seller_messages.html", rows=db().execute("SELECT * FROM messages ORDER BY id DESC").fetchall(), title="Messages", description="Messages.", noindex=True)

    # ------------------------------------------------------------------ media and machine files
    @app.get("/media/<path:name>")
    def media(name):
        if not re.fullmatch(r"[0-9a-f]{20}\.(png|jpg|webp)", name):
            abort(404)
        return send_from_directory(cfg["UPLOAD_DIR"], name, max_age=86400)

    @app.get("/media/placeholder/<slug>.svg")
    def placeholder(slug):
        p = db().execute("SELECT image FROM products WHERE slug = ?", (slug,)).fetchone() or abort(404)
        if not p["image"].startswith("placeholder:"):
            abort(404)
        a, b = p["image"].split(":", 1)[1].split(",")
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 750" width="600" height="750"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient></defs><rect width="600" height="750" fill="url(#g)"/><path d="M300 150c40 0 60 30 50 70l80 420H170l80-420c-10-40 10-70 50-70z" fill="#fff" fill-opacity=".18"/><title>Placeholder artwork</title></svg>'
        return Response(svg, mimetype="image/svg+xml", headers={"Cache-Control": "public, max-age=86400"})

    @app.get("/healthz")
    def healthz():
        return "ok"

    @app.get("/robots.txt")
    def robots():
        return Response(f"User-agent: *\nAllow: /\nDisallow: /seller\nDisallow: /api/\nDisallow: /checkout/\nDisallow: /order/\nDisallow: /pay/\n\nSitemap: {origin()}/sitemap.xml\n", mimetype="text/plain")

    @app.get("/sitemap.xml")
    def sitemap():
        urls = ["/", "/shop/", "/blog/", "/contact/"] + [f"/category/{c}/" for c in CATEGORIES] + [f"/blog/{p[0]}/" for p in POSTS] + [f"/product/{r[0]}/" for r in db().execute("SELECT slug FROM products WHERE active = 1 ORDER BY id")]
        return Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "\n".join(f"  <url><loc>{origin()}{u}</loc></url>" for u in urls) + "\n</urlset>\n", mimetype="application/xml")

    @app.get("/llms.txt")
    def llms():
        cats = "\n".join(f"- {c['name']}: {origin()}/category/{s}/" for s, c in CATEGORIES.items())
        return Response(f"# {STORE}\n\nA fictional online store for kurtas, kurtis and accessories (demo content).\n\n## Main pages\n- Shop: {origin()}/shop/\n- Style guides: {origin()}/blog/\n{cats}\n", mimetype="text/plain")

    return app


if __name__ == "__main__":
    create_app().run(host="127.0.0.1", port=int(os.environ.get("PORT", 5000)))

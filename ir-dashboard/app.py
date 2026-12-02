"""Password-protected dashboard that scores which candidate passage best answers a search question.

Run:  DASHBOARD_PASSWORD=<12+ chars> SECRET_KEY=<24+ chars> python app.py
The app refuses to start without a long password and a secret key. Nothing secret is stored in the database.
"""
import hashlib
import hmac
import io
import json
import os
import secrets
import sqlite3
import time
from datetime import datetime, timezone
from functools import wraps

from flask import Flask, abort, g, jsonify, redirect, render_template, request, send_file, session, url_for
from openpyxl import Workbook

import engine

MIN_PASSWORD, MIN_SECRET = 12, 24
SESSION_HOURS = 8
MAX_QUESTION, MAX_PASSAGE = 300, 2000
LOGIN_LIMIT, LOGIN_WINDOW = 8, 600  # attempts per IP per seconds


def create_app(config=None):
    app = Flask(__name__)
    cfg = {
        "DASHBOARD_PASSWORD": os.environ.get("DASHBOARD_PASSWORD", ""),
        "SECRET_KEY": os.environ.get("SECRET_KEY", ""),
        "DATABASE_PATH": os.environ.get("DATABASE_PATH", os.path.join(os.path.dirname(__file__), "data", "runs.db")),
        "SESSION_COOKIE_SECURE": os.environ.get("SESSION_COOKIE_SECURE", "") == "1",
    }
    cfg.update(config or {})
    if len(cfg["DASHBOARD_PASSWORD"]) < MIN_PASSWORD:
        raise RuntimeError(f"Refusing to start: DASHBOARD_PASSWORD must be at least {MIN_PASSWORD} characters.")
    if len(cfg["SECRET_KEY"]) < MIN_SECRET:
        raise RuntimeError(f"Refusing to start: SECRET_KEY must be at least {MIN_SECRET} characters.")
    app.config.update(
        SECRET_KEY=cfg["SECRET_KEY"], DATABASE_PATH=cfg["DATABASE_PATH"],
        PERMANENT_SESSION_LIFETIME=SESSION_HOURS * 3600,
        SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax", SESSION_COOKIE_SECURE=cfg["SESSION_COOKIE_SECURE"],
    )
    pw_hash = hashlib.sha256(cfg["DASHBOARD_PASSWORD"].encode()).digest()
    attempts = {}

    os.makedirs(os.path.dirname(app.config["DATABASE_PATH"]) or ".", exist_ok=True)

    def db():
        if "db" not in g:
            g.db = sqlite3.connect(app.config["DATABASE_PATH"])
            g.db.row_factory = sqlite3.Row
            g.db.execute("""CREATE TABLE IF NOT EXISTS runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, question TEXT NOT NULL, engine TEXT NOT NULL,
                top_score REAL NOT NULL, verdict TEXT NOT NULL, passages TEXT NOT NULL, result TEXT NOT NULL)""")
        return g.db

    @app.teardown_appcontext
    def close_db(_):
        d = g.pop("db", None)
        if d is not None:
            d.close()

    # ---------- helpers ----------
    def csrf_token():
        if "csrf" not in session:
            session["csrf"] = secrets.token_urlsafe(24)
        return session["csrf"]

    def csrf_ok(value):
        return bool(value) and hmac.compare_digest(str(value), session.get("csrf", ""))

    app.jinja_env.globals["csrf_token"] = csrf_token

    def safe_next(target):
        return target if target and target.startswith("/") and not target.startswith("//") and "\\" not in target else url_for("index")

    def login_required(view):
        @wraps(view)
        def wrapped(*a, **kw):
            if not session.get("auth"):
                if request.path.startswith("/api/"):
                    return jsonify(error="Sign in required."), 401
                return redirect(url_for("login", next=request.path))
            return view(*a, **kw)
        return wrapped

    @app.after_request
    def headers(resp):
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["X-Frame-Options"] = "DENY"
        resp.headers["Referrer-Policy"] = "no-referrer"
        resp.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'"
        resp.headers["X-Robots-Tag"] = "noindex, nofollow"
        if request.endpoint != "static":
            resp.headers["Cache-Control"] = "no-store"
        return resp

    # ---------- auth ----------
    @app.route("/login", methods=["GET", "POST"])
    def login():
        error = None
        if request.method == "POST":
            ip = request.headers.get("X-Forwarded-For", request.remote_addr or "local").split(",")[0].strip()
            now = time.time()
            recent = [t for t in attempts.get(ip, []) if now - t < LOGIN_WINDOW]
            if len(recent) >= LOGIN_LIMIT:
                return render_template("login.html", error="Too many attempts. Try again later."), 429
            if not csrf_ok(request.form.get("csrf_token")):
                abort(400)
            candidate = hashlib.sha256(request.form.get("password", "").encode()).digest()
            if hmac.compare_digest(candidate, pw_hash):
                attempts.pop(ip, None)
                session.clear()
                session["auth"] = True
                session.permanent = True
                return redirect(safe_next(request.args.get("next")))
            recent.append(now)
            attempts[ip] = recent
            error = "Wrong password."
        return render_template("login.html", error=error), (401 if error else 200)

    @app.post("/logout")
    def logout():
        if not csrf_ok(request.form.get("csrf_token")):
            abort(400)
        session.clear()
        return redirect(url_for("login"))

    @app.get("/healthz")
    def healthz():
        return "ok"

    # ---------- pages ----------
    @app.get("/")
    @login_required
    def index():
        return render_template("analyze.html", engine_name=engine.ENGINE_NAME, min_p=engine.MIN_PASSAGES, max_p=engine.MAX_PASSAGES)

    @app.get("/history")
    @login_required
    def history():
        rows = db().execute("SELECT id, created_at, question, engine, top_score, verdict FROM runs ORDER BY id DESC").fetchall()
        return render_template("history.html", rows=rows)

    @app.get("/runs/<int:run_id>")
    @login_required
    def run_detail(run_id):
        row = db().execute("SELECT * FROM runs WHERE id = ?", (run_id,)).fetchone()
        if row is None:
            abort(404)
        return render_template("run.html", run=row, result=json.loads(row["result"]))

    # ---------- analysis ----------
    @app.post("/api/analyze")
    @login_required
    def analyze():
        if not csrf_ok(request.headers.get("X-CSRF-Token")):
            return jsonify(error="Missing or wrong security token. Reload the page."), 400
        data = request.get_json(silent=True) or {}
        question, passages = data.get("question", ""), data.get("passages", [])
        if not isinstance(question, str) or not isinstance(passages, list) or not all(isinstance(p, str) for p in passages):
            return jsonify(error="Send a question and a list of passages."), 400
        if len(question) > MAX_QUESTION:
            return jsonify(error=f"The question is limited to {MAX_QUESTION} characters."), 400
        if any(len(p) > MAX_PASSAGE for p in passages):
            return jsonify(error=f"Each passage is limited to {MAX_PASSAGE} characters."), 400
        try:
            result = engine.analyse(question, passages)
        except ValueError as e:
            return jsonify(error=str(e)), 400
        cur = db().execute(
            "INSERT INTO runs (created_at, question, engine, top_score, verdict, passages, result) VALUES (?,?,?,?,?,?,?)",
            (datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"), question.strip(), result["engine"], result["top_score"],
             result["verdict"], json.dumps(passages), json.dumps(result)))
        db().commit()
        result["run_id"] = cur.lastrowid
        return jsonify(result)

    # ---------- Excel export ----------
    def cell(v):
        # stop spreadsheet formula injection from user-typed text
        return "'" + v if isinstance(v, str) and v[:1] in ("=", "+", "-", "@", "\t", "\r") else v

    @app.get("/export.xlsx")
    @login_required
    def export():
        wb = Workbook()
        ws = wb.active
        ws.title = "Runs"
        ws.append(["Run", "Date (UTC)", "Question", "Engine", "Top score %", "Verdict", "Top passage", "Missing words"])
        wp = wb.create_sheet("Passages")
        wp.append(["Run", "Passage", "Similarity %", "Dense rank", "Rerank score %", "New position", "Text"])
        for r in db().execute("SELECT * FROM runs ORDER BY id").fetchall():
            res = json.loads(r["result"])
            top = next(x for x in res["rows"] if x["new_position"] == 1)
            ws.append([r["id"], r["created_at"], cell(r["question"]), r["engine"], r["top_score"], r["verdict"], cell(top["passage"]), cell(", ".join(res["missing_words"]))])
            for x in res["rows"]:
                wp.append([r["id"], x["index"], x["similarity"], x["dense_rank"], x["rerank_score"], x["new_position"], cell(x["passage"])])
        buf = io.BytesIO()
        wb.save(buf)
        buf.seek(0)
        return send_file(buf, as_attachment=True, download_name="analysis-history.xlsx",
                         mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")

    return app


if __name__ == "__main__":
    app = create_app()
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", 5000)))

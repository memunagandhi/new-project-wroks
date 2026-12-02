"""Shared test helpers: a tiny client wrapper that handles sign-in and CSRF tokens."""
import os
import re
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

ADMIN_PW = "admin-password-123"
SECRET = "a-long-test-secret-key-1234567890"


def make_app(factory, seed=False, **cfg):
    """factory(config) -> app. Uses a throwaway database."""
    tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
    config = {"ADMIN_PASSWORD": ADMIN_PW, "SECRET_KEY": SECRET, "DATABASE_PATH": os.path.join(tmp.name, "t.db"), "SEED_DEMO": seed}
    config.update(cfg)
    app = factory(config)
    app._tmp = tmp
    app._db_path = config["DATABASE_PATH"]
    return app


class Client:
    def __init__(self, app):
        self.app = app
        self.c = app.test_client()

    def token(self, path="/login"):
        html = self.c.get(path).get_data(as_text=True)
        m = re.search(r'name="csrf_token" value="([^"]+)"', html)
        return m.group(1) if m else None

    def login(self, username="admin", password=ADMIN_PW):
        t = self.token()
        return self.c.post("/login", data={"username": username, "password": password, "csrf_token": t})

    def post(self, path, data=None, page=None, **kw):
        """POST with a valid CSRF token taken from `page` (any page that renders one)."""
        t = self.token(page or "/users")
        d = dict(data or {})
        d["csrf_token"] = t
        return self.c.post(path, data=d, **kw)

    def get(self, path, **kw):
        return self.c.get(path, **kw)

    def text(self, path, **kw):
        return self.c.get(path, **kw).get_data(as_text=True)

    def db(self):
        return _DB(self.app._db_path)


class _Result:
    def __init__(self, rows):
        self.rows = rows

    def fetchone(self):
        return self.rows[0] if self.rows else None

    def fetchall(self):
        return self.rows


class _DB:
    """Opens a connection per query and closes it, so Windows can delete the temp database afterwards."""
    def __init__(self, path):
        self.path = path

    def execute(self, sql, params=()):
        import sqlite3
        c = sqlite3.connect(self.path)
        c.row_factory = sqlite3.Row
        try:
            rows = c.execute(sql, params).fetchall()
            c.commit()
            return _Result(rows)
        finally:
            c.close()

"""Tests for the bizkit framework using a small toy spec."""
import unittest

from helpers import ADMIN_PW, SECRET, Client, make_app  # noqa: E402 (helpers fixes sys.path)
from bizkit import ActionError, create_app


def restock(db, row, user, form):
    db.execute("UPDATE items SET qty = qty + 10 WHERE id = ?", (row["id"],))
    return "Added 10."


def fail(db, row, user, form):
    db.execute("UPDATE items SET qty = 0 WHERE id = ?", (row["id"],))     # change that must be rolled back
    raise ActionError("Nope, not allowed.")


def validate_item(db, data, row_id):
    if data["name"].lower() == "forbidden":
        return {"name": "That name is not allowed."}


TOY = {
    "name": "Toy Shop", "slug": "toy", "currency": "$", "menu": ["categories", "items"],
    "entities": {
        "categories": {"label": "Categories", "singular": "Category", "table": "categories", "title": "name", "list": ["name"], "search": ["name"], "order": '"categories".name',
                       "fields": [{"name": "name", "type": "text", "required": True, "unique": True, "max": 40}]},
        "items": {"label": "Items", "singular": "Item", "table": "items", "title": "name", "list": ["name", "category_id", "qty", "price", "status", "due"], "search": ["name"], "filters": ["status", "category_id"],
                  "validate": validate_item,
                  "actions": [{"name": "restock", "label": "Restock", "fn": restock, "roles": ["admin", "staff"]},
                              {"name": "fail", "label": "Fail", "fn": fail, "roles": ["admin", "staff"]},
                              {"name": "adminonly", "label": "Admin", "fn": restock, "roles": ["admin"]}],
                  "fields": [{"name": "name", "type": "text", "required": True, "max": 60},
                             {"name": "category_id", "label": "Category", "type": "fk", "to": "categories", "required": True},
                             {"name": "qty", "type": "int", "min": 0, "max": 1000, "default": 0},
                             {"name": "price", "type": "money", "min": 0},
                             {"name": "status", "type": "choice", "choices": ["Active", "Retired"], "default": "Active"},
                             {"name": "email", "type": "email"}, {"name": "due", "type": "date"}, {"name": "live", "type": "bool"}]},
    },
    "dashboard": {"cards": [{"label": "Items", "sql": "SELECT COUNT(*) FROM items"}, {"label": "Stock value", "sql": "SELECT COALESCE(SUM(qty*price),0) FROM items", "format": "money"}],
                  "tables": [{"title": "Low stock", "sql": "SELECT name, qty FROM items WHERE qty < 5 ORDER BY qty", "columns": ["Name", "Qty"]}]},
}


def factory(cfg):
    return create_app(TOY, cfg)


class Base(unittest.TestCase):
    def setUp(self):
        self.app = make_app(factory)
        self.a = Client(self.app)
        self.a.login()
        self.a.post("/e/categories/new", {"name": "Dolls"}, page="/e/categories/new")

    def tearDown(self):
        self.app._tmp.cleanup()

    def item(self, **over):
        d = {"name": "Robot", "category_id": "1", "qty": "3", "price": "9.99", "status": "Active", "email": "", "due": ""}
        d.update(over)
        return self.a.post("/e/items/new", d, page="/e/items/new")

    def staff(self):
        self.a.post("/users", {"username": "sam", "password": "staff-password-1", "role": "staff"}, page="/users")
        s = Client(self.app)
        s.login("sam", "staff-password-1")
        return s


class Startup(unittest.TestCase):
    def test_refuses_weak_config(self):
        for pw, key in [("short", SECRET), (ADMIN_PW, "short"), ("", "")]:
            with self.assertRaises(RuntimeError):
                create_app(TOY, {"ADMIN_PASSWORD": pw, "SECRET_KEY": key, "DATABASE_PATH": "x.db"})


class Auth(Base):
    def test_everything_requires_login(self):
        c = Client(self.app)
        for p in ("/", "/e/items/", "/e/items/new", "/e/items/1/edit", "/e/items/export.csv", "/users", "/audit"):
            r = c.get(p)
            self.assertEqual(r.status_code, 302, p)
            self.assertIn("/login", r.headers["Location"])
        self.assertEqual(c.get("/healthz").status_code, 200)

    def test_login_logout_cookie_and_headers(self):
        c = Client(self.app)
        self.assertEqual(c.login("admin", "wrong-password-xx").status_code, 401)
        self.assertEqual(c.login("nobody", ADMIN_PW).status_code, 401)
        r = c.login()
        self.assertEqual(r.status_code, 302)
        ck = [h for h in r.headers.getlist("Set-Cookie") if h.startswith("toy_session=")][0]
        self.assertIn("HttpOnly", ck); self.assertIn("SameSite=Lax", ck)
        h = c.get("/").headers
        self.assertIn("noindex", h["X-Robots-Tag"]); self.assertEqual(h["X-Frame-Options"], "DENY"); self.assertEqual(h["Cache-Control"], "no-store")
        c.post("/logout", page="/")
        self.assertEqual(c.get("/").status_code, 302)

    def test_open_redirect_blocked_and_rate_limit(self):
        c = Client(self.app)
        t = c.token()
        r = c.c.post("/login?next=//evil.example", data={"username": "admin", "password": ADMIN_PW, "csrf_token": t})
        self.assertEqual(r.headers["Location"], "/")
        c2 = Client(self.app); t2 = c2.token()
        for _ in range(8):
            c2.c.post("/login", data={"username": "admin", "password": "nope-nope-nope", "csrf_token": t2})
        self.assertEqual(c2.c.post("/login", data={"username": "admin", "password": ADMIN_PW, "csrf_token": t2}).status_code, 429)

    def test_csrf_is_required_on_every_post(self):
        r = self.a.c.post("/e/items/new", data={"name": "x"})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.a.c.post("/e/items/1/delete").status_code, 400)
        self.assertEqual(self.a.c.post("/logout").status_code, 400)


class Crud(Base):
    def test_create_edit_list_and_dashboard(self):
        self.assertEqual(self.item().status_code, 302)
        self.assertIn("Robot", self.a.text("/e/items/"))
        self.assertEqual(self.a.post("/e/items/1/edit", {"name": "Robot 2", "category_id": "1", "qty": "4", "price": "5", "status": "Active"}, page="/e/items/1/edit").status_code, 302)
        page = self.a.text("/e/items/")
        self.assertIn("Robot 2", page); self.assertIn("Dolls", page); self.assertIn("$5.00", page)
        dash = self.a.text("/")
        self.assertIn("$20.00", dash)         # 4 x 5.00
        self.assertIn("Low stock", dash)

    def test_validation_messages(self):
        cases = [({"name": ""}, "Name is required"), ({"qty": "-1"}, "at least 0"), ({"qty": "5000"}, "at most 1000"), ({"qty": "abc"}, "must be a number"),
                 ({"status": "Weird"}, "one of"), ({"email": "nope"}, "valid email"), ({"due": "31/12/2026"}, "YYYY-MM-DD"), ({"category_id": "99"}, "does not exist"),
                 ({"name": "Forbidden"}, "not allowed")]
        for over, msg in cases:
            r = self.item(**over)
            self.assertEqual(r.status_code, 400, over)
            self.assertIn(msg, r.get_data(as_text=True), over)
        self.assertEqual(self.a.db().execute("SELECT COUNT(*) FROM items").fetchone()[0], 0)

    def test_unique_conflict_is_a_message_not_a_crash(self):
        r = self.a.post("/e/categories/new", {"name": "Dolls"}, page="/e/categories/new")
        self.assertEqual(r.status_code, 400); self.assertIn("already exists", r.get_data(as_text=True))

    def test_delete_rules(self):
        self.item()
        s = self.staff()
        self.assertEqual(s.post("/e/items/1/delete", page="/e/items/").status_code, 403)             # staff cannot delete
        r = self.a.post("/e/categories/1/delete", page="/e/categories/", follow_redirects=True)      # category is in use
        self.assertIn("cannot be deleted", r.get_data(as_text=True))
        self.assertEqual(self.a.post("/e/items/1/delete", page="/e/items/").status_code, 302)
        self.assertEqual(self.a.db().execute("SELECT COUNT(*) FROM items").fetchone()[0], 0)
        self.assertEqual(self.a.post("/e/categories/1/delete", page="/e/categories/").status_code, 302)
        self.assertEqual(self.a.get("/e/items/99/edit").status_code, 404)

    def test_search_filter_sort_paginate(self):
        self.a.post("/e/categories/new", {"name": "Cars"}, page="/e/categories/new")
        for i in range(30):
            self.item(name=f"Item {i:02d}", category_id="2" if i % 2 else "1", status="Retired" if i % 3 == 0 else "Active")
        p1 = self.a.text("/e/items/")
        self.assertIn("Page 1 of 2", p1); self.assertIn("Next", p1)
        self.assertIn("Item 07", self.a.text("/e/items/?q=Item+07"))
        self.assertNotIn("Item 08", self.a.text("/e/items/?q=Item+07"))
        retired = self.a.text("/e/items/?status=Retired")
        self.assertIn("Item 00", retired); self.assertNotIn("Item 01", retired)
        asc = self.a.text("/e/items/?sort=name&dir=asc"); desc = self.a.text("/e/items/?sort=name&dir=desc")
        self.assertLess(asc.index("Item 00"), asc.index("Item 05"))
        self.assertLess(desc.index("Item 29"), desc.index("Item 25"))
        self.assertNotIn("Item 00", self.a.text("/e/items/?q=%25"))                              # a literal % must not match everything
        self.assertEqual(self.a.get("/e/items/?sort=name;DROP+TABLE+items").status_code, 200)    # unknown sort column is ignored
        self.assertEqual(self.a.db().execute("SELECT COUNT(*) FROM items").fetchone()[0], 30)    # table still intact

    def test_html_is_escaped(self):
        self.item(name="<script>alert(1)</script>")
        page = self.a.text("/e/items/")
        self.assertNotIn("<script>alert(1)</script>", page); self.assertIn("&lt;script&gt;", page)


class Actions(Base):
    def test_action_roles_rollback_and_audit(self):
        self.item(qty="3")
        s = self.staff()
        self.assertEqual(s.post("/e/items/1/do/restock", page="/e/items/").status_code, 302)
        self.assertEqual(self.a.db().execute("SELECT qty FROM items").fetchone()[0], 13)
        self.assertEqual(s.post("/e/items/1/do/adminonly", page="/e/items/").status_code, 403)      # role gate
        self.assertEqual(s.post("/e/items/1/do/nothing", page="/e/items/").status_code, 404)
        r = s.post("/e/items/1/do/fail", page="/e/items/", follow_redirects=True)
        self.assertIn("Nope, not allowed.", r.get_data(as_text=True))
        self.assertEqual(self.a.db().execute("SELECT qty FROM items").fetchone()[0], 13)             # rolled back
        log = self.a.text("/audit")
        self.assertIn("action:restock", log); self.assertIn("create", log); self.assertIn("login", log)


class Export(Base):
    def test_csv_labels_formulas_and_filters(self):
        self.item(name="=HYPERLINK(\"http://x\")", status="Retired")
        self.item(name="Plain")
        r = self.a.get("/e/items/export.csv")
        self.assertEqual(r.status_code, 200); self.assertIn("text/csv", r.headers["Content-Type"])
        body = r.get_data(as_text=True)
        self.assertIn("Category", body); self.assertIn("Dolls", body)
        self.assertIn("'=HYPERLINK", body)                                 # formula injection neutralised
        only = self.a.text("/e/items/export.csv?status=Retired")
        self.assertIn("HYPERLINK", only); self.assertNotIn("Plain", only)


class Users(Base):
    def test_user_management_and_roles(self):
        s = self.staff()
        for p in ("/users", "/audit"):
            self.assertEqual(s.get(p).status_code, 403)
        self.assertEqual(s.get("/").status_code, 200)
        r = self.a.post("/users", {"username": "x", "password": "short", "role": "staff"}, page="/users")
        self.assertEqual(r.status_code, 400); self.assertIn("at least 10", r.get_data(as_text=True))
        r = self.a.post("/users", {"username": "sam", "password": "another-password-1", "role": "staff"}, page="/users")
        self.assertIn("taken", r.get_data(as_text=True))
        uid = self.a.db().execute("SELECT id FROM _users WHERE username='sam'").fetchone()[0]
        self.a.post(f"/users/{uid}/toggle", page="/users")
        self.assertEqual(Client(self.app).login("sam", "staff-password-1").status_code, 401)          # disabled users cannot sign in
        me = self.a.db().execute("SELECT id FROM _users WHERE username='admin'").fetchone()[0]
        self.a.post(f"/users/{me}/toggle", page="/users")
        self.assertEqual(self.a.get("/").status_code, 200)                                            # cannot lock yourself out

    def test_passwords_are_hashed(self):
        raw = open(self.app._db_path, "rb").read()
        self.assertNotIn(ADMIN_PW.encode(), raw)


if __name__ == "__main__":
    unittest.main(verbosity=2)

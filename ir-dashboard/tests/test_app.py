import io
import json
import os
import re
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import engine  # noqa: E402
from app import create_app  # noqa: E402
from openpyxl import load_workbook  # noqa: E402

PW, SECRET = "correct horse battery", "a-long-test-secret-key-1234567890"
Q = "How do I choose a solar panel installer?"
GOOD = "To choose a solar panel installer, check that they are licensed, compare at least three written quotes and ask to speak to past customers."
MID = "Solar panel prices depend on the size of the roof and the panel you pick."
OFF = "Our company was founded in 2010 and we love working with our customers every day."


class EngineTests(unittest.TestCase):
    def test_direct_answer_wins_and_is_high(self):
        r = engine.analyse(Q, [OFF, MID, GOOD])
        self.assertEqual(r["top_index"], 3)
        self.assertGreaterEqual(r["top_score"], 80)
        self.assertEqual(r["verdict"], "high")
        self.assertEqual(r["missing_words"], [])

    def test_verdict_thresholds(self):
        r = engine.analyse(Q, [OFF, MID, "Panels need an installer."])
        self.assertIn(r["verdict"], ("moderate", "low"))
        self.assertLess(r["top_score"], 80)
        low = engine.analyse(Q, [OFF, "Free delivery on all orders today.", "Our team loves coffee."])
        self.assertEqual(low["verdict"], "low")

    def test_missing_words_are_reported(self):
        r = engine.analyse("How much does a solar battery cost?", ["Solar systems can include a battery.", OFF, "Panels are made of silicon."])
        self.assertIn("cost", r["missing_words"])

    def test_positions_are_a_permutation_and_shifts_consistent(self):
        r = engine.analyse(Q, [OFF, MID, GOOD, "A second installer guide for solar panel buyers."])
        self.assertEqual(sorted(x["new_position"] for x in r["rows"]), [1, 2, 3, 4])
        self.assertEqual(sorted(x["dense_rank"] for x in r["rows"]), [1, 2, 3, 4])
        for x in r["rows"]:
            self.assertEqual(x["shift"], x["dense_rank"] - x["new_position"])

    def test_validation(self):
        with self.assertRaises(ValueError): engine.analyse(Q, [GOOD, MID])            # fewer than 3
        with self.assertRaises(ValueError): engine.analyse(Q, [GOOD, MID, ""])        # empty passage
        with self.assertRaises(ValueError): engine.analyse("the of a", [GOOD, MID, OFF])  # no meaningful words
        with self.assertRaises(ValueError): engine.analyse(Q, ["x"] * 11)

    def test_deterministic(self):
        self.assertEqual(engine.analyse(Q, [OFF, MID, GOOD]), engine.analyse(Q, [OFF, MID, GOOD]))


class AppTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.app = create_app({"DASHBOARD_PASSWORD": PW, "SECRET_KEY": SECRET, "DATABASE_PATH": os.path.join(self.tmp.name, "t.db")})
        self.c = self.app.test_client()

    def tearDown(self):
        self.tmp.cleanup()

    def token(self, path="/login"):
        html = self.c.get(path).get_data(as_text=True)
        return re.search(r'name="csrf_token" value="([^"]+)"', html).group(1) if 'name="csrf_token"' in html else re.search(r'data-csrf="([^"]+)"', html).group(1)

    def login(self):
        t = self.token()
        return self.c.post("/login", data={"password": PW, "csrf_token": t})

    def api_token(self):
        return re.search(r'data-csrf="([^"]+)"', self.c.get("/").get_data(as_text=True)).group(1)

    def analyse(self, q=Q, passages=None, token=None):
        return self.c.post("/api/analyze", json={"question": q, "passages": passages or [OFF, MID, GOOD]}, headers={"X-CSRF-Token": token or self.api_token()})

    # ---- startup rules
    def test_refuses_weak_password_or_secret(self):
        with self.assertRaises(RuntimeError): create_app({"DASHBOARD_PASSWORD": "short", "SECRET_KEY": SECRET})
        with self.assertRaises(RuntimeError): create_app({"DASHBOARD_PASSWORD": PW, "SECRET_KEY": "short"})
        with self.assertRaises(RuntimeError): create_app({"DASHBOARD_PASSWORD": "", "SECRET_KEY": ""})

    # ---- everything is protected
    def test_pages_and_api_require_login(self):
        for p in ("/", "/history", "/runs/1", "/export.xlsx"):
            r = self.c.get(p)
            self.assertEqual(r.status_code, 302, p)
            self.assertIn("/login", r.headers["Location"])
        self.assertEqual(self.c.post("/api/analyze", json={}).status_code, 401)
        self.assertEqual(self.c.get("/healthz").status_code, 200)

    def test_login_wrong_and_right_and_session_length(self):
        t = self.token()
        self.assertEqual(self.c.post("/login", data={"password": "wrong-password-1", "csrf_token": t}).status_code, 401)
        self.assertEqual(self.c.post("/login", data={"password": PW}).status_code, 400)          # no CSRF token
        r = self.login()
        self.assertEqual(r.status_code, 302)
        self.assertEqual(self.c.get("/").status_code, 200)
        self.assertEqual(self.app.config["PERMANENT_SESSION_LIFETIME"], 8 * 3600)
        cookie = [h for h in r.headers.getlist("Set-Cookie") if h.startswith("session=")][0]
        self.assertIn("HttpOnly", cookie); self.assertIn("SameSite=Lax", cookie)

    def test_open_redirect_blocked(self):
        t = self.token()
        r = self.c.post("/login?next=//evil.example/x", data={"password": PW, "csrf_token": t})
        self.assertEqual(r.headers["Location"], "/")

    def test_login_is_rate_limited(self):
        t = self.token()
        for _ in range(8): self.c.post("/login", data={"password": "nope-nope-nope", "csrf_token": t})
        self.assertEqual(self.c.post("/login", data={"password": PW, "csrf_token": t}).status_code, 429)

    def test_security_headers(self):
        self.login()
        h = self.c.get("/").headers
        self.assertIn("noindex", h["X-Robots-Tag"]); self.assertEqual(h["X-Frame-Options"], "DENY"); self.assertEqual(h["Cache-Control"], "no-store")

    # ---- analysis, history, export
    def test_analyse_requires_csrf_and_validates(self):
        self.login()
        self.assertEqual(self.analyse(token="wrong").status_code, 400)
        self.assertEqual(self.analyse(passages=[GOOD, MID]).status_code, 400)
        self.assertEqual(self.analyse(q="x" * 301).status_code, 400)
        self.assertEqual(self.analyse(passages=[GOOD, MID, "y" * 2001]).status_code, 400)

    def test_analyse_saves_history_detail_and_export(self):
        self.login()
        d = self.analyse().get_json()
        self.assertEqual(d["top_index"], 3); self.assertEqual(d["verdict"], "high"); self.assertEqual(d["run_id"], 1)
        self.assertEqual({"similarity", "dense_rank", "rerank_score", "new_position", "arrow"} <= set(d["rows"][0]), True)
        self.assertIn("#1", self.c.get("/history").get_data(as_text=True))
        detail = self.c.get("/runs/1").get_data(as_text=True)
        self.assertIn(Q, detail); self.assertEqual(self.c.get("/runs/99").status_code, 404)
        x = self.c.get("/export.xlsx")
        self.assertEqual(x.status_code, 200)
        wb = load_workbook(io.BytesIO(x.data))
        self.assertEqual(wb.sheetnames, ["Runs", "Passages"])
        self.assertEqual(wb["Runs"].max_row, 2); self.assertEqual(wb["Passages"].max_row, 4)

    def test_html_in_passages_is_escaped_and_excel_formulas_neutralised(self):
        self.login()
        evil = "<script>alert(1)</script> solar panel installer"
        self.analyse(q="=HYPERLINK(\"http://x\") solar installer", passages=[evil, MID, OFF])
        page = self.c.get("/runs/1").get_data(as_text=True)
        self.assertNotIn("<script>alert(1)</script>", page); self.assertIn("&lt;script&gt;", page)
        ws = load_workbook(io.BytesIO(self.c.get("/export.xlsx").data))["Runs"]
        self.assertTrue(str(ws.cell(2, 3).value).startswith("'="))

    def test_no_secrets_in_database(self):
        self.login(); self.analyse()
        raw = open(self.app.config["DATABASE_PATH"], "rb").read()
        self.assertNotIn(PW.encode(), raw); self.assertNotIn(SECRET.encode(), raw)


if __name__ == "__main__":
    unittest.main(verbosity=2)

import json
import os
import re
import sqlite3
import sys
import tempfile
import unittest
from datetime import datetime, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import app as clinic  # noqa: E402
from app import IST, create_app, day_summary, normalise_mobile, open_status  # noqa: E402

PW, SECRET = "clinic-admin-pass", "a-long-test-secret-key-1234567890"
MONDAY = datetime(2026, 12, 7, 10, 0, tzinfo=IST)           # a Monday, 10:00 in India


def at(day_offset=0, hour=10, minute=0):
    return (MONDAY + timedelta(days=day_offset)).replace(hour=hour, minute=minute)


class Hours(unittest.TestCase):
    SPLIT = [(d, "09:00", "13:00") for d in range(6)] + [(d, "16:00", "20:00") for d in range(6)]      # Mon-Sat split shift, Sunday closed

    def test_open_during_either_shift(self):
        self.assertEqual(open_status(self.SPLIT, at(0, 10)), (True, "Open now · closes at 13:00"))
        self.assertEqual(open_status(self.SPLIT, at(0, 17, 30)), (True, "Open now · closes at 20:00"))

    def test_boundaries_open_is_inclusive_close_is_exclusive(self):
        self.assertTrue(open_status(self.SPLIT, at(0, 9, 0))[0]); self.assertFalse(open_status(self.SPLIT, at(0, 13, 0))[0])
        self.assertTrue(open_status(self.SPLIT, at(0, 12, 59))[0]); self.assertTrue(open_status(self.SPLIT, at(0, 16, 0))[0]); self.assertFalse(open_status(self.SPLIT, at(0, 20, 0))[0])

    def test_closed_messages_point_to_the_next_opening(self):
        self.assertEqual(open_status(self.SPLIT, at(0, 7)), (False, "Closed · opens today at 09:00"))
        self.assertEqual(open_status(self.SPLIT, at(0, 14, 30)), (False, "Closed · opens today at 16:00"))      # the afternoon break
        self.assertEqual(open_status(self.SPLIT, at(0, 21)), (False, "Closed · opens tomorrow at 09:00"))
        self.assertEqual(open_status(self.SPLIT, at(5, 21)), (False, "Closed · opens Monday at 09:00"))           # Saturday night: Sunday is closed
        self.assertEqual(open_status(self.SPLIT, at(6, 11)), (False, "Closed · opens tomorrow at 09:00"))         # Sunday

    def test_branch_with_no_hours_is_closed(self):
        self.assertEqual(open_status([], at()), (False, "Closed"))

    def test_day_summary_shows_split_shifts_and_closed_days(self):
        d = dict(day_summary(self.SPLIT))
        self.assertEqual(d["Monday"], "09:00 to 13:00 and 16:00 to 20:00"); self.assertEqual(d["Sunday"], "Closed")

    def test_ist_is_a_fixed_plus_five_thirty(self):
        self.assertEqual(IST.utcoffset(None), timedelta(hours=5, minutes=30))


class Mobile(unittest.TestCase):
    def test_indian_mobile_formats(self):
        for raw in ["9876543210", "+91 98765 43210", "+919876543210", "09876543210", "91-9876543210", "6000000000"]:
            self.assertEqual(normalise_mobile(raw), raw.replace("+", "").replace(" ", "").replace("-", "")[-10:], raw)
        for raw in ["", "12345", "5876543210", "98765432101", "abcdefghij", "+1 555 123 4567", "98765 4321"]:
            self.assertIsNone(normalise_mobile(raw), raw)


class Site(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.sent = []
        self.t = [MONDAY]
        self.app = create_app({"ADMIN_PASSWORD": PW, "SECRET_KEY": SECRET, "DATABASE_PATH": os.path.join(self.tmp.name, "c.db"), "SITE_ORIGIN": "https://clinic.example", "NOTIFY_EMAIL": "frontdesk@example.com"},
                              mailer=lambda to, subj, body: self.sent.append((to, subj, body)), clock=lambda: self.t[0])
        self.c = self.app.test_client()

    def tearDown(self):
        self.tmp.cleanup()
        clinic.os  # noqa: B018

    def q(self, sql, *p):
        c = sqlite3.connect(self.app.config.get("DB") or os.path.join(self.tmp.name, "c.db")); c.row_factory = sqlite3.Row
        try:
            return c.execute(sql, p).fetchall()
        finally:
            c.close()

    def token(self, path="/contact/"):
        return re.search(r'name="csrf_token" value="([^"]+)"', self.c.get(path).get_data(as_text=True)).group(1)

    def form(self, **over):
        d = {"branch_id": "1", "service_id": "1", "name": "Asha Rao", "mobile": "98765 43210", "email": "", "preferred_date": (MONDAY.date() + timedelta(days=3)).isoformat(),
             "preferred_window": "Morning (9-12)", "consent": "yes", "company_website": ""}
        d.update(over)
        return d

    def send(self, **over):
        d = self.form(**over)
        d["csrf_token"] = over.get("csrf_token", self.token())
        return self.c.post("/contact/", data=d)

    # ---------------------------------------------------------------- startup and basics
    def test_refuses_weak_config(self):
        for pw, key in [("short", SECRET), (PW, "short")]:
            with self.assertRaises(RuntimeError):
                create_app({"ADMIN_PASSWORD": pw, "SECRET_KEY": key, "DATABASE_PATH": os.path.join(self.tmp.name, "x.db")})

    def test_pages_load_and_have_unique_titles_canonicals_and_one_h1(self):
        pages = ["/", "/branches/", "/services/", "/contact/"] + [f"/branches/{s}/" for s in ("adajan", "vesu", "alkapuri")] + [f"/services/{s[0]}/" for s in __import__("seed").SERVICES]
        titles, canon = set(), set()
        for p in pages:
            r = self.c.get(p); h = r.get_data(as_text=True)
            self.assertEqual(r.status_code, 200, p)
            t = re.search(r"<title>([^<]*)", h).group(1)
            self.assertNotIn(t, titles, f"duplicate title {t}"); titles.add(t)
            c = re.search(r'rel="canonical" href="([^"]+)"', h).group(1)
            self.assertEqual(c, "https://clinic.example" + p); canon.add(c)
            self.assertEqual(len(re.findall(r"<h1[\s>]", h)), 1, p)
            self.assertRegex(h, r'name="description" content="[^"]{30,}"')
            self.assertIn('class="skip"', h)
        self.assertEqual(len(canon), len(pages))
        self.assertEqual(self.c.get("/nope").status_code, 404); self.assertIn("Page not found", self.c.get("/nope").get_data(as_text=True))

    def test_sitemap_robots_health_and_headers(self):
        sm = self.c.get("/sitemap.xml").get_data(as_text=True)
        self.assertEqual(sm.count("<loc>"), 4 + 3 + 8); self.assertIn("https://clinic.example/branches/vesu/", sm); self.assertNotIn("admin", sm)
        rb = self.c.get("/robots.txt").get_data(as_text=True)
        self.assertIn("Disallow: /admin/", rb); self.assertIn("Sitemap: https://clinic.example/sitemap.xml", rb)
        self.assertEqual(self.c.get("/healthz").data, b"ok")
        h = self.c.get("/").headers
        self.assertEqual(h["X-Frame-Options"], "DENY"); self.assertIn("default-src 'self'", h["Content-Security-Policy"])

    # ---------------------------------------------------------------- branch pages and data model
    def test_branch_page_hours_status_and_schema_agree(self):
        h = self.c.get("/branches/adajan/").get_data(as_text=True)
        self.assertIn("Open now · closes at 13:00", h)
        self.assertIn("09:00 to 13:00 and 16:00 to 20:00", h); self.assertRegex(h, r"Sunday</th><td>Closed")
        ld = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', h, re.S).group(1))
        self.assertEqual(ld["@type"], "Dentist"); self.assertEqual(ld["address"]["addressLocality"], "Surat")
        mon = [o for o in ld["openingHoursSpecification"] if o["dayOfWeek"] == "Monday"]
        self.assertEqual(sorted((o["opens"], o["closes"]) for o in mon), [("09:00", "13:00"), ("16:00", "20:00")])
        self.assertFalse(any(o["dayOfWeek"] == "Sunday" for o in ld["openingHoursSpecification"]))
        self.assertNotIn("aggregateRating", json.dumps(ld)); self.assertNotIn("review", json.dumps(ld).lower())

    def test_open_badge_follows_the_clock(self):
        self.t[0] = at(0, 14, 30)
        self.assertIn("Closed · opens today at 16:00", self.c.get("/branches/adajan/").get_data(as_text=True))
        self.t[0] = at(6, 11)                                                                              # Sunday: Alkapuri is open 10-13, Vesu closed
        self.assertIn("Open now · closes at 13:00", self.c.get("/branches/alkapuri/").get_data(as_text=True))
        self.assertIn("Closed · opens tomorrow at 10:00", self.c.get("/branches/vesu/").get_data(as_text=True))

    def test_branch_pages_list_only_their_own_services(self):
        vesu = self.c.get("/branches/vesu/").get_data(as_text=True)
        for yes in ("Check-ups and cleaning", "Fillings", "Children&#39;s dentistry"):
            self.assertIn(yes, vesu)
        for no in ("Root canal treatment", "Dental implants", "Emergency dental care"):
            self.assertNotIn(no, vesu)
        rc = self.c.get("/services/root-canal-treatment/").get_data(as_text=True)
        self.assertIn("Adajan", rc); self.assertIn("Alkapuri", rc); self.assertNotIn("Vesu", rc)

    def test_city_filter_on_the_directory(self):
        v = self.c.get("/branches/?city=Vadodara").get_data(as_text=True)
        self.assertIn("Alkapuri", v); self.assertNotIn("Adajan", v)
        self.assertIn("in Vadodara", re.search(r"<title>([^<]*)", v).group(1))
        self.assertIn("No branches", self.c.get("/branches/?city=Mumbai").get_data(as_text=True))

    def test_enquiry_links_prefill_branch_and_service(self):
        h = self.c.get("/contact/?branch=vesu&service=fillings").get_data(as_text=True)
        self.assertRegex(h, r'<option value="2" selected>'); self.assertRegex(h, r'<option value="2" selected>[^<]*</option>')
        self.assertIn('/contact/?branch=adajan&amp;service=fillings', self.c.get("/branches/adajan/").get_data(as_text=True))
        self.assertNotIn("selected", re.search(r'<select id="branch_id".*?</select>', self.c.get("/contact/?branch=nope").get_data(as_text=True), re.S).group(0))

    # ---------------------------------------------------------------- enquiry form
    def test_valid_enquiry_is_saved_normalised_and_emailed(self):
        r = self.send(email="Asha@Example.com")
        self.assertEqual(r.status_code, 302); self.assertTrue(r.headers["Location"].endswith("/contact/thank-you/"))
        row = self.q("SELECT * FROM enquiries")[0]
        self.assertEqual((row["mobile"], row["email"], row["status"], row["branch_id"], row["service_id"], row["consent"]), ("9876543210", "Asha@Example.com", "new", 1, 1, 1))
        self.assertEqual(len(self.sent), 1); self.assertIn("not a booked slot", self.sent[0][2]); self.assertIn("frontdesk@example.com", self.sent[0][0])
        thanks = self.c.get("/contact/thank-you/").get_data(as_text=True)
        self.assertIn("not a booked appointment", thanks); self.assertIn('content="noindex, nofollow"', thanks)

    def test_the_form_never_promises_a_slot(self):
        h = self.c.get("/contact/").get_data(as_text=True)
        self.assertIn("does <b>not</b> book a slot", h)

    def test_branch_and_service_must_match_on_the_server(self):
        r = self.send(branch_id="2", service_id="3")                                  # Vesu does not offer root canal
        self.assertEqual(r.status_code, 400); self.assertIn("does not offer Root canal treatment", r.get_data(as_text=True))
        r = self.send(branch_id="3", service_id="8")                                  # Alkapuri does not offer emergency care
        self.assertEqual(r.status_code, 400)
        self.assertEqual(len(self.q("SELECT * FROM enquiries")), 0)
        self.assertEqual(self.send(branch_id="1", service_id="8").status_code, 302)   # Adajan offers it

    def test_field_validation(self):
        cases = [({"branch_id": ""}, "choose a branch"), ({"service_id": ""}, "choose a service"), ({"name": "A"}, "enter your name"), ({"mobile": "12345"}, "valid 10-digit"),
                 ({"mobile": "+1 555 123 4567"}, "valid 10-digit"), ({"email": "nope"}, "valid email"), ({"preferred_date": "2026-01-01"}, "today or a later date"),
                 ({"preferred_date": (MONDAY.date() + timedelta(days=200)).isoformat()}, "within the next 60 days"), ({"preferred_date": ""}, "choose a date"),
                 ({"preferred_window": "Midnight"}, "time window"), ({"consent": ""}, "tick the box"), ({"branch_id": "abc"}, "choose a branch")]
        for over, msg in cases:
            r = self.send(**over)
            self.assertEqual(r.status_code, 400, over); self.assertIn(msg, r.get_data(as_text=True), over)
        self.assertEqual(len(self.q("SELECT * FROM enquiries")), 0)
        self.assertEqual(self.send(preferred_date=MONDAY.date().isoformat()).status_code, 302)            # today is allowed

    def test_validation_errors_keep_what_the_visitor_typed(self):
        h = self.send(name="Keep Me", mobile="nope").get_data(as_text=True)
        self.assertIn('value="Keep Me"', h); self.assertIn("valid 10-digit", h)

    def test_html_in_the_name_is_escaped_everywhere(self):
        self.send(name="<script>alert(1)</script>")
        self.c.post("/admin/login", data={"password": PW, "csrf_token": self.token("/admin/login")})
        page = self.c.get("/admin/enquiries").get_data(as_text=True)
        self.assertNotIn("<script>alert(1)</script>", page); self.assertIn("&lt;script&gt;", page)

    def test_csrf_honeypot_and_rate_limit(self):
        self.assertEqual(self.c.post("/contact/", data=self.form()).status_code, 400)                      # no token
        self.assertEqual(self.send(csrf_token="wrong").status_code, 400)
        self.assertEqual(len(self.q("SELECT * FROM enquiries")), 0)
        bot = self.send(company_website="http://spam.example")
        self.assertEqual(bot.status_code, 302); self.assertEqual(len(self.q("SELECT * FROM enquiries")), 0)  # looks accepted, stores nothing
        codes = [self.send().status_code for _ in range(7)]
        self.assertEqual(codes[:5], [302] * 5); self.assertEqual(codes[5], 429)
        self.assertEqual(len(self.q("SELECT * FROM enquiries")), 5)

    def test_email_failure_does_not_lose_the_enquiry(self):
        def boom(*a):
            raise RuntimeError("smtp down")
        app = create_app({"ADMIN_PASSWORD": PW, "SECRET_KEY": SECRET, "DATABASE_PATH": os.path.join(self.tmp.name, "b.db"), "NOTIFY_EMAIL": "x@example.com"}, mailer=boom, clock=lambda: MONDAY)
        c = app.test_client()
        tok = re.search(r'name="csrf_token" value="([^"]+)"', c.get("/contact/").get_data(as_text=True)).group(1)
        self.assertEqual(c.post("/contact/", data={**self.form(), "csrf_token": tok}).status_code, 302)
        con = sqlite3.connect(os.path.join(self.tmp.name, "b.db")); self.assertEqual(con.execute("SELECT COUNT(*) FROM enquiries").fetchone()[0], 1); con.close()

    # ---------------------------------------------------------------- admin
    def login(self, pw=PW):
        return self.c.post("/admin/login", data={"password": pw, "csrf_token": self.token("/admin/login")})

    def test_admin_requires_sign_in_and_is_not_indexed(self):
        for p in ("/admin/enquiries", "/admin/enquiries.csv"):
            r = self.c.get(p); self.assertEqual(r.status_code, 302); self.assertIn("/admin/login", r.headers["Location"])
        self.assertEqual(self.c.post("/admin/enquiries/1/status", data={"status": "closed"}).status_code, 302)
        self.assertEqual(self.login("wrong-password-xx").status_code, 401)
        self.assertEqual(self.login().status_code, 302)
        r = self.c.get("/admin/enquiries"); self.assertEqual(r.status_code, 200); self.assertIn("noindex", r.headers["X-Robots-Tag"]); self.assertEqual(r.headers["Cache-Control"], "no-store")

    def test_admin_login_is_rate_limited(self):
        tok = self.token("/admin/login")
        for _ in range(8):
            self.c.post("/admin/login", data={"password": "nope-nope-nope", "csrf_token": tok})
        self.assertEqual(self.c.post("/admin/login", data={"password": PW, "csrf_token": tok}).status_code, 429)

    def test_status_filters_search_and_csv(self):
        self.send(name="First One", branch_id="1"); self.send(name="=Two Second", branch_id="2", service_id="2", mobile="9123456780"); self.send(name="Third One", branch_id="3", service_id="4")
        self.login()
        self.c.post("/admin/enquiries/2/status", data={"status": "contacted", "csrf_token": self.token("/admin/enquiries")})
        self.assertEqual([r["status"] for r in self.q("SELECT status FROM enquiries ORDER BY id")], ["new", "contacted", "new"])
        self.assertEqual(self.c.post("/admin/enquiries/1/status", data={"status": "weird", "csrf_token": self.token("/admin/enquiries")}).status_code, 400)
        self.assertEqual(self.c.post("/admin/enquiries/99/status", data={"status": "closed", "csrf_token": self.token("/admin/enquiries")}).status_code, 404)
        self.assertEqual(self.c.post("/admin/enquiries/1/status", data={"status": "closed"}).status_code, 400)               # CSRF
        page = self.c.get("/admin/enquiries?status=contacted").get_data(as_text=True)
        self.assertIn("Second", page); self.assertNotIn("First One", page)
        self.assertIn("Third One", self.c.get("/admin/enquiries?branch=3").get_data(as_text=True)); self.assertNotIn("First One", self.c.get("/admin/enquiries?branch=3").get_data(as_text=True))
        self.assertIn("9123456780", self.c.get("/admin/enquiries?q=91234").get_data(as_text=True)); self.assertNotIn("First One", self.c.get("/admin/enquiries?q=91234").get_data(as_text=True))
        self.assertNotIn("First One", self.c.get("/admin/enquiries?q=%25").get_data(as_text=True))                          # a literal % matches nothing
        csv_ = self.c.get("/admin/enquiries.csv?status=new").get_data(as_text=True)
        self.assertIn("First One", csv_); self.assertNotIn("Second", csv_); self.assertIn("Branch", csv_.splitlines()[0])
        self.assertIn("'=Two", self.c.get("/admin/enquiries.csv").get_data(as_text=True))                                   # formula injection neutralised

    def test_no_personal_data_on_public_pages(self):
        self.send(name="Private Person", mobile="9876500000")
        for p in ("/", "/branches/", "/branches/adajan/", "/services/", "/contact/", "/sitemap.xml"):
            body = self.c.get(p).get_data(as_text=True)
            self.assertNotIn("Private Person", body); self.assertNotIn("9876500000", body)


if __name__ == "__main__":
    unittest.main(verbosity=2)

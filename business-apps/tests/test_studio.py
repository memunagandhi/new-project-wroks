import html
import unittest
from datetime import date, timedelta

from helpers import Client, make_app
from apps.studio import create_app

TODAY = date.today()


class Studio(unittest.TestCase):
    def setUp(self):
        self.app = make_app(create_app, seed=True)
        self.a = Client(self.app)
        self.a.login()

    def tearDown(self):
        self.app._tmp.cleanup()

    def q(self, sql, *p):
        return self.a.db().execute(sql, p).fetchone()

    def act(self, ent, rid, action, **data):
        return html.unescape(self.a.post(f"/e/{ent}/{rid}/do/{action}", data, page=f"/e/{ent}/", follow_redirects=True).get_data(as_text=True))

    def card(self, label):
        import re
        return re.search(rf"<small>{re.escape(label)}</small><b>([^<]*)</b>", self.a.text("/")).group(1)

    def test_dashboard_numbers(self):
        self.assertEqual(self.card("Active members"), "3")          # Ira lapsed
        self.assertEqual(self.card("New enquiries"), "2")
        self.assertEqual(self.card("Renewing in 7 days"), "1")      # Dhruv (4 days)
        self.assertEqual(self.card("Lapsed members"), "1")
        self.assertEqual(self.card("Check-ins today"), "1")
        self.assertEqual(self.card("Revenue this month"), "₹%s.00" % f"{self.q('SELECT SUM(amount) FROM payments')[0]:,.0f}")

    def test_enquiry_flow_to_member(self):
        self.assertIn("Choose the plan", self.act("enquiries", 3, "convert"))                           # Sneha has no plan
        self.assertIn("is now a member", self.act("enquiries", 1, "convert"))
        self.assertEqual(self.q("SELECT status FROM enquiries WHERE id=1")[0], "Joined")
        m = self.q("SELECT id, status, renews_on FROM members WHERE phone='+91 95000 00001'")
        self.assertEqual((m[1], m[2]), ("Active", None))                                                # no payment yet, so no renewal date
        self.assertIn("already marked 'Joined'", self.act("enquiries", 1, "convert"))
        self.assertIn("cannot be changed", self.act("enquiries", 1, "contacted"))
        self.act("enquiries", 2, "decline"); self.assertEqual(self.q("SELECT status FROM enquiries WHERE id=2")[0], "Not joining")

    def test_payment_starts_and_extends_membership(self):
        self.act("enquiries", 1, "convert")
        mid = self.q("SELECT id FROM members WHERE phone='+91 95000 00001'")[0]
        self.a.post("/e/payments/new", {"member_id": str(mid), "amount": "4200", "paid_on": TODAY.isoformat(), "method": "UPI"}, page="/e/payments/new")
        self.assertEqual(self.q("SELECT renews_on FROM members WHERE id=?", mid)[0], (TODAY + timedelta(days=30)).isoformat())
        before = self.q("SELECT renews_on FROM members WHERE id=2")[0]                                  # Dhruv, 4 days left
        self.a.post("/e/payments/new", {"member_id": "2", "amount": "6500", "paid_on": TODAY.isoformat(), "method": "Cash"}, page="/e/payments/new")
        self.assertEqual(self.q("SELECT renews_on FROM members WHERE id=2")[0], (date.fromisoformat(before) + timedelta(days=30)).isoformat())
        self.a.post("/e/payments/new", {"member_id": "3", "amount": "2500", "paid_on": TODAY.isoformat(), "method": "Cash"}, page="/e/payments/new")
        self.assertEqual(self.q("SELECT status, renews_on FROM members WHERE id=3")[0:2][0], "Active")   # lapsed member reactivated

    def test_check_in_rules(self):
        self.assertIn("Already checked in", self.act("members", 1, "attend"))                           # seeded
        self.act("members", 2, "attend", class_name="Bio-Metric HIIT")
        self.assertEqual(self.q("SELECT class_name FROM attendance WHERE member_id=2")[0], "Bio-Metric HIIT")
        self.a.text("/")                                                                                 # dashboard refresh lapses Ira
        self.assertIn("not active", self.act("members", 3, "attend"))
        self.assertIn("Bio-Metric HIIT", self.a.text("/"))                                               # classes attended this week

    def test_validation_and_roles(self):
        r = self.a.post("/e/members/new", {"name": "X", "phone": "+91 90000 00000", "joined": "2026-05-10", "renews_on": "2026-05-01", "status": "Active"}, page="/e/members/new")
        self.assertEqual(r.status_code, 400); self.assertIn("before the joining date", r.get_data(as_text=True))
        self.a.post("/e/members/new", {"name": "No Plan", "phone": "+91 90000 11111", "joined": TODAY.isoformat(), "status": "Active"}, page="/e/members/new")
        mid = self.q("SELECT id FROM members WHERE name='No Plan'")[0]
        self.assertIn("plan first", self.a.post("/e/payments/new", {"member_id": str(mid), "amount": "10", "paid_on": TODAY.isoformat(), "method": "Cash"}, page="/e/payments/new").get_data(as_text=True))
        self.a.post("/users", {"username": "desk", "password": "front-desk-pass1", "role": "staff"}, page="/users")
        s = Client(self.app); s.login("desk", "front-desk-pass1")
        self.assertEqual(s.post("/e/members/1/delete", page="/e/members/").status_code, 403)
        self.assertEqual(s.get("/e/enquiries/").status_code, 200)


if __name__ == "__main__":
    unittest.main(verbosity=2)

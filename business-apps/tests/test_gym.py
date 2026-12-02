import unittest
from datetime import date, timedelta

from helpers import Client, make_app
from apps.gym import create_app

TODAY = date.today()


class Gym(unittest.TestCase):
    def setUp(self):
        self.app = make_app(create_app, seed=True)
        self.a = Client(self.app)
        self.a.login()

    def tearDown(self):
        self.app._tmp.cleanup()

    def q(self, sql, *p):
        return self.a.db().execute(sql, p).fetchone()

    def test_dashboard_matches_the_data(self):
        dash = self.a.text("/")
        active = self.q("SELECT COUNT(*) FROM members WHERE status='Active'")[0]
        self.assertIn(f"<small>Active members</small><b>{active}</b>", dash)
        rev = self.q("SELECT COALESCE(SUM(amount),0) FROM payments WHERE strftime('%Y-%m',paid_on)=strftime('%Y-%m','now','localtime')")[0]
        self.assertIn(f"₹{rev:,.2f}", dash)
        self.assertIn("<small>Check-ins today</small><b>2</b>", dash)
        soon = self.q("SELECT COUNT(*) FROM members WHERE status='Active' AND expires BETWEEN date('now','localtime') AND date('now','localtime','+7 days')")[0]
        self.assertEqual(soon, 2)                                         # Vikram (3 days) and Priya (5 days)
        self.assertIn(f"<small>Expiring in 7 days</small><b>{soon}</b>", dash)

    def test_stale_active_members_are_expired_when_the_dashboard_opens(self):
        self.a.db().execute("UPDATE members SET expires = ? WHERE id = 1", ((TODAY - timedelta(days=1)).isoformat(),))
        self.a.text("/")
        self.assertEqual(self.q("SELECT status FROM members WHERE id=1")[0], "Expired")

    def test_checkin_rules(self):
        r = self.a.post("/e/members/5/do/checkin", page="/e/members/", follow_redirects=True)           # Rahul is expired: action is hidden, but the route must still refuse
        self.assertEqual(self.q("SELECT COUNT(*) FROM checkins WHERE member_id=5")[0], 0)
        self.a.post("/e/members/6/do/checkin", page="/e/members/")                                      # Priya: valid
        self.assertEqual(self.q("SELECT COUNT(*) FROM checkins WHERE member_id=6")[0], 1)
        again = self.a.post("/e/members/6/do/checkin", page="/e/members/", follow_redirects=True)
        self.assertIn("Already checked in today", again.get_data(as_text=True))
        self.assertEqual(self.q("SELECT COUNT(*) FROM checkins WHERE member_id=6")[0], 1)
        already = self.a.post("/e/members/1/do/checkin", page="/e/members/", follow_redirects=True)     # Arjun already checked in by the seed
        self.assertIn("Already checked in", already.get_data(as_text=True))

    def test_manual_checkin_form_applies_the_same_rules(self):
        r = self.a.post("/e/checkins/new", {"member_id": "5", "checked_in_at": f"{TODAY.isoformat()}T09:00"}, page="/e/checkins/new")
        self.assertEqual(r.status_code, 400); self.assertIn("expired", r.get_data(as_text=True).lower())

    def test_payment_renews_membership_from_the_later_of_today_and_expiry(self):
        before = self.q("SELECT expires FROM members WHERE id=3")[0]                                    # Vikram: 3 days left, monthly (30 days)
        self.a.post("/e/payments/new", {"member_id": "3", "amount": "1500", "paid_on": TODAY.isoformat(), "method": "Cash"}, page="/e/payments/new")
        self.assertEqual(self.q("SELECT expires FROM members WHERE id=3")[0], (date.fromisoformat(before) + timedelta(days=30)).isoformat())
        self.a.post("/e/payments/new", {"member_id": "7", "amount": "1500", "paid_on": TODAY.isoformat(), "method": "UPI"}, page="/e/payments/new")      # Kabir expired 40 days ago
        row = self.q("SELECT expires, status FROM members WHERE id=7")
        self.assertEqual((row[0], row[1]), ((TODAY + timedelta(days=30)).isoformat(), "Active"))        # counted from today, and reactivated

    def test_payment_validation(self):
        self.a.post("/e/members/new", {"name": "No Plan", "phone": "+91 90000 11111", "joined": TODAY.isoformat(), "status": "Active"}, page="/e/members/new")
        mid = self.q("SELECT id FROM members WHERE name='No Plan'")[0]
        r = self.a.post("/e/payments/new", {"member_id": str(mid), "amount": "100", "paid_on": TODAY.isoformat(), "method": "Cash"}, page="/e/payments/new")
        self.assertEqual(r.status_code, 400); self.assertIn("plan first", r.get_data(as_text=True))
        self.assertEqual(self.a.post("/e/payments/new", {"member_id": "1", "amount": "0", "paid_on": TODAY.isoformat(), "method": "Cash"}, page="/e/payments/new").status_code, 400)

    def test_freeze_and_resume(self):
        self.a.post("/e/members/3/do/freeze", page="/e/members/")
        self.assertEqual(self.q("SELECT status FROM members WHERE id=3")[0], "Frozen")
        self.a.post("/e/members/3/do/checkin", page="/e/members/")
        self.assertEqual(self.q("SELECT COUNT(*) FROM checkins WHERE member_id=3 AND date(checked_in_at)=date('now','localtime')")[0], 1)   # the seeded one only
        self.a.post("/e/members/3/do/unfreeze", page="/e/members/")
        self.assertEqual(self.q("SELECT status FROM members WHERE id=3")[0], "Active")
        self.assertIn("not frozen", self.a.post("/e/members/3/do/unfreeze", page="/e/members/", follow_redirects=True).get_data(as_text=True))

    def test_member_validation_and_search(self):
        r = self.a.post("/e/members/new", {"name": "Bad Dates", "phone": "+91 90000 22222", "joined": "2026-05-10", "expires": "2026-05-01", "status": "Active"}, page="/e/members/new")
        self.assertEqual(r.status_code, 400); self.assertIn("before the joining date", r.get_data(as_text=True))
        self.assertIn("Sara Khan", self.a.text("/e/members/?q=sara")); self.assertNotIn("Arjun", self.a.text("/e/members/?q=sara"))
        self.assertIn("Kabir", self.a.text("/e/members/?status=Expired")); self.assertNotIn("Arjun", self.a.text("/e/members/?status=Expired"))

    def test_csv_export_resolves_plan_names(self):
        body = self.a.get("/e/members/export.csv").get_data(as_text=True)
        self.assertIn("Plan", body); self.assertIn("Quarterly", body); self.assertIn("Neha Kapoor", body)


if __name__ == "__main__":
    unittest.main(verbosity=2)

import re
import unittest
from datetime import datetime, timedelta

from helpers import Client, make_app
from apps.nail_parlour import create_app


def at(day_offset, hour, minute=0):
    d = (datetime.now() + timedelta(days=day_offset)).replace(hour=hour, minute=minute, second=0, microsecond=0)
    return d.strftime("%Y-%m-%dT%H:%M")


class Nails(unittest.TestCase):
    def setUp(self):
        self.app = make_app(create_app, seed=True)
        self.a = Client(self.app)
        self.a.login()

    def tearDown(self):
        self.app._tmp.cleanup()

    def book(self, **over):
        d = {"client_id": "1", "service_id": "1", "technician_id": "2", "starts_at": at(5, 12), "duration_min": "", "price": "", "status": "Booked"}
        d.update(over)
        return self.a.post("/e/appointments/new", d, page="/e/appointments/new")

    def row(self, sql, *p):
        return self.a.db().execute(sql, p).fetchone()

    def test_seed_and_dashboard_numbers_match_the_data(self):
        dash = self.a.text("/")
        today_n = self.row("SELECT COUNT(*) FROM appointments WHERE date(starts_at)=date('now','localtime') AND status IN ('Booked','Completed')")[0]
        self.assertEqual(today_n, 3)
        self.assertIn("Appointments today", dash)
        paid_month = self.row("SELECT COALESCE(SUM(price),0) FROM appointments WHERE paid=1 AND strftime('%Y-%m',starts_at)=strftime('%Y-%m','now','localtime')")[0]
        self.assertIn(f"₹{paid_month:,.2f}", dash)
        self.assertIn("schedule</h2>", dash); self.assertIn("Aarohi", dash)

    def test_defaults_come_from_the_service(self):
        self.assertEqual(self.book(service_id="5").status_code, 302)                       # acrylic extensions: 120 min, 2800
        r = self.row("SELECT duration_min, price FROM appointments ORDER BY id DESC LIMIT 1")
        self.assertEqual((r[0], r[1]), (120, 2800))

    def test_no_double_booking_for_a_technician(self):
        self.assertEqual(self.book(starts_at=at(6, 12), technician_id="2").status_code, 302)        # 12:00-12:40
        clash = self.book(starts_at=at(6, 12, 30), technician_id="2")                               # 12:30 overlaps
        self.assertEqual(clash.status_code, 400); self.assertIn("overlaps", clash.get_data(as_text=True))
        self.assertEqual(self.book(starts_at=at(6, 12, 40), technician_id="2").status_code, 302)    # starts exactly when the first ends
        self.assertEqual(self.book(starts_at=at(6, 12, 30), technician_id="3").status_code, 302)    # a different technician is fine

    def test_cancelled_appointment_frees_the_slot_and_edit_does_not_clash_with_itself(self):
        self.book(starts_at=at(7, 15), technician_id="2")
        aid = self.row("SELECT id FROM appointments ORDER BY id DESC LIMIT 1")[0]
        self.assertEqual(self.a.post(f"/e/appointments/{aid}/do/cancel", page="/e/appointments/").status_code, 302)
        self.assertEqual(self.book(starts_at=at(7, 15), technician_id="2").status_code, 302)
        form = {"client_id": "1", "service_id": "1", "technician_id": "2", "starts_at": at(7, 15), "status": "Cancelled", "duration_min": "40", "price": "500"}
        self.assertEqual(self.a.post(f"/e/appointments/{aid}/edit", form, page="/e/appointments/").status_code, 302)

    def test_opening_hours(self):
        for hour, minute in [(9, 0), (19, 30), (20, 0)]:      # before opening; 40 min from 19:30 ends 20:10; after closing
            r = self.book(starts_at=at(8, hour, minute))
            self.assertEqual(r.status_code, 400, (hour, minute)); self.assertIn("open 10:00 to 20:00", r.get_data(as_text=True))
        self.assertEqual(self.book(starts_at=at(8, 19, 20)).status_code, 302)                          # ends exactly 20:00

    def test_inactive_service_or_technician_cannot_be_booked(self):
        self.a.post("/e/services/1/edit", {"name": "Classic manicure", "category": "Manicure", "duration_min": "40", "price": "500"}, page="/e/services/1/edit")   # active unticked
        r = self.book(service_id="1")
        self.assertIn("not offered", r.get_data(as_text=True))

    def test_status_flow_and_revenue(self):
        self.book(starts_at=at(0, 18), technician_id="2", service_id="2")      # gel polish, 900
        aid = self.row("SELECT id FROM appointments ORDER BY id DESC LIMIT 1")[0]
        before = self.row("SELECT COALESCE(SUM(price),0) FROM appointments WHERE paid=1 AND date(starts_at)=date('now','localtime')")[0]
        r = self.a.post(f"/e/appointments/{aid}/do/paid", page="/e/appointments/", follow_redirects=True)
        self.assertIn("completed appointment", r.get_data(as_text=True))                                 # cannot pay before completing
        self.a.post(f"/e/appointments/{aid}/do/complete", page="/e/appointments/")
        self.assertEqual(self.row("SELECT status FROM appointments WHERE id=?", aid)[0], "Completed")
        self.assertIn("Only Booked", self.a.post(f"/e/appointments/{aid}/do/cancel", page="/e/appointments/", follow_redirects=True).get_data(as_text=True))
        self.a.post(f"/e/appointments/{aid}/do/paid", page="/e/appointments/")
        self.assertIn("already", self.a.post(f"/e/appointments/{aid}/do/paid", page="/e/appointments/", follow_redirects=True).get_data(as_text=True))
        after = self.row("SELECT COALESCE(SUM(price),0) FROM appointments WHERE paid=1 AND date(starts_at)=date('now','localtime')")[0]
        self.assertEqual(after - before, 900)
        self.assertIn(f"₹{after:,.2f}", self.a.text("/"))

    def test_no_show_rate_and_client_phone_unique(self):
        self.assertIn("No-show rate", self.a.text("/"))
        r = self.a.post("/e/clients/new", {"name": "Dup", "phone": "+91 99000 00001"}, page="/e/clients/new")
        self.assertEqual(r.status_code, 400); self.assertIn("already exists", r.get_data(as_text=True))

    def test_staff_can_book_but_not_delete(self):
        self.a.post("/users", {"username": "front", "password": "front-desk-pass1", "role": "staff"}, page="/users")
        s = Client(self.app); s.login("front", "front-desk-pass1")
        t = s.token("/e/appointments/new")
        r = s.c.post("/e/appointments/new", data={"client_id": "2", "service_id": "1", "technician_id": "3", "starts_at": at(9, 11), "status": "Booked", "csrf_token": t})
        self.assertEqual(r.status_code, 302)
        self.assertEqual(s.post("/e/appointments/1/delete", page="/e/appointments/").status_code, 403)


if __name__ == "__main__":
    unittest.main(verbosity=2)

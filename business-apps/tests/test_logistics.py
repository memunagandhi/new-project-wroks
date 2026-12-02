import html
import re
import unittest

from helpers import Client, make_app
from apps.logistics import create_app


class Logistics(unittest.TestCase):
    def setUp(self):
        self.app = make_app(create_app, seed=True)
        self.a = Client(self.app)
        self.a.login()

    def tearDown(self):
        self.app._tmp.cleanup()

    def q(self, sql, *p):
        return self.a.db().execute(sql, p).fetchone()

    def ship(self, **over):
        d = {"sender_name": "S", "receiver_name": "R", "receiver_phone": "+91 98000 99999", "origin_hub_id": "1", "destination_hub_id": "3", "weight_kg": "100", "status": "Created", "vehicle_id": "", "driver_id": ""}
        d.update(over)
        return self.a.post("/e/shipments/new", d, page="/e/shipments/new")

    def act(self, sid, action, **data):
        return html.unescape(self.a.post(f"/e/shipments/{sid}/do/{action}", data, page="/e/shipments/", follow_redirects=True).get_data(as_text=True))

    def status(self, sid):
        return self.q("SELECT status FROM shipments WHERE id=?", sid)[0]

    def test_new_shipment_gets_an_unguessable_tracking_number_and_first_event(self):
        self.ship()
        row = self.q("SELECT id, tracking_no FROM shipments ORDER BY id DESC LIMIT 1")
        self.assertRegex(row[1], r"^SHP-[A-HJ-NP-Z2-9]{8}$")
        self.assertEqual(self.q("SELECT status FROM events WHERE shipment_id=?", row[0])[0], "Created")
        self.ship()
        self.assertEqual(self.q("SELECT COUNT(DISTINCT tracking_no) FROM shipments")[0], self.q("SELECT COUNT(*) FROM shipments")[0])

    def test_weight_is_shown_as_a_plain_number_not_as_money(self):
        self.ship(weight_kg="250.5")
        page = self.a.get("/e/shipments/").get_data(as_text=True)
        self.assertIn("250.5", page)
        self.assertNotRegex(page, r"[₹$£€]\s?250")

    def test_validation_rules(self):
        self.assertIn("different hub", self.ship(destination_hub_id="1").get_data(as_text=True))
        self.assertIn("maintenance", self.ship(vehicle_id="3").get_data(as_text=True))                 # vehicle 3 is in maintenance
        self.assertIn("off duty", self.ship(driver_id="3").get_data(as_text=True))
        over = self.ship(vehicle_id="4", weight_kg="30")                                                # bike holds 40 kg; the seed already loads 25
        self.assertEqual(over.status_code, 400); self.assertIn("Over capacity", over.get_data(as_text=True))
        self.assertEqual(self.ship(vehicle_id="4", weight_kg="15").status_code, 302)                   # 25 + 15 = 40, exactly full
        self.assertEqual(self.ship(weight_kg="0").status_code, 400)

    def test_status_flow_is_enforced_in_order(self):
        self.ship(vehicle_id="1", driver_id="1", weight_kg="500")
        sid = self.q("SELECT id FROM shipments ORDER BY id DESC LIMIT 1")[0]
        self.assertIn("must be 'Picked up'", self.act(sid, "in_transit"))                              # cannot skip ahead
        self.assertIn("must be 'Out for delivery'", self.act(sid, "deliver"))
        self.act(sid, "pickup")
        self.assertEqual(self.status(sid), "Picked up")
        self.assertEqual(self.q("SELECT status FROM vehicles WHERE id=1")[0], "On trip"); self.assertEqual(self.q("SELECT status FROM drivers WHERE id=1")[0], "On trip")
        self.assertIn("must be 'Created'", self.act(sid, "pickup"))                                    # cannot repeat a step
        for a in ("in_transit", "out_for_delivery", "deliver"):
            self.act(sid, a)
        self.assertEqual(self.status(sid), "Delivered")
        self.assertIsNotNone(self.q("SELECT delivered_at FROM shipments WHERE id=?", sid)[0])
        self.assertEqual(self.q("SELECT status FROM vehicles WHERE id=1")[0], "Available")             # released
        self.assertEqual(self.q("SELECT status FROM drivers WHERE id=1")[0], "Available")
        statuses = [r[0] for r in self.a.db().execute("SELECT status FROM events WHERE shipment_id=? ORDER BY id", (sid,)).fetchall()]
        self.assertEqual(statuses, ["Created", "Picked up", "In transit", "Out for delivery", "Delivered"])

    def test_pickup_needs_vehicle_and_driver(self):
        self.ship()
        sid = self.q("SELECT id FROM shipments ORDER BY id DESC LIMIT 1")[0]
        self.assertIn("Assign a vehicle and a driver", self.act(sid, "pickup"))
        self.assertEqual(self.status(sid), "Created")

    def test_vehicle_is_released_only_when_all_its_shipments_are_done(self):
        for _ in range(2):
            self.ship(vehicle_id="1", driver_id="1", weight_kg="100")
        a, b = [r[0] for r in self.a.db().execute("SELECT id FROM shipments ORDER BY id DESC LIMIT 2").fetchall()]
        for s in (a, b):
            self.act(s, "pickup")
        for step in ("in_transit", "out_for_delivery", "deliver"):
            self.act(a, step)
        self.assertEqual(self.q("SELECT status FROM vehicles WHERE id=1")[0], "On trip")               # b is still moving
        for step in ("in_transit", "out_for_delivery", "deliver"):
            self.act(b, step)
        self.assertEqual(self.q("SELECT status FROM vehicles WHERE id=1")[0], "Available")

    def test_exception_retry_and_return(self):
        self.ship(vehicle_id="1", driver_id="1")
        sid = self.q("SELECT id FROM shipments ORDER BY id DESC LIMIT 1")[0]
        self.act(sid, "pickup")
        self.assertIn("Give a reason", self.act(sid, "exception", reason=" "))
        self.act(sid, "exception", reason="Road closed")
        self.assertEqual(self.status(sid), "Exception"); self.assertEqual(self.q("SELECT status FROM vehicles WHERE id=1")[0], "Available")
        self.assertIn("Road closed", self.a.text("/"))                                                 # shows on the dashboard
        self.act(sid, "retry")
        self.assertEqual(self.status(sid), "In transit")
        self.act(sid, "exception", reason="Receiver away")
        self.act(sid, "return", reason="Returned to sender")
        self.assertEqual(self.status(sid), "Returned")
        self.assertIn("Only a shipment with an exception", self.act(sid, "retry"))

    def test_dashboard_numbers_match_the_data(self):
        dash = self.a.text("/")
        late = self.q("SELECT COUNT(*) FROM shipments WHERE promised_by < date('now','localtime') AND status NOT IN ('Delivered','Returned')")[0]
        self.assertEqual(late, 2)                                                                       # one 'Created' 2 days late and one exception 1 day late
        self.assertIn(f"<small>Late shipments</small><b>{late}</b>", dash)
        self.assertIn("<small>Open exceptions</small><b>1</b>", dash)
        self.assertIn("<small>Delivered today</small><b>1</b>", dash)
        self.assertIn("<small>On-time delivery</small><b>100%</b>", dash)

    def test_public_tracking_page_shows_status_but_no_personal_data(self):
        no = self.q("SELECT tracking_no FROM shipments WHERE receiver_name='Raj Garage'")[0]
        anon = Client(self.app)
        page = anon.get(f"/track?no={no.lower()}").get_data(as_text=True)                               # works without signing in, case-insensitive
        self.assertIn("Exception", page); self.assertIn("Pune Sorting Hub", page)
        for secret in ("Raj Garage", "Kiran Auto", "+91 98000 10005", "Receiver not available"):
            self.assertNotIn(secret, page)
        self.assertIn("could not find", anon.get("/track?no=SHP-NOPE0000").get_data(as_text=True))
        self.assertEqual(anon.get("/track").status_code, 200)
        self.assertIn("noindex", anon.get("/track").headers["X-Robots-Tag"])

    def test_tracking_lookups_are_rate_limited(self):
        import apps.logistics as L
        L._track_hits.clear()
        anon = Client(self.app)
        codes = [anon.get(f"/track?no=SHP-TEST{i:04d}").status_code for i in range(32)]
        self.assertEqual(codes[:30], [200] * 30); self.assertEqual(codes[30], 429)
        L._track_hits.clear()

    def test_staff_cannot_delete_and_events_are_listed(self):
        self.assertIn("Receiver not available", self.a.text("/e/events/"))
        self.a.post("/users", {"username": "ops", "password": "ops-team-pass1", "role": "staff"}, page="/users")
        s = Client(self.app); s.login("ops", "ops-team-pass1")
        self.assertEqual(s.post("/e/shipments/1/delete", page="/e/shipments/").status_code, 403)


if __name__ == "__main__":
    unittest.main(verbosity=2)

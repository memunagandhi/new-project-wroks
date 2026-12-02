import html
import re
import unittest
from datetime import date, timedelta

from helpers import Client, make_app
from apps.property_leads import create_app
import apps.property_leads as P

TODAY = date.today()


class Leads(unittest.TestCase):
    def setUp(self):
        P._hits.clear()
        self.app = make_app(create_app, seed=True)
        self.a = Client(self.app)
        self.a.login()

    def tearDown(self):
        self.app._tmp.cleanup()
        P._hits.clear()

    def q(self, sql, *p):
        return self.a.db().execute(sql, p).fetchone()

    def act(self, rid, action, **data):
        return html.unescape(self.a.post(f"/e/leads/{rid}/do/{action}", data, page="/e/leads/", follow_redirects=True).get_data(as_text=True))

    def card(self, label):
        return re.search(rf"<small>{re.escape(label)}</small><b>([^<]*)</b>", self.a.text("/")).group(1)

    def test_dashboard_makes_the_next_action_visible(self):
        self.assertEqual(self.card("New leads"), "1"); self.assertEqual(self.card("Open leads"), "4"); self.assertEqual(self.card("Unassigned"), "1")
        self.assertEqual(self.card("Follow-ups overdue"), "2")                       # Pooja (-1) and Mira (-3)
        self.assertEqual(self.card("Follow-ups due today"), "1")                     # Anil
        dash = html.unescape(self.a.text("/"))
        order = dash.split("Next actions (overdue first)")[1]
        self.assertLess(order.index("Mira Joshi"), order.index("Pooja Shah")); self.assertLess(order.index("Pooja Shah"), order.index("Anil Gupta"))   # oldest first
        self.assertIn("Budget too low", dash); self.assertIn("Property portal", dash)

    def test_stage_flow_is_enforced_in_order(self):
        self.assertIn("Say what the next action is", self.act(1, "advance"))                                       # New -> Contacted needs a next action
        self.assertEqual(self.q("SELECT stage FROM leads WHERE id=1")[0], "New")
        self.act(1, "advance", next_action="Send listings", next_date=(TODAY + timedelta(days=3)).isoformat())
        r = self.q("SELECT stage, next_action, next_date FROM leads WHERE id=1")
        self.assertEqual((r[0], r[1], r[2]), ("Contacted", "Send listings", (TODAY + timedelta(days=3)).isoformat()))
        self.assertIn("YYYY-MM-DD", self.act(1, "advance", next_action="x", next_date="tomorrow"))
        self.act(1, "advance", next_action="Book a viewing")                                                        # date defaults to +2 days
        self.assertEqual(self.q("SELECT next_date FROM leads WHERE id=1")[0], (TODAY + timedelta(days=2)).isoformat())
        self.act(1, "advance", next_action="Negotiate"); self.act(1, "advance")
        r = self.q("SELECT stage, next_action, next_date FROM leads WHERE id=1")
        self.assertEqual((r[0], r[1], r[2]), ("Won", None, None))                                                  # winning clears the next action
        self.assertIn("cannot move forward", self.act(1, "advance"))
        stages = [x[0] for x in self.a.db().execute("SELECT text FROM notes WHERE lead_id=1 ORDER BY id").fetchall()]
        self.assertTrue(stages[0].startswith("Lead created") and any("Moved to Won" in s for s in stages))

    def test_lost_needs_a_reason_and_can_be_reopened(self):
        self.assertIn("Give a reason", self.act(2, "lost", reason=" "))
        self.act(2, "lost", reason="Chose another agent")
        r = self.q("SELECT stage, lost_reason, next_action FROM leads WHERE id=2")
        self.assertEqual((r[0], r[1], r[2]), ("Lost", "Chose another agent", None))
        self.assertIn("Chose another agent", html.unescape(self.a.text("/")))
        self.assertIn("Only an open lead", self.act(5, "lost", reason="x"))                                         # Won lead
        self.act(2, "reopen")
        self.assertEqual(self.q("SELECT stage, next_action FROM leads WHERE id=2")[0], "New")
        self.assertIn("Only a lost lead", self.act(2, "reopen"))

    def test_notes_and_validation(self):
        self.assertIn("Write a note", self.act(3, "note", text=" "))
        self.act(3, "note", text="Called, will confirm tomorrow")
        self.assertEqual(self.q("SELECT author FROM notes WHERE text LIKE 'Called%'")[0], "admin")
        self.assertIn("Called, will confirm", self.a.text("/e/notes/"))
        d = {"name": "Z", "phone": "+91 90000 99999", "kind": "Buy", "source": "Phone call", "stage": "Lost", "created": TODAY.isoformat()}
        self.assertIn("Give a reason", self.a.post("/e/leads/new", d, page="/e/leads/new").get_data(as_text=True))
        d.update(stage="New", next_date=TODAY.isoformat())
        self.assertIn("Say what the next action is", self.a.post("/e/leads/new", d, page="/e/leads/new").get_data(as_text=True))
        d.update(next_date="")
        self.assertEqual(self.a.post("/e/leads/new", d, page="/e/leads/new").status_code, 302)
        r = self.q("SELECT next_action, next_date FROM leads WHERE name='Z'")
        self.assertEqual((r[0], r[1]), ("Make first contact", TODAY.isoformat()))                                   # a new open lead always gets a next action

    def test_public_enquiry_form_maps_to_a_lead(self):
        anon = Client(self.app)
        page = anon.get("/enquire").get_data(as_text=True)
        tok = re.search(r'name="csrf_token" value="([^"]+)"', page).group(1)
        good = {"csrf_token": tok, "name": "Web Visitor", "phone": "+91 98888 77777", "email": "Visitor@Example.com", "looking_to": "Rent", "area": "Vesu", "message": "2BHK please", "website": ""}
        r = anon.c.post("/enquire", data=good)
        self.assertEqual(r.status_code, 200); self.assertIn("Thank you", r.get_data(as_text=True))
        row = self.a.db().execute("SELECT * FROM leads WHERE name='Web Visitor'").fetchone()
        self.assertEqual((row["source"], row["stage"], row["kind"], row["area"], row["email"], row["next_action"]), ("Website form", "New", "Rent", "Vesu", "visitor@example.com", "Make first contact"))
        self.assertEqual(self.q("SELECT COUNT(*) FROM notes WHERE lead_id=?", row["id"])[0], 1)
        for bad, msg in [({"name": ""}, "enter your name"), ({"phone": "abc"}, "valid phone"), ({"email": "nope"}, "valid email"), ({"looking_to": "Steal"}, "looking to do")]:
            rr = anon.c.post("/enquire", data={**good, **bad})
            self.assertEqual(rr.status_code, 400, bad); self.assertIn(msg, rr.get_data(as_text=True))
        self.assertEqual(anon.c.post("/enquire", data={k: v for k, v in good.items() if k != "csrf_token"}).status_code, 400)       # CSRF required
        self.assertEqual(self.q("SELECT COUNT(*) FROM leads WHERE name='Web Visitor'")[0], 1)

    def test_honeypot_and_rate_limit(self):
        anon = Client(self.app)
        tok = re.search(r'name="csrf_token" value="([^"]+)"', anon.get("/enquire").get_data(as_text=True)).group(1)
        bot = {"csrf_token": tok, "name": "Bot", "phone": "+91 98888 00000", "looking_to": "Buy", "website": "http://spam"}
        self.assertIn("Thank you", anon.c.post("/enquire", data=bot).get_data(as_text=True))                       # looks accepted to the bot
        self.assertEqual(self.q("SELECT COUNT(*) FROM leads WHERE name='Bot'")[0], 0)                               # but nothing is stored
        good = {"csrf_token": tok, "name": "Real", "phone": "+91 98888 11111", "looking_to": "Buy", "website": ""}
        codes = [anon.c.post("/enquire", data=good).status_code for _ in range(7)]
        self.assertEqual(codes[:5], [200] * 5); self.assertEqual(codes[5], 429)
        self.assertEqual(self.q("SELECT COUNT(*) FROM leads WHERE name='Real'")[0], 5)

    def test_staff_roles_and_csv(self):
        self.a.post("/users", {"username": "advisor", "password": "advisor-pass-12", "role": "staff"}, page="/users")
        s = Client(self.app); s.login("advisor", "advisor-pass-12")
        self.assertEqual(s.post("/e/leads/1/delete", page="/e/leads/").status_code, 403)
        self.assertEqual(s.get("/e/leads/").status_code, 200)
        body = self.a.get("/e/leads/export.csv?stage=New").get_data(as_text=True)
        self.assertIn("Anil Gupta", body); self.assertNotIn("Harsh Patel", body)


if __name__ == "__main__":
    unittest.main(verbosity=2)

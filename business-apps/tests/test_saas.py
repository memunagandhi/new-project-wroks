import html
import re
import unittest
from datetime import date, timedelta

from helpers import Client, make_app
from apps.saas_admin import add_months, create_app, period_end

TODAY = date.today()


class Math(unittest.TestCase):
    def test_period_arithmetic(self):
        self.assertEqual(period_end(date(2026, 1, 15), "Monthly"), date(2026, 2, 14))
        self.assertEqual(period_end(date(2026, 3, 1), "Yearly"), date(2027, 2, 28))
        self.assertEqual(add_months(date(2026, 1, 31), 1), date(2026, 2, 28))
        self.assertEqual(add_months(date(2024, 1, 31), 1), date(2024, 2, 29))          # leap year
        self.assertEqual(add_months(date(2026, 12, 15), 1), date(2027, 1, 15))


class Saas(unittest.TestCase):
    def setUp(self):
        self.app = make_app(create_app, seed=True)
        self.a = Client(self.app)
        self.a.login()

    def tearDown(self):
        self.app._tmp.cleanup()

    def q(self, sql, *p):
        return self.a.db().execute(sql, p).fetchone()

    def text(self, path="/"):
        return html.unescape(self.a.text(path))

    def card(self, label):
        return re.search(rf"<small>{re.escape(label)}</small><b>([^<]*)</b>", self.text("/")).group(1)

    def sub(self, **over):
        d = {"customer_id": "6", "plan_id": "2", "billing": "Monthly", "seats": "5", "started": TODAY.isoformat(), "trial_ends": ""}
        d.update(over)
        return self.a.post("/e/subscriptions/new", d, page="/e/subscriptions/new")

    def act(self, ent, rid, action):
        return self.a.post(f"/e/{ent}/{rid}/do/{action}", page=f"/e/{ent}/", follow_redirects=True).get_data(as_text=True)

    def test_mrr_math_excludes_trials_and_cancelled_and_divides_yearly(self):
        # Acme: Business monthly 40 seats x 60 = 2400 ; BrightPay: Pro yearly 12 x 250 / 12 = 250 ; Orbit: Pro monthly 8 x 25 = 200 (past due, still counted)
        # Northwind and Greenleaf are trials; Pixel is cancelled.
        self.assertEqual(self.card("MRR"), "$2,850.00")
        self.assertEqual(self.card("ARR"), "$34,200.00")
        self.assertEqual(self.card("Paying customers"), "3")
        self.assertEqual(self.card("Trials"), "2")

    def test_overdue_invoice_makes_the_subscription_past_due_and_paying_clears_it(self):
        self.assertEqual(self.q("SELECT status FROM subscriptions WHERE id = 3")[0], "Past due")
        self.assertEqual(self.q("SELECT status FROM customers WHERE id = 3")[0], "Past due")
        self.assertEqual(self.card("Past due customers"), "1"); self.assertEqual(self.card("Overdue amount"), "$200.00")
        inv = self.q("SELECT id FROM invoices WHERE status = 'Overdue'")[0]
        self.act("invoices", inv, "paid")
        self.assertEqual(self.q("SELECT status FROM invoices WHERE id=?", inv)[0], "Paid")
        self.assertEqual(self.q("SELECT status FROM subscriptions WHERE id = 3")[0], "Active")
        self.assertEqual(self.q("SELECT status FROM customers WHERE id = 3")[0], "Active")
        self.assertIn("cannot be marked as paid", html.unescape(self.act("invoices", inv, "paid")))
        self.assertEqual(self.card("Overdue amount"), "$0.00")

    def test_open_invoice_becomes_overdue_after_its_due_date(self):
        self.a.db().execute("UPDATE invoices SET due_date = ? WHERE status = 'Open'", ((TODAY - timedelta(days=1)).isoformat(),))
        self.text("/")                                                                                   # opening the dashboard refreshes statuses
        self.assertEqual(self.q("SELECT COUNT(*) FROM invoices WHERE status = 'Overdue'")[0], 2)
        self.assertEqual(self.q("SELECT status FROM subscriptions WHERE id = 1")[0], "Past due")

    def test_subscription_rules(self):
        self.assertIn("allows at most 50 seats", self.sub(seats="51").get_data(as_text=True))
        self.assertIn("already has a live subscription", self.sub(customer_id="1").get_data(as_text=True))
        self.assertIn("cannot end before", self.sub(trial_ends=(TODAY - timedelta(days=3)).isoformat()).get_data(as_text=True))
        self.assertEqual(self.sub(customer_id="5").status_code, 302)                                       # Pixel's old one is cancelled, so a new one is fine
        self.assertEqual(self.q("SELECT status FROM customers WHERE id = 5")[0], "Active")
        self.a.post("/e/plans/1/edit", {"name": "Starter", "price_monthly": "10", "price_yearly": "100", "max_seats": "5"}, page="/e/plans/1/edit")   # "active" left unticked
        self.a.post("/e/customers/new", {"company": "Solo Co", "email": "solo@solo.example", "created": TODAY.isoformat()}, page="/e/customers/new")
        cid = self.q("SELECT id FROM customers WHERE company='Solo Co'")[0]
        self.assertIn("not sold any more", self.sub(customer_id=str(cid), plan_id="1", seats="2").get_data(as_text=True))

    def test_new_trial_subscription_starts_as_trialing(self):
        self.a.post("/e/customers/new", {"company": "Fresh Co", "email": "hi@fresh.example", "created": TODAY.isoformat()}, page="/e/customers/new")
        cid = self.q("SELECT id FROM customers WHERE company='Fresh Co'")[0]
        self.sub(customer_id=str(cid), trial_ends=(TODAY + timedelta(days=14)).isoformat())
        sid = self.q("SELECT id FROM subscriptions ORDER BY id DESC LIMIT 1")[0]
        self.assertEqual(self.q("SELECT status FROM subscriptions WHERE id=?", sid)[0], "Trialing")
        self.assertEqual(self.q("SELECT status FROM customers WHERE id=?", cid)[0], "Trial")
        self.assertIn("still in its trial", html.unescape(self.act("subscriptions", sid, "invoice")))
        self.act("subscriptions", sid, "activate")
        self.assertEqual(self.q("SELECT status FROM customers WHERE id=?", cid)[0], "Active")
        self.assertIn("Only a trial", html.unescape(self.act("subscriptions", sid, "activate")))

    def test_generate_invoice_amounts_periods_and_idempotence(self):
        sid = 2                                                                                           # BrightPay: Pro yearly, 12 seats, started 200 days ago
        self.act("subscriptions", sid, "invoice")
        inv = self.a.db().execute("SELECT * FROM invoices WHERE subscription_id = ? ORDER BY id DESC LIMIT 1", (sid,)).fetchone()
        self.assertEqual(inv["amount"], 3000)                                                             # 12 seats x 250 per year
        start = TODAY - timedelta(days=200)
        self.assertEqual((inv["period_start"], inv["period_end"]), (start.isoformat(), period_end(start, "Yearly").isoformat()))
        self.assertEqual(inv["due_date"], (TODAY + timedelta(days=14)).isoformat()); self.assertRegex(inv["number"], r"^INV-\d{6}-\d{4}$")
        again = html.unescape(self.act("subscriptions", sid, "invoice"))
        self.assertIn("Already billed up to", again)
        self.assertEqual(self.q("SELECT COUNT(*) FROM invoices WHERE subscription_id = ?", sid)[0], 1)    # no duplicate

    def test_billing_run_is_admin_only_and_idempotent(self):
        before = self.q("SELECT COUNT(*) FROM invoices")[0]
        s = Client(self.app)
        self.a.post("/users", {"username": "fin", "password": "finance-team-1", "role": "staff"}, page="/users")
        s.login("fin", "finance-team-1")
        self.assertEqual(s.post("/billing/run", page="/").status_code, 403)
        r = html.unescape(self.a.post("/billing/run", page="/", follow_redirects=True).get_data(as_text=True))
        made = self.q("SELECT COUNT(*) FROM invoices")[0] - before
        self.assertGreater(made, 0); self.assertIn(f"{made} invoice(s) created", r)
        r2 = html.unescape(self.a.post("/billing/run", page="/", follow_redirects=True).get_data(as_text=True))
        self.assertIn("nothing was due", r2)
        self.assertEqual(self.q("SELECT COUNT(*) FROM invoices")[0] - before, made)
        self.assertEqual(self.q("SELECT COUNT(*) FROM invoices i JOIN subscriptions s ON s.id=i.subscription_id WHERE s.status IN ('Trialing','Cancelled') AND i.id > ?", before)[0], 0)   # no invoices for trials or cancelled

    def test_cancel_drops_mrr_counts_churn_and_marks_customer_churned(self):
        self.act("subscriptions", 2, "cancel")                                                            # BrightPay yearly (250/month)
        self.assertEqual(self.card("MRR"), "$2,600.00")
        self.assertEqual(self.q("SELECT status FROM customers WHERE id = 2")[0], "Churned")
        self.assertEqual(self.card("Cancellations (30 days)"), "2")                                       # Pixel (10 days ago) and BrightPay today
        self.assertIn("already cancelled", html.unescape(self.act("subscriptions", 2, "cancel")))
        self.assertIn("This subscription is cancelled", html.unescape(self.act("subscriptions", 2, "invoice")))

    def test_void_rules(self):
        open_id = self.q("SELECT id FROM invoices WHERE status = 'Open'")[0]
        paid_id = self.q("SELECT id FROM invoices WHERE status = 'Paid'")[0]
        self.act("invoices", open_id, "void")
        self.assertEqual(self.q("SELECT status FROM invoices WHERE id=?", open_id)[0], "Void")
        self.assertIn("Only a draft or open", html.unescape(self.act("invoices", paid_id, "void")))
        self.assertEqual(self.q("SELECT status FROM invoices WHERE id=?", paid_id)[0], "Paid")

    def test_manual_invoice_gets_a_number_and_period_check(self):
        d = {"customer_id": "1", "subscription_id": "1", "period_start": "2026-02-01", "period_end": "2026-01-01", "amount": "10", "status": "Open", "due_date": TODAY.isoformat()}
        self.assertIn("cannot end before it starts", self.a.post("/e/invoices/new", d, page="/e/invoices/new").get_data(as_text=True))
        d["period_end"] = "2026-02-28"
        self.assertEqual(self.a.post("/e/invoices/new", d, page="/e/invoices/new").status_code, 302)
        self.assertRegex(self.q("SELECT number FROM invoices ORDER BY id DESC LIMIT 1")[0], r"^INV-\d{6}-\d{4}$")

    def test_csv_export_of_invoices(self):
        body = self.a.get("/e/invoices/export.csv").get_data(as_text=True)
        self.assertIn("Customer", body); self.assertIn("Acme Logistics", body); self.assertIn("INV-", body)


if __name__ == "__main__":
    unittest.main(verbosity=2)

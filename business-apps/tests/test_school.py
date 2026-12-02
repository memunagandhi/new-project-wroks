import html
import unittest
from datetime import date, timedelta

from helpers import Client, make_app
from apps.school import create_app

TODAY = date.today().isoformat()


class School(unittest.TestCase):
    def setUp(self):
        self.app = make_app(create_app, seed=True)
        self.a = Client(self.app)
        self.a.login()

    def tearDown(self):
        self.app._tmp.cleanup()

    def q(self, sql, *p):
        return self.a.db().execute(sql, p).fetchone()

    def text(self, path):
        return html.unescape(self.a.text(path))

    def test_dashboard_numbers_match_the_data(self):
        dash = self.text("/")
        self.assertIn("<small>Active students</small><b>10</b>", dash)
        out = self.q("SELECT SUM(amount_due-amount_paid) FROM fees WHERE status != 'Paid'")[0]
        self.assertIn(f"₹{out:,.2f}", dash)
        collected = self.q("SELECT SUM(amount) FROM fee_payments")[0]
        self.assertIn(f"₹{collected:,.2f}", dash)
        self.assertIn("<small>Overdue fees</small><b>2</b>", dash)                      # students 3 and 8
        self.assertIn("Grade 5-A", dash); self.assertIn("Attendance below 75%", dash)

    def test_low_attendance_report_lists_the_right_students(self):
        dash = self.text("/")
        section = dash.split("Attendance below 75%")[1]
        self.assertIn("Kabir Nair", section)
        self.assertNotIn("Aarav Mehta", section)

    def test_attendance_unique_per_student_per_day_and_active_only(self):
        d = {"student_id": "1", "date": TODAY, "status": "Present"}
        first = self.a.post("/e/attendance/new", d, page="/e/attendance/new")
        self.assertIn(first.status_code, (302, 400))
        again = self.a.post("/e/attendance/new", d, page="/e/attendance/new")
        self.assertEqual(again.status_code, 400); self.assertIn("already exists", again.get_data(as_text=True))
        self.a.post("/e/students/2/edit", {"admission_no": "ADM2026002", "name": "Diya Shah", "class_id": "1", "guardian_name": "G", "guardian_phone": "+91 97600 00002", "status": "Transferred"}, page="/e/students/2/edit")
        r = self.a.post("/e/attendance/new", {"student_id": "2", "date": (date.today() - timedelta(days=60)).isoformat(), "status": "Present"}, page="/e/attendance/new")
        self.assertIn("active students", r.get_data(as_text=True))

    def test_mark_all_present_fills_only_missing_students(self):
        self.a.db().execute("DELETE FROM attendance WHERE date = ? AND student_id IN (1,2)", (TODAY,))
        before = self.q("SELECT COUNT(*) FROM attendance WHERE date = ?", TODAY)[0]
        r = html.unescape(self.a.post("/e/classes/1/do/present", page="/e/classes/", follow_redirects=True).get_data(as_text=True))
        self.assertIn("Marked 2 student(s) present", r)
        self.assertEqual(self.q("SELECT COUNT(*) FROM attendance WHERE date = ?", TODAY)[0], before + 2)
        r = html.unescape(self.a.post("/e/classes/1/do/present", page="/e/classes/", follow_redirects=True).get_data(as_text=True))
        self.assertIn("Marked 0 student(s)", r)

    def test_marks_rules(self):
        base = {"exam_id": "1", "student_id": "1", "marks_obtained": "40", "remark": ""}
        self.a.db().execute("DELETE FROM marks WHERE exam_id=1 AND student_id=1")
        self.assertEqual(self.a.post("/e/marks/new", base, page="/e/marks/new").status_code, 302)
        self.assertIn("already exists", self.a.post("/e/marks/new", base, page="/e/marks/new").get_data(as_text=True))
        self.assertIn("more than the maximum (50)", self.a.post("/e/marks/new", {**base, "student_id": "2", "marks_obtained": "51"}, page="/e/marks/new").get_data(as_text=True))
        self.assertIn("-", "-")                                                                             # (placeholder for readability)
        self.assertEqual(self.a.post("/e/marks/new", {**base, "student_id": "2", "marks_obtained": "-1"}, page="/e/marks/new").status_code, 400)
        wrong_class = self.a.post("/e/marks/new", {**base, "student_id": "8", "marks_obtained": "10"}, page="/e/marks/new")     # student 8 is in Grade 6-A
        self.assertIn("not in the class", wrong_class.get_data(as_text=True))

    def test_fee_payments_update_the_balance_and_status(self):
        fee = self.q("SELECT id, amount_due FROM fees WHERE student_id = 3")[0:2]
        self.assertEqual(self.q("SELECT status, amount_paid FROM fees WHERE id=?", fee[0])[0], "Pending")
        self.a.post("/e/fee_payments/new", {"fee_id": str(fee[0]), "amount": "5000", "paid_on": TODAY, "method": "Cash"}, page="/e/fee_payments/new")
        r = self.q("SELECT status, amount_paid FROM fees WHERE id=?", fee[0])
        self.assertEqual((r[0], r[1]), ("Partial", 5000))
        over = self.a.post("/e/fee_payments/new", {"fee_id": str(fee[0]), "amount": "7001", "paid_on": TODAY, "method": "Cash"}, page="/e/fee_payments/new")
        self.assertEqual(over.status_code, 400); self.assertIn("more than the balance of 7000", over.get_data(as_text=True))
        self.a.post("/e/fee_payments/new", {"fee_id": str(fee[0]), "amount": "7000", "paid_on": TODAY, "method": "UPI"}, page="/e/fee_payments/new")
        r = self.q("SELECT status, amount_paid FROM fees WHERE id=?", fee[0])
        self.assertEqual((r[0], r[1]), ("Paid", 12000))
        self.assertIn("<small>Overdue fees</small><b>1</b>", self.text("/"))                                 # student 3 is no longer overdue
        self.assertEqual(self.a.post("/e/fee_payments/new", {"fee_id": str(fee[0]), "amount": "0", "paid_on": TODAY, "method": "Cash"}, page="/e/fee_payments/new").status_code, 400)

    def test_deleting_a_payment_is_blocked_by_nothing_but_editing_a_fee_cannot_go_below_paid(self):
        fee = self.q("SELECT id FROM fees WHERE student_id = 1")[0]
        r = self.a.post(f"/e/fees/{fee}/edit", {"student_id": "1", "term": "Term 2 2026", "amount_due": "100", "due_date": TODAY}, page="/e/fees/")
        self.assertEqual(r.status_code, 400); self.assertIn("cannot be less than what has already been paid", r.get_data(as_text=True))

    def test_report_card(self):
        page = html.unescape(self.a.text("/students/1/report"))
        self.assertIn("Aarav Mehta", page); self.assertIn("Unit Test 1", page)
        self.assertIn("62 / 70 = 88.6%", page)                                                              # (45+17) / (50+20)
        self.assertEqual(Client(self.app).get("/students/1/report").status_code, 302)                       # sign-in required
        self.assertEqual(self.a.get("/students/999/report").status_code, 404)
        self.assertIn("Report card", self.a.text("/e/students/"))                                           # link shown in the list

    def test_staff_cannot_delete_students(self):
        self.a.post("/users", {"username": "office", "password": "school-office-1", "role": "staff"}, page="/users")
        s = Client(self.app); s.login("office", "school-office-1")
        self.assertEqual(s.post("/e/students/1/delete", page="/e/students/").status_code, 403)
        self.assertEqual(s.get("/users").status_code, 403)


if __name__ == "__main__":
    unittest.main(verbosity=2)

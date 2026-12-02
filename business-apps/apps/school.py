"""School manager: students, classes, teachers, daily attendance, exam marks, fees and report cards.

Student records are personal data about children. Use real data only with the school's data protection process in place,
sign-in for every person, and the admin role kept to a few people. The demo data is fictional.
"""
from datetime import date, datetime, timedelta

from flask import abort, render_template_string

from bizkit import ActionError, create_app as make_app

ATTENDED = ("Present", "Late")


def validate_attendance(db, data, row_id):
    s = db.execute("SELECT status FROM students WHERE id = ?", (data["student_id"],)).fetchone()
    if s and s["status"] != "Active":
        return {"student_id": "Attendance can only be recorded for active students."}


def validate_mark(db, data, row_id):
    ex = db.execute("SELECT * FROM exams WHERE id = ?", (data["exam_id"],)).fetchone()
    st = db.execute("SELECT class_id FROM students WHERE id = ?", (data["student_id"],)).fetchone()
    errors = {}
    if ex and st and st["class_id"] != ex["class_id"]:
        errors["student_id"] = "This student is not in the class that sat this exam."
    if ex and data["marks_obtained"] > ex["max_marks"]:
        errors["marks_obtained"] = f"Marks cannot be more than the maximum ({ex['max_marks']})."
    return errors


def validate_exam(db, data, row_id):
    t = db.execute("SELECT 1 FROM subjects WHERE id = ?", (data["subject_id"],)).fetchone()
    return {} if t else {"subject_id": "Choose a subject."}


def _recompute_fee(db, fee_id):
    f = db.execute("SELECT amount_due FROM fees WHERE id = ?", (fee_id,)).fetchone()
    paid = db.execute("SELECT COALESCE(SUM(amount),0) FROM fee_payments WHERE fee_id = ?", (fee_id,)).fetchone()[0]
    status = "Paid" if paid >= f["amount_due"] else "Partial" if paid > 0 else "Pending"
    db.execute("UPDATE fees SET amount_paid = ?, status = ? WHERE id = ?", (round(paid, 2), status, fee_id))


def after_fee(db, fee_id, data, is_new):
    name = db.execute("SELECT name FROM students WHERE id = ?", (data["student_id"],)).fetchone()[0]
    db.execute("UPDATE fees SET label = ? WHERE id = ?", (f"{name} - {data['term']}", fee_id))
    _recompute_fee(db, fee_id)


def validate_fee(db, data, row_id):
    if row_id:
        paid = db.execute("SELECT amount_paid FROM fees WHERE id = ?", (row_id,)).fetchone()[0]
        if data["amount_due"] < paid:
            return {"amount_due": f"The amount due cannot be less than what has already been paid ({paid:g})."}


def validate_payment(db, data, row_id):
    f = db.execute("SELECT amount_due, amount_paid FROM fees WHERE id = ?", (data["fee_id"],)).fetchone()
    others = db.execute("SELECT COALESCE(SUM(amount),0) FROM fee_payments WHERE fee_id = ? AND id != ?", (data["fee_id"], row_id or 0)).fetchone()[0]
    balance = round(f["amount_due"] - others, 2)
    if data["amount"] > balance:
        return {"amount": f"That is more than the balance of {balance:g}."}


def after_payment(db, row_id, data, is_new):
    _recompute_fee(db, data["fee_id"])


def mark_all_present(db, row, user, form):
    today = date.today().isoformat()
    students = db.execute("SELECT id FROM students WHERE class_id = ? AND status = 'Active'", (row["id"],)).fetchall()
    added = 0
    for s in students:
        if not db.execute("SELECT 1 FROM attendance WHERE student_id = ? AND date = ?", (s["id"], today)).fetchone():
            db.execute("INSERT INTO attendance (student_id, date, status) VALUES (?,?,'Present')", (s["id"], today))
            added += 1
    if not students:
        raise ActionError("There are no active students in this class.")
    return f"Marked {added} student(s) present for today. Change any absences afterwards. {len(students) - added} already had a record."


REPORT = """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">
<title>Report card</title><style>body{font:15px/1.5 system-ui,Arial,sans-serif;max-width:760px;margin:24px auto;padding:0 16px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:6px 8px;text-align:left}</style></head><body>
<h1>Report card</h1><p><b>{{ s['name'] }}</b> · Admission no. {{ s['admission_no'] }} · Class {{ s['class_name'] }}</p>
<table><thead><tr><th>Exam</th><th>Subject</th><th>Date</th><th>Marks</th><th>Out of</th><th>%</th></tr></thead><tbody>
{% for m in rows %}<tr><td>{{ m['exam'] }}</td><td>{{ m['subject'] }}</td><td>{{ m['date'] }}</td><td>{{ '%g' % m['marks'] }}</td><td>{{ m['max'] }}</td><td>{{ '%.1f' % m['pct'] }}</td></tr>{% else %}<tr><td colspan="6">No marks recorded yet.</td></tr>{% endfor %}
</tbody></table>
{% if rows %}<p><b>Overall:</b> {{ '%g' % total }} / {{ out_of }} = {{ '%.1f' % overall }}%</p>{% endif %}
<p><button onclick="window.print()">Print</button> <a href="javascript:history.back()">Back</a></p></body></html>"""


def register(app, h):
    @app.get("/students/<int:row_id>/report", endpoint="report_card")
    @h["login_required"]()
    def report_card(row_id):
        db = h["db"]()
        s = db.execute("SELECT s.*, c.name AS class_name FROM students s JOIN classes c ON c.id = s.class_id WHERE s.id = ?", (row_id,)).fetchone()
        if not s:
            abort(404)
        rows = db.execute("""SELECT e.name AS exam, sb.name AS subject, e.date AS date, m.marks_obtained AS marks, e.max_marks AS max, 100.0 * m.marks_obtained / e.max_marks AS pct
                             FROM marks m JOIN exams e ON e.id = m.exam_id JOIN subjects sb ON sb.id = e.subject_id WHERE m.student_id = ? ORDER BY e.date, sb.name""", (row_id,)).fetchall()
        total, out_of = sum(r["marks"] for r in rows), sum(r["max"] for r in rows)
        return render_template_string(REPORT, s=s, rows=rows, total=round(total, 2), out_of=out_of, overall=(100.0 * total / out_of if out_of else 0))


SPEC = {
    "name": "School Manager", "slug": "school", "theme": "campus", "icon": "🎓", "currency": "₹", "register": register,
    "menu": ["students", "classes", "attendance", "exams", "marks", "fees", "fee_payments", "teachers", "subjects"],
    "entities": {
        "teachers": {"label": "Teachers", "singular": "Teacher", "table": "teachers", "title": "name", "list": ["name", "subject", "phone", "email"], "search": ["name", "subject"], "order": '"teachers".name',
                     "fields": [{"name": "name", "type": "text", "required": True, "max": 80}, {"name": "subject", "type": "text", "max": 60}, {"name": "phone", "type": "phone"}, {"name": "email", "type": "email"}, {"name": "joined", "type": "date"}]},
        "subjects": {"label": "Subjects", "singular": "Subject", "table": "subjects", "title": "name", "list": ["name"], "search": ["name"], "order": '"subjects".name',
                     "fields": [{"name": "name", "type": "text", "required": True, "unique": True, "max": 60}]},
        "classes": {"label": "Classes", "singular": "Class", "table": "classes", "title": "name", "list": ["name", "grade", "class_teacher_id", "room"], "search": ["name"], "order": '"classes".grade, "classes".name',
                    "fields": [{"name": "name", "type": "text", "required": True, "unique": True, "max": 30}, {"name": "grade", "type": "int", "required": True, "min": 1, "max": 12},
                               {"name": "class_teacher_id", "label": "Class teacher", "type": "fk", "to": "teachers"}, {"name": "room", "type": "text", "max": 20}],
                    "actions": [{"name": "present", "label": "Mark all present today", "fn": mark_all_present}]},
        "students": {"label": "Students", "singular": "Student", "table": "students", "title": "name", "list": ["admission_no", "name", "class_id", "guardian_name", "guardian_phone", "status"],
                     "search": ["admission_no", "name", "guardian_name"], "filters": ["class_id", "status"], "order": '"students".name', "links": [{"label": "Report card", "endpoint": "report_card"}],
                     "fields": [{"name": "admission_no", "label": "Admission number", "type": "text", "required": True, "unique": True, "max": 20}, {"name": "name", "type": "text", "required": True, "max": 80},
                                {"name": "class_id", "label": "Class", "type": "fk", "to": "classes", "required": True}, {"name": "dob", "label": "Date of birth", "type": "date"},
                                {"name": "guardian_name", "label": "Guardian", "type": "text", "required": True, "max": 80}, {"name": "guardian_phone", "label": "Guardian phone", "type": "phone", "required": True},
                                {"name": "address", "type": "textarea", "max": 300}, {"name": "status", "type": "choice", "choices": ["Active", "Transferred", "Graduated"], "default": "Active", "required": True}]},
        "attendance": {"label": "Attendance", "singular": "Attendance record", "table": "attendance", "title": "date", "list": ["date", "student_id", "status", "note"], "search": ["note"], "filters": ["status"], "order": '"attendance".date DESC, "attendance".id DESC',
                       "validate": validate_attendance,
                       "fields": [{"name": "student_id", "label": "Student", "type": "fk", "to": "students", "required": True}, {"name": "date", "type": "date", "default": "today", "required": True},
                                  {"name": "status", "type": "choice", "choices": ["Present", "Absent", "Late", "Leave"], "default": "Present", "required": True}, {"name": "note", "type": "text", "max": 120}]},
        "exams": {"label": "Exams", "singular": "Exam", "table": "exams", "title": "name", "list": ["name", "date", "class_id", "subject_id", "max_marks"], "search": ["name"], "filters": ["class_id"], "order": '"exams".date DESC', "validate": validate_exam,
                  "fields": [{"name": "name", "type": "text", "required": True, "max": 80}, {"name": "date", "type": "date", "required": True}, {"name": "class_id", "label": "Class", "type": "fk", "to": "classes", "required": True},
                             {"name": "subject_id", "label": "Subject", "type": "fk", "to": "subjects", "required": True}, {"name": "max_marks", "label": "Maximum marks", "type": "int", "required": True, "min": 1, "max": 1000}]},
        "marks": {"label": "Marks", "singular": "Mark", "table": "marks", "title": "id", "list": ["exam_id", "student_id", "marks_obtained", "remark"], "search": ["remark"], "filters": ["exam_id"], "order": '"marks".id DESC', "validate": validate_mark,
                  "fields": [{"name": "exam_id", "label": "Exam", "type": "fk", "to": "exams", "required": True}, {"name": "student_id", "label": "Student", "type": "fk", "to": "students", "required": True},
                             {"name": "marks_obtained", "label": "Marks obtained", "type": "float", "required": True, "min": 0}, {"name": "remark", "type": "text", "max": 120}]},
        "fees": {"label": "Fees", "singular": "Fee", "table": "fees", "title": "label", "list": ["student_id", "term", "amount_due", "amount_paid", "status", "due_date"], "search": ["term", "label"], "filters": ["status"], "order": '"fees".due_date',
                 "validate": validate_fee, "after_save": after_fee,
                 "fields": [{"name": "student_id", "label": "Student", "type": "fk", "to": "students", "required": True}, {"name": "term", "type": "text", "required": True, "max": 40},
                            {"name": "amount_due", "label": "Amount due", "type": "money", "required": True, "min": 0.01}, {"name": "due_date", "label": "Due date", "type": "date", "required": True},
                            {"name": "amount_paid", "type": "money", "default": 0, "hidden": True}, {"name": "status", "type": "choice", "choices": ["Pending", "Partial", "Paid"], "default": "Pending", "hidden": True},
                            {"name": "label", "type": "text", "hidden": True}]},
        "fee_payments": {"label": "Fee payments", "singular": "Payment", "table": "fee_payments", "title": "paid_on", "list": ["paid_on", "fee_id", "amount", "method"], "search": [], "filters": ["method"], "order": '"fee_payments".paid_on DESC, "fee_payments".id DESC',
                         "validate": validate_payment, "after_save": after_payment,
                         "fields": [{"name": "fee_id", "label": "Fee", "type": "fk", "to": "fees", "show": "label", "required": True}, {"name": "amount", "type": "money", "required": True, "min": 0.01},
                                    {"name": "paid_on", "label": "Paid on", "type": "date", "default": "today", "required": True}, {"name": "method", "type": "choice", "choices": ["Cash", "UPI", "Cheque", "Bank transfer"], "default": "Cash", "required": True}]},
    },
    "extra_sql": ["CREATE UNIQUE INDEX IF NOT EXISTS ux_attendance ON attendance(student_id, date)", "CREATE UNIQUE INDEX IF NOT EXISTS ux_marks ON marks(exam_id, student_id)"],
    "dashboard": {
        "cards": [
            {"label": "Active students", "sql": "SELECT COUNT(*) FROM students WHERE status = 'Active'"},
            {"label": "Attendance today", "sql": "SELECT COALESCE(100.0 * SUM(status IN ('Present','Late')) / NULLIF(SUM(status != 'Leave'),0), 0) FROM attendance WHERE date = date('now','localtime')", "format": "percent", "hint": "Present or late, out of present, late and absent"},
            {"label": "Absent today", "sql": "SELECT COUNT(*) FROM attendance WHERE date = date('now','localtime') AND status = 'Absent'"},
            {"label": "Fees collected this month", "sql": "SELECT COALESCE(SUM(amount),0) FROM fee_payments WHERE strftime('%Y-%m', paid_on) = strftime('%Y-%m','now','localtime')", "format": "money"},
            {"label": "Fees outstanding", "sql": "SELECT COALESCE(SUM(amount_due - amount_paid),0) FROM fees WHERE status != 'Paid'", "format": "money"},
            {"label": "Overdue fees", "sql": "SELECT COUNT(*) FROM fees WHERE status != 'Paid' AND due_date < date('now','localtime')"},
            {"label": "Exams in the next 14 days", "sql": "SELECT COUNT(*) FROM exams WHERE date BETWEEN date('now','localtime') AND date('now','localtime','+14 days')"},
        ],
        "tables": [
            {"title": "Class strength", "columns": ["Class", "Active students"], "sql": "SELECT c.name, COUNT(s.id) FROM classes c LEFT JOIN students s ON s.class_id=c.id AND s.status='Active' GROUP BY c.id ORDER BY c.grade, c.name"},
            {"title": "Overdue fees", "columns": ["Student", "Term", "Balance", "Due date"], "money": ["Balance"], "sql": "SELECT s.name, f.term, f.amount_due - f.amount_paid AS Balance, f.due_date FROM fees f JOIN students s ON s.id=f.student_id WHERE f.status != 'Paid' AND f.due_date < date('now','localtime') ORDER BY f.due_date"},
            {"title": "Attendance below 75% (last 30 days, at least 5 school days)", "columns": ["Student", "Class", "Attendance", "Days counted"],
             "sql": """SELECT s.name, c.name, ROUND(100.0*SUM(a.status IN ('Present','Late'))/COUNT(*),0) || '%', COUNT(*) FROM attendance a JOIN students s ON s.id=a.student_id JOIN classes c ON c.id=s.class_id
                       WHERE a.date >= date('now','localtime','-30 days') AND a.status != 'Leave' AND s.status='Active' GROUP BY s.id HAVING COUNT(*) >= 5 AND 100.0*SUM(a.status IN ('Present','Late'))/COUNT(*) < 75 ORDER BY 3"""},
        ],
    },
}


def seed(db):
    today = date.today()
    db.executemany("INSERT INTO teachers (name, subject, phone) VALUES (?,?,?)", [("Mrs. Anjali Verma", "Mathematics", "+91 98700 00001"), ("Mr. Sandeep Kulkarni", "Science", "+91 98700 00002")])
    db.executemany("INSERT INTO subjects (name) VALUES (?)", [("Mathematics",), ("Science",), ("English",)])
    db.executemany("INSERT INTO classes (name, grade, class_teacher_id, room) VALUES (?,?,?,?)", [("Grade 5-A", 5, 1, "101"), ("Grade 6-A", 6, 2, "102")])
    names = ["Aarav Mehta", "Diya Shah", "Kabir Nair", "Isha Patel", "Rohan Iyer", "Meera Joshi", "Vihaan Rao", "Anaya Khan", "Arjun Desai", "Tara Singh"]
    for i, n in enumerate(names, 1):
        db.execute("INSERT INTO students (admission_no, name, class_id, guardian_name, guardian_phone, status) VALUES (?,?,?,?,?,'Active')", (f"ADM{2026000 + i}", n, 1 if i <= 6 else 2, f"Guardian of {n.split()[0]}", f"+91 97600 {i:05d}"))
    school_days = [today - timedelta(days=d) for d in range(0, 14) if (today - timedelta(days=d)).weekday() < 5]
    for sid in range(1, 11):
        for k, d in enumerate(school_days):
            absent = (sid == 3 and k % 2 == 0) or (sid == 8 and k % 3 == 0 and k > 0)       # Kabir and Anaya miss many days
            db.execute("INSERT INTO attendance (student_id, date, status) VALUES (?,?,?)", (sid, d.isoformat(), "Absent" if absent else "Present"))
    db.execute("INSERT INTO exams (name, date, class_id, subject_id, max_marks) VALUES ('Unit Test 1', ?, 1, 1, 50)", ((today - timedelta(days=10)).isoformat(),))
    db.execute("INSERT INTO exams (name, date, class_id, subject_id, max_marks) VALUES ('Science Quiz', ?, 1, 2, 20)", ((today - timedelta(days=5)).isoformat(),))
    db.execute("INSERT INTO exams (name, date, class_id, subject_id, max_marks) VALUES ('Mid-term Maths', ?, 2, 1, 100)", ((today + timedelta(days=7)).isoformat(),))
    for sid, m1, m2 in [(1, 45, 17), (2, 38, 15), (3, 29, 12), (4, 41, 18), (5, 35, 14), (6, 48, 19)]:
        db.execute("INSERT INTO marks (exam_id, student_id, marks_obtained) VALUES (1,?,?)", (sid, m1)); db.execute("INSERT INTO marks (exam_id, student_id, marks_obtained) VALUES (2,?,?)", (sid, m2))
    for sid in range(1, 11):
        due = (today - timedelta(days=20)) if sid in (3, 8) else (today + timedelta(days=20))
        cur = db.execute("INSERT INTO fees (student_id, term, amount_due, due_date) VALUES (?,?,?,?)", (sid, "Term 2 2026", 12000, due.isoformat()))
        after_fee(db, cur.lastrowid, {"student_id": sid, "term": "Term 2 2026"}, True)
        if sid not in (3, 8):
            db.execute("INSERT INTO fee_payments (fee_id, amount, paid_on, method) VALUES (?,?,?,'UPI')", (cur.lastrowid, 12000 if sid % 2 else 6000, today.isoformat()))
            _recompute_fee(db, cur.lastrowid)


SPEC["seed"] = seed


def create_app(config=None):
    return make_app(SPEC, config)

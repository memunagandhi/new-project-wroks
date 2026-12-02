"""Fitness studio CRM (staff portal): members, plans, enquiries and attendance for a studio such as the fictional Pulse Collective.

Pairs with the public website in `static-sites` (the `fitness` site). The website's join form is a front-end demo, so enquiries are
entered here by staff until a form backend is connected.
"""
from datetime import date, datetime, timedelta

from bizkit import ActionError, create_app as make_app


def _today():
    return date.today()


def validate_member(db, data, row_id):
    if data.get("renews_on") and data["renews_on"] < data["joined"]:
        return {"renews_on": "The renewal date cannot be before the joining date."}


def after_payment(db, row_id, data, is_new):
    """A payment extends the membership by the plan's period, counting from today or the current renewal date, whichever is later."""
    if not is_new:
        return
    m = db.execute("SELECT m.renews_on, p.period_days FROM members m JOIN plans p ON p.id = m.plan_id WHERE m.id = ?", (data["member_id"],)).fetchone()
    start = max(_today(), date.fromisoformat(m["renews_on"])) if m["renews_on"] else _today()
    db.execute("UPDATE members SET renews_on = ?, status = 'Active' WHERE id = ?", ((start + timedelta(days=m["period_days"])).isoformat(), data["member_id"]))


def validate_payment(db, data, row_id):
    m = db.execute("SELECT plan_id FROM members WHERE id = ?", (data["member_id"],)).fetchone()
    if m and m["plan_id"] is None:
        return {"member_id": "Give this member a plan first."}


def _attend(db, row, user, form):
    today = _today().isoformat()
    if row["status"] != "Active" or not row["renews_on"] or row["renews_on"] < today:
        raise ActionError("This membership is not active. Take a payment first.")
    if db.execute("SELECT 1 FROM attendance WHERE member_id = ? AND date(attended_at) = ?", (row["id"], today)).fetchone():
        raise ActionError("Already checked in today.")
    cls = form.get("class_name", "").strip()[:60] or None
    db.execute("INSERT INTO attendance (member_id, attended_at, class_name) VALUES (?,?,?)", (row["id"], datetime.now().strftime("%Y-%m-%d %H:%M"), cls))
    return f"{row['name']} checked in."


def _convert(db, row, user, form):
    """Turn an enquiry into a member (needs a plan chosen on the enquiry)."""
    if row["status"] in ("Joined", "Not joining"):
        raise ActionError(f"This enquiry is already marked '{row['status']}'.")
    if not row["plan_id"]:
        raise ActionError("Choose the plan the person wants on the enquiry first (edit it).")
    if db.execute("SELECT 1 FROM members WHERE phone = ?", (row["phone"],)).fetchone():
        raise ActionError("A member with this phone number already exists.")
    cur = db.execute("INSERT INTO members (name, phone, email, plan_id, joined, status) VALUES (?,?,?,?,?, 'Active')", (row["name"], row["phone"], row["email"], row["plan_id"], _today().isoformat()))
    db.execute("UPDATE enquiries SET status = 'Joined', member_id = ? WHERE id = ?", (cur.lastrowid, row["id"]))
    return f"{row['name']} is now a member. Take their first payment to start the membership."


def _status(new, allowed, msg):
    def fn(db, row, user, form):
        if row["status"] not in allowed:
            raise ActionError(f"An enquiry that is '{row['status']}' cannot be changed this way.")
        db.execute("UPDATE enquiries SET status = ? WHERE id = ?", (new, row["id"]))
        return msg
    return fn


def refresh(db):
    db.execute("UPDATE members SET status = 'Lapsed' WHERE status = 'Active' AND renews_on < date('now','localtime')")


SPEC = {
    "name": "Studio CRM", "slug": "studio", "theme": "coral", "icon": "🧘", "currency": "₹", "refresh": refresh,
    "menu": ["enquiries", "members", "payments", "attendance", "plans"],
    "entities": {
        "plans": {"label": "Membership plans", "singular": "Plan", "table": "plans", "title": "name", "list": ["name", "price", "period_days", "active"], "search": ["name"], "order": '"plans".price',
                  "fields": [{"name": "name", "type": "text", "required": True, "unique": True, "max": 40}, {"name": "price", "type": "money", "required": True, "min": 0}, {"name": "period_days", "label": "Period (days)", "type": "int", "required": True, "min": 1, "max": 400, "default": 30}, {"name": "active", "type": "bool", "default": 1}]},
        "enquiries": {"label": "Enquiries", "singular": "Enquiry", "table": "enquiries", "title": "name", "order": '"enquiries".id DESC', "list": ["name", "phone", "interest", "plan_id", "status", "created"], "search": ["name", "phone", "message"], "filters": ["status", "interest"],
                      "fields": [{"name": "name", "type": "text", "required": True, "max": 80}, {"name": "phone", "type": "phone", "required": True}, {"name": "email", "type": "email"},
                                 {"name": "interest", "type": "choice", "choices": ["Hyper-Strength", "Bio-Metric HIIT", "Elite Recovery", "Not sure"], "default": "Not sure", "required": True},
                                 {"name": "plan_id", "label": "Plan wanted", "type": "fk", "to": "plans"}, {"name": "message", "type": "textarea", "max": 500},
                                 {"name": "status", "type": "choice", "choices": ["New", "Contacted", "Joined", "Not joining"], "default": "New", "required": True, "readonly": True},
                                 {"name": "source", "type": "choice", "choices": ["Website", "Phone", "Walk-in", "Referral"], "default": "Website"}, {"name": "created", "type": "date", "default": "today", "required": True},
                                 {"name": "member_id", "type": "int", "hidden": True}],
                      "actions": [{"name": "contacted", "label": "Contacted", "fn": _status("Contacted", ("New",), "Marked as contacted."), "when": lambda r: r["status"] == "New"},
                                  {"name": "convert", "label": "Make member", "fn": _convert, "when": lambda r: r["status"] in ("New", "Contacted")},
                                  {"name": "decline", "label": "Not joining", "fn": _status("Not joining", ("New", "Contacted"), "Marked as not joining."), "when": lambda r: r["status"] in ("New", "Contacted")}]},
        "members": {"label": "Members", "singular": "Member", "table": "members", "title": "name", "order": '"members".name', "validate": validate_member, "list": ["name", "phone", "plan_id", "renews_on", "status"], "search": ["name", "phone"], "filters": ["status", "plan_id"],
                    "fields": [{"name": "name", "type": "text", "required": True, "max": 80}, {"name": "phone", "type": "phone", "required": True, "unique": True}, {"name": "email", "type": "email"}, {"name": "plan_id", "label": "Plan", "type": "fk", "to": "plans"},
                               {"name": "joined", "type": "date", "default": "today", "required": True}, {"name": "renews_on", "label": "Renews on", "type": "date"},
                               {"name": "status", "type": "choice", "choices": ["Active", "Frozen", "Lapsed"], "default": "Active", "required": True}, {"name": "health_note", "label": "Health note (optional)", "type": "textarea", "max": 300}],
                    "actions": [{"name": "attend", "label": "Check in", "fn": _attend, "params": [{"name": "class_name", "label": "Class"}], "when": lambda r: r["status"] == "Active"}]},
        "payments": {"label": "Payments", "singular": "Payment", "table": "payments", "title": "paid_on", "order": '"payments".paid_on DESC, "payments".id DESC', "list": ["paid_on", "member_id", "amount", "method"], "search": [], "filters": ["method"], "validate": validate_payment, "after_save": after_payment,
                     "fields": [{"name": "member_id", "label": "Member", "type": "fk", "to": "members", "required": True}, {"name": "amount", "type": "money", "required": True, "min": 0.01}, {"name": "paid_on", "label": "Paid on", "type": "date", "default": "today", "required": True},
                                {"name": "method", "type": "choice", "choices": ["Cash", "UPI", "Card", "Bank transfer"], "default": "UPI", "required": True}]},
        "attendance": {"label": "Attendance", "singular": "Check-in", "table": "attendance", "title": "attended_at", "order": '"attendance".attended_at DESC', "list": ["attended_at", "member_id", "class_name"], "search": ["class_name"],
                       "fields": [{"name": "member_id", "label": "Member", "type": "fk", "to": "members", "required": True}, {"name": "attended_at", "label": "Time", "type": "datetime", "default": "now", "required": True}, {"name": "class_name", "label": "Class", "type": "text", "max": 60}]},
    },
    "dashboard": {
        "cards": [
            {"label": "Active members", "sql": "SELECT COUNT(*) FROM members WHERE status = 'Active'"},
            {"label": "New enquiries", "sql": "SELECT COUNT(*) FROM enquiries WHERE status = 'New'"},
            {"label": "Renewing in 7 days", "sql": "SELECT COUNT(*) FROM members WHERE status = 'Active' AND renews_on BETWEEN date('now','localtime') AND date('now','localtime','+7 days')"},
            {"label": "Lapsed members", "sql": "SELECT COUNT(*) FROM members WHERE status = 'Lapsed'"},
            {"label": "Check-ins today", "sql": "SELECT COUNT(*) FROM attendance WHERE date(attended_at) = date('now','localtime')"},
            {"label": "Revenue this month", "format": "money", "sql": "SELECT COALESCE(SUM(amount),0) FROM payments WHERE strftime('%Y-%m', paid_on) = strftime('%Y-%m','now','localtime')"},
            {"label": "Enquiry to member (this month)", "format": "percent", "sql": "SELECT COALESCE(100.0 * SUM(status = 'Joined') / NULLIF(COUNT(*),0), 0) FROM enquiries WHERE strftime('%Y-%m', created) = strftime('%Y-%m','now','localtime')"},
        ],
        "tables": [
            {"title": "Enquiries to follow up", "columns": ["Name", "Phone", "Interested in", "Status", "Received"], "sql": "SELECT name, phone, interest, status, created FROM enquiries WHERE status IN ('New','Contacted') ORDER BY created"},
            {"title": "Renewing soon", "columns": ["Member", "Phone", "Plan", "Renews on"], "sql": "SELECT m.name, m.phone, p.name, m.renews_on FROM members m LEFT JOIN plans p ON p.id=m.plan_id WHERE m.status='Active' AND m.renews_on BETWEEN date('now','localtime') AND date('now','localtime','+14 days') ORDER BY m.renews_on"},
            {"title": "Classes attended this week", "columns": ["Class", "Check-ins"], "sql": "SELECT COALESCE(class_name,'(not recorded)'), COUNT(*) FROM attendance WHERE attended_at >= date('now','localtime','-6 days') GROUP BY 1 ORDER BY 2 DESC"},
        ],
    },
}


def seed(db):
    today = date.today()
    db.executemany("INSERT INTO plans (name, price, period_days, active) VALUES (?,?,?,1)", [("Flex", 2500, 30), ("Core", 4200, 30), ("Elite", 6500, 30)])
    for i, (n, plan, left) in enumerate([("Kavya Patel", 2, 20), ("Dhruv Shah", 3, 4), ("Ira Mehta", 1, -6), ("Nikhil Rao", 2, 10)], 1):
        db.execute("INSERT INTO members (name, phone, plan_id, joined, renews_on, status) VALUES (?,?,?,?,?,?)", (n, f"+91 96000 {i:05d}", plan, (today - timedelta(days=60)).isoformat(), (today + timedelta(days=left)).isoformat(), "Lapsed" if left < 0 else "Active"))
        db.execute("INSERT INTO payments (member_id, amount, paid_on, method) VALUES (?,?,?,'UPI')", (i, [2500, 4200, 6500][plan - 1], today.isoformat()))
    db.execute("INSERT INTO attendance (member_id, attended_at, class_name) VALUES (1, ?, 'Hyper-Strength')", (datetime.now().strftime("%Y-%m-%d %H:%M"),))
    db.executemany("INSERT INTO enquiries (name, phone, email, interest, plan_id, message, status, source, created) VALUES (?,?,?,?,?,?,?,?,?)",
                   [("Tanvi Joshi", "+91 95000 00001", "tanvi@example.com", "Bio-Metric HIIT", 2, "Do you have beginner classes?", "New", "Website", today.isoformat()), ("Aman Verma", "+91 95000 00002", None, "Hyper-Strength", 3, "", "Contacted", "Phone", (today - timedelta(days=2)).isoformat()),
                    ("Sneha Kulkarni", "+91 95000 00003", None, "Not sure", None, "Wants to visit first.", "New", "Walk-in", today.isoformat())])


SPEC["seed"] = seed


def create_app(config=None):
    return make_app(SPEC, config)

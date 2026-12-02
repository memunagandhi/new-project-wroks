"""Gym manager: members, plans, payments that renew memberships, check-ins that respect expiry, trainers."""
from datetime import date, datetime, timedelta

from bizkit import ActionError, create_app as make_app


def _today():
    return date.today()


def validate_member(db, data, row_id):
    errors = {}
    if data.get("expires") and data.get("joined") and data["expires"] < data["joined"]:
        errors["expires"] = "The expiry date cannot be before the joining date."
    return errors


def after_payment(db, row_id, data, is_new):
    """A payment renews the membership by the plan's duration, counting from today or the current expiry, whichever is later."""
    if not is_new:
        return
    m = db.execute("SELECT m.id, m.expires, p.duration_days FROM members m JOIN plans p ON p.id = m.plan_id WHERE m.id = ?", (data["member_id"],)).fetchone()
    if not m:
        return
    start = max(_today(), date.fromisoformat(m["expires"])) if m["expires"] else _today()
    db.execute("UPDATE members SET expires = ?, status = 'Active' WHERE id = ?", ((start + timedelta(days=m["duration_days"])).isoformat(), m["id"]))


def validate_payment(db, data, row_id):
    m = db.execute("SELECT plan_id FROM members WHERE id = ?", (data["member_id"],)).fetchone()
    if m and m["plan_id"] is None:
        return {"member_id": "Give this member a plan first, so the payment knows how long it renews for."}


def _checkin_rules(db, member_id, day):
    m = db.execute("SELECT * FROM members WHERE id = ?", (member_id,)).fetchone()
    if m["status"] == "Frozen":
        raise ActionError("This membership is frozen.")
    if not m["expires"] or m["expires"] < day:
        raise ActionError("Membership expired. Take a payment first.")
    if db.execute("SELECT 1 FROM checkins WHERE member_id = ? AND date(checked_in_at) = ?", (member_id, day)).fetchone():
        raise ActionError("Already checked in today.")


def validate_checkin(db, data, row_id):
    try:
        _checkin_rules(db, data["member_id"], data["checked_in_at"][:10])
    except ActionError as e:
        return {"member_id": str(e)}


def do_checkin(db, row, user, form):
    now = datetime.now()
    _checkin_rules(db, row["id"], now.date().isoformat())
    db.execute("INSERT INTO checkins (member_id, checked_in_at) VALUES (?,?)", (row["id"], now.strftime("%Y-%m-%d %H:%M")))
    return f"{row['name']} checked in."


def _freeze(db, row, user, form):
    if row["status"] != "Active":
        raise ActionError("Only an active membership can be frozen.")
    db.execute("UPDATE members SET status = 'Frozen' WHERE id = ?", (row["id"],))
    return "Membership frozen."


def _unfreeze(db, row, user, form):
    if row["status"] != "Frozen":
        raise ActionError("This membership is not frozen.")
    expired = row["expires"] and row["expires"] < _today().isoformat()
    db.execute("UPDATE members SET status = ? WHERE id = ?", ("Expired" if expired else "Active", row["id"]))
    return "Membership resumed."


def refresh(db):
    db.execute("UPDATE members SET status = 'Expired' WHERE status = 'Active' AND expires < date('now','localtime')")


SPEC = {
    "name": "Gym Manager", "slug": "gym", "theme": "ember", "icon": "🏋️", "currency": "₹", "refresh": refresh,
    "menu": ["members", "payments", "checkins", "plans", "trainers"],
    "entities": {
        "plans": {"label": "Plans", "singular": "Plan", "table": "plans", "title": "name", "list": ["name", "price", "duration_days", "active"], "search": ["name"], "order": '"plans".price',
                  "fields": [{"name": "name", "type": "text", "required": True, "unique": True, "max": 60}, {"name": "price", "type": "money", "required": True, "min": 0},
                             {"name": "duration_days", "label": "Duration (days)", "type": "int", "required": True, "min": 1, "max": 730}, {"name": "active", "type": "bool", "default": 1}]},
        "trainers": {"label": "Trainers", "singular": "Trainer", "table": "trainers", "title": "name", "list": ["name", "phone", "speciality"], "search": ["name"], "order": '"trainers".name',
                     "fields": [{"name": "name", "type": "text", "required": True, "max": 80}, {"name": "phone", "type": "phone"}, {"name": "speciality", "type": "text", "max": 80}]},
        "members": {"label": "Members", "singular": "Member", "table": "members", "title": "name", "order": '"members".name', "validate": validate_member,
                    "list": ["name", "phone", "plan_id", "expires", "status"], "search": ["name", "phone"], "filters": ["status", "plan_id"],
                    "fields": [{"name": "name", "type": "text", "required": True, "max": 80}, {"name": "phone", "type": "phone", "required": True, "unique": True}, {"name": "email", "type": "email"},
                               {"name": "plan_id", "label": "Plan", "type": "fk", "to": "plans"}, {"name": "trainer_id", "label": "Trainer", "type": "fk", "to": "trainers"},
                               {"name": "joined", "type": "date", "default": "today", "required": True}, {"name": "expires", "type": "date"},
                               {"name": "status", "type": "choice", "choices": ["Active", "Frozen", "Expired"], "default": "Active", "required": True},
                               {"name": "emergency_contact", "label": "Emergency contact", "type": "text", "max": 120}, {"name": "notes", "type": "textarea", "max": 500}],
                    "actions": [{"name": "checkin", "label": "Check in", "fn": do_checkin, "when": lambda r: r["status"] == "Active"},
                                {"name": "freeze", "label": "Freeze", "fn": _freeze, "when": lambda r: r["status"] == "Active"},
                                {"name": "unfreeze", "label": "Resume", "fn": _unfreeze, "when": lambda r: r["status"] == "Frozen"}]},
        "payments": {"label": "Payments", "singular": "Payment", "table": "payments", "title": "paid_on", "list": ["paid_on", "member_id", "amount", "method"], "search": [], "filters": ["method"], "order": '"payments".paid_on DESC, "payments".id DESC',
                     "validate": validate_payment, "after_save": after_payment,
                     "fields": [{"name": "member_id", "label": "Member", "type": "fk", "to": "members", "required": True}, {"name": "amount", "type": "money", "required": True, "min": 0.01},
                                {"name": "paid_on", "label": "Paid on", "type": "date", "default": "today", "required": True},
                                {"name": "method", "type": "choice", "choices": ["Cash", "UPI", "Card", "Bank transfer"], "required": True, "default": "Cash"}, {"name": "note", "type": "text", "max": 200}]},
        "checkins": {"label": "Check-ins", "singular": "Check-in", "table": "checkins", "title": "checked_in_at", "list": ["checked_in_at", "member_id"], "search": [], "order": '"checkins".checked_in_at DESC', "validate": validate_checkin,
                     "fields": [{"name": "member_id", "label": "Member", "type": "fk", "to": "members", "required": True}, {"name": "checked_in_at", "label": "Checked in at", "type": "datetime", "default": "now", "required": True}]},
    },
    "dashboard": {
        "cards": [
            {"label": "Active members", "sql": "SELECT COUNT(*) FROM members WHERE status = 'Active'"},
            {"label": "Expiring in 7 days", "sql": "SELECT COUNT(*) FROM members WHERE status = 'Active' AND expires BETWEEN date('now','localtime') AND date('now','localtime','+7 days')"},
            {"label": "Expired members", "sql": "SELECT COUNT(*) FROM members WHERE status = 'Expired'"},
            {"label": "Check-ins today", "sql": "SELECT COUNT(*) FROM checkins WHERE date(checked_in_at) = date('now','localtime')"},
            {"label": "Revenue this month", "sql": "SELECT COALESCE(SUM(amount),0) FROM payments WHERE strftime('%Y-%m', paid_on) = strftime('%Y-%m','now','localtime')", "format": "money"},
            {"label": "New members this month", "sql": "SELECT COUNT(*) FROM members WHERE strftime('%Y-%m', joined) = strftime('%Y-%m','now','localtime')"},
        ],
        "tables": [
            {"title": "Expiring soon", "columns": ["Member", "Phone", "Plan", "Expires"], "sql": "SELECT m.name, m.phone, p.name, m.expires FROM members m LEFT JOIN plans p ON p.id=m.plan_id WHERE m.status='Active' AND m.expires BETWEEN date('now','localtime') AND date('now','localtime','+14 days') ORDER BY m.expires"},
            {"title": "Checked in today", "columns": ["Time", "Member"], "sql": "SELECT substr(c.checked_in_at,12), m.name FROM checkins c JOIN members m ON m.id=c.member_id WHERE date(c.checked_in_at)=date('now','localtime') ORDER BY c.checked_in_at DESC"},
            {"title": "Members by plan", "columns": ["Plan", "Active members"], "sql": "SELECT p.name, COUNT(m.id) FROM plans p LEFT JOIN members m ON m.plan_id=p.id AND m.status='Active' GROUP BY p.id ORDER BY p.price"},
        ],
    },
}


def seed(db):
    today = date.today()
    db.executemany("INSERT INTO plans (name, price, duration_days, active) VALUES (?,?,?,1)", [("Monthly", 1500, 30), ("Quarterly", 4000, 90), ("Yearly", 14000, 365)])
    db.executemany("INSERT INTO trainers (name, phone, speciality) VALUES (?,?,?)", [("Rohit", "+91 98100 00001", "Strength"), ("Pooja", "+91 98100 00002", "Cardio and yoga")])
    members = [("Arjun Mehta", 1, 20), ("Neha Kapoor", 2, 60), ("Vikram Shah", 1, 3), ("Sara Khan", 3, 200), ("Rahul Nair", 1, -5), ("Priya Iyer", 2, 5), ("Kabir Singh", 1, -40)]
    for i, (name, plan, days_left) in enumerate(members, 1):
        db.execute("INSERT INTO members (name, phone, plan_id, trainer_id, joined, expires, status) VALUES (?,?,?,?,?,?,?)",
                   (name, f"+91 97000 {i:05d}", plan, 1 + i % 2, (today - timedelta(days=30)).isoformat(), (today + timedelta(days=days_left)).isoformat(), "Expired" if days_left < 0 else "Active"))
    for mid, amt in [(1, 1500), (2, 4000), (4, 14000), (3, 1500)]:
        db.execute("INSERT INTO payments (member_id, amount, paid_on, method) VALUES (?,?,?,'UPI')", (mid, amt, today.isoformat()))
    for mid in (1, 3):
        db.execute("INSERT INTO checkins (member_id, checked_in_at) VALUES (?,?)", (mid, datetime.now().strftime("%Y-%m-%d %H:%M")))


SPEC["seed"] = seed


def create_app(config=None):
    return make_app(SPEC, config)

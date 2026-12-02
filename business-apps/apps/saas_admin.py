"""SaaS company admin: customers, plans, subscriptions, invoices, a billing run and the numbers a SaaS team watches (MRR, churn).

Pricing model: a plan has a price PER SEAT per month and per year. A subscription's price = seats x that price.
MRR counts Active and Past-due subscriptions (yearly plans divided by 12) and excludes trials and cancelled subscriptions.
This tool keeps records and does the arithmetic; it does not take payments and is not an accounting or tax system.
"""
import calendar
from datetime import date, datetime, timedelta

from bizkit import ActionError, create_app as make_app

PAYMENT_TERMS_DAYS = 14


def add_months(d, n):
    m = d.month - 1 + n
    y, m = d.year + m // 12, m % 12 + 1
    return date(y, m, min(d.day, calendar.monthrange(y, m)[1]))


def period_end(start, billing):
    return (add_months(start, 1 if billing == "Monthly" else 12)) - timedelta(days=1)


def price_for(sub, plan):
    return round((plan["price_monthly"] if sub["billing"] == "Monthly" else plan["price_yearly"]) * sub["seats"], 2)


# ---------------------------------------------------------------- state sync
def sync_customer(db, cid):
    subs = [r[0] for r in db.execute("SELECT status FROM subscriptions WHERE customer_id = ?", (cid,)).fetchall()]
    if not subs:
        return
    status = "Past due" if "Past due" in subs else "Active" if "Active" in subs else "Trial" if "Trialing" in subs else "Churned"
    db.execute("UPDATE customers SET status = ? WHERE id = ?", (status, cid))


def refresh(db):
    db.execute("UPDATE invoices SET status = 'Overdue' WHERE status = 'Open' AND due_date < date('now','localtime')")
    db.execute("UPDATE subscriptions SET status = 'Past due' WHERE status = 'Active' AND EXISTS (SELECT 1 FROM invoices i WHERE i.subscription_id = subscriptions.id AND i.status = 'Overdue')")
    db.execute("UPDATE subscriptions SET status = 'Active' WHERE status = 'Past due' AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.subscription_id = subscriptions.id AND i.status = 'Overdue')")
    for (cid,) in db.execute("SELECT id FROM customers").fetchall():
        sync_customer(db, cid)


# ---------------------------------------------------------------- subscriptions
def validate_subscription(db, data, row_id):
    errors = {}
    plan = db.execute("SELECT * FROM plans WHERE id = ?", (data["plan_id"],)).fetchone()
    if plan:
        if data["seats"] > plan["max_seats"]:
            errors["seats"] = f"The {plan['name']} plan allows at most {plan['max_seats']} seats."
        if not row_id and not plan["active"]:
            errors["plan_id"] = "That plan is not sold any more."
    if db.execute("SELECT 1 FROM subscriptions WHERE customer_id = ? AND status != 'Cancelled' AND id != ?", (data["customer_id"], row_id or 0)).fetchone():
        errors["customer_id"] = "This customer already has a live subscription. Cancel it first to start another."
    if data.get("trial_ends") and data["trial_ends"] < data["started"]:
        errors["trial_ends"] = "The trial cannot end before the subscription starts."
    return errors


def after_subscription(db, sid, data, is_new):
    if is_new:
        trialing = data.get("trial_ends") and data["trial_ends"] >= date.today().isoformat()
        db.execute("UPDATE subscriptions SET status = ?, label = ? WHERE id = ?", ("Trialing" if trialing else "Active", "", sid))
    c = db.execute("SELECT c.company, p.name FROM customers c, plans p WHERE c.id = ? AND p.id = ?", (data["customer_id"], data["plan_id"])).fetchone()
    db.execute("UPDATE subscriptions SET label = ? WHERE id = ?", (f"{c['company']} - {c['name']}", sid))
    sync_customer(db, data["customer_id"])


def _next_period(db, sub):
    last = db.execute("SELECT MAX(period_end) FROM invoices WHERE subscription_id = ? AND status != 'Void'", (sub["id"],)).fetchone()[0]
    start = date.fromisoformat(last) + timedelta(days=1) if last else (date.fromisoformat(sub["trial_ends"]) + timedelta(days=1) if sub["trial_ends"] else date.fromisoformat(sub["started"]))
    return start, period_end(start, sub["billing"])


def _new_number(db):
    prefix = "INV-" + date.today().strftime("%Y%m") + "-"
    n = db.execute("SELECT COUNT(*) FROM invoices WHERE number LIKE ?", (prefix + "%",)).fetchone()[0] + 1
    while db.execute("SELECT 1 FROM invoices WHERE number = ?", (f"{prefix}{n:04d}",)).fetchone():
        n += 1
    return f"{prefix}{n:04d}"


def make_invoice(db, sub, today=None):
    """Create the next invoice if one is due. Returns the number, or None when the subscription is already billed up to today. Safe to call repeatedly."""
    today = today or date.today()
    if sub["status"] in ("Trialing", "Cancelled"):
        return None
    start, end = _next_period(db, sub)
    if start > today:
        return None
    plan = db.execute("SELECT * FROM plans WHERE id = ?", (sub["plan_id"],)).fetchone()
    number = _new_number(db)
    db.execute("INSERT INTO invoices (number, customer_id, subscription_id, label, period_start, period_end, amount, status, due_date) VALUES (?,?,?,?,?,?,?,?,?)",
               (number, sub["customer_id"], sub["id"], sub["label"], start.isoformat(), end.isoformat(), price_for(sub, plan), "Open", (today + timedelta(days=PAYMENT_TERMS_DAYS)).isoformat()))
    return number


def _generate(db, row, user, form):
    if row["status"] == "Trialing":
        raise ActionError("This subscription is still in its trial. Activate it when the trial ends.")
    if row["status"] == "Cancelled":
        raise ActionError("This subscription is cancelled.")
    n = make_invoice(db, row)
    if not n:
        raise ActionError(f"Already billed up to {_next_period(db, row)[0] - timedelta(days=1)}. Nothing due yet.")
    return f"Invoice {n} created."


def _activate(db, row, user, form):
    if row["status"] != "Trialing":
        raise ActionError("Only a trial can be activated.")
    db.execute("UPDATE subscriptions SET status = 'Active' WHERE id = ?", (row["id"],))
    sync_customer(db, row["customer_id"])
    return "Subscription activated."


def _cancel(db, row, user, form):
    if row["status"] == "Cancelled":
        raise ActionError("This subscription is already cancelled.")
    db.execute("UPDATE subscriptions SET status = 'Cancelled', cancelled_on = ? WHERE id = ?", (date.today().isoformat(), row["id"]))
    sync_customer(db, row["customer_id"])
    return "Subscription cancelled. Invoices already issued stay payable."


# ---------------------------------------------------------------- invoices
def _paid(db, row, user, form):
    if row["status"] not in ("Open", "Overdue"):
        raise ActionError(f"A {row['status'].lower()} invoice cannot be marked as paid.")
    db.execute("UPDATE invoices SET status = 'Paid', paid_on = ? WHERE id = ?", (date.today().isoformat(), row["id"]))
    refresh(db)
    return f"{row['number']} marked as paid."


def _void(db, row, user, form):
    if row["status"] not in ("Draft", "Open"):
        raise ActionError("Only a draft or open invoice can be voided.")
    db.execute("UPDATE invoices SET status = 'Void' WHERE id = ?", (row["id"],))
    return f"{row['number']} voided."


def validate_invoice(db, data, row_id):
    errors = {}
    if data["period_end"] < data["period_start"]:
        errors["period_end"] = "The period cannot end before it starts."
    if not row_id:
        data["number"] = _new_number(db)
    return errors


def register(app, h):
    @app.post("/billing/run", endpoint="run_billing")
    @h["login_required"](roles=("admin",))
    def run_billing():
        from flask import flash, redirect, url_for
        db = h["db"]()
        made = [n for s in db.execute("SELECT * FROM subscriptions WHERE status IN ('Active','Past due')").fetchall() if (n := make_invoice(db, s))]
        h["audit"]("billing-run", None, None, f"{len(made)} invoices")
        db.commit()
        flash(f"Billing run finished: {len(made)} invoice(s) created." if made else "Billing run finished: nothing was due.", "ok")
        return redirect(url_for("dashboard"))


SPEC = {
    "name": "SaaS Admin", "slug": "saas", "theme": "violet", "icon": "☁️", "currency": "$", "register": register, "refresh": refresh,
    "menu": ["customers", "subscriptions", "invoices", "plans"],
    "entities": {
        "plans": {"label": "Plans", "singular": "Plan", "table": "plans", "title": "name", "list": ["name", "price_monthly", "price_yearly", "max_seats", "active"], "search": ["name"], "order": '"plans".price_monthly',
                  "fields": [{"name": "name", "type": "text", "required": True, "unique": True, "max": 40}, {"name": "price_monthly", "label": "Price per seat per month", "type": "money", "required": True, "min": 0},
                             {"name": "price_yearly", "label": "Price per seat per year", "type": "money", "required": True, "min": 0}, {"name": "max_seats", "label": "Maximum seats", "type": "int", "required": True, "min": 1, "max": 100000},
                             {"name": "active", "type": "bool", "default": 1}]},
        "customers": {"label": "Customers", "singular": "Customer", "table": "customers", "title": "company", "list": ["company", "contact_name", "email", "country", "status", "created"], "search": ["company", "contact_name", "email"], "filters": ["status"], "order": '"customers".company',
                      "fields": [{"name": "company", "type": "text", "required": True, "max": 100}, {"name": "contact_name", "label": "Contact", "type": "text", "max": 80}, {"name": "email", "type": "email", "required": True, "unique": True},
                                 {"name": "country", "type": "text", "max": 60}, {"name": "created", "type": "date", "default": "today", "required": True},
                                 {"name": "status", "type": "choice", "choices": ["Trial", "Active", "Past due", "Churned"], "default": "Trial", "hidden": True}, {"name": "notes", "type": "textarea", "max": 500}]},
        "subscriptions": {"label": "Subscriptions", "singular": "Subscription", "table": "subscriptions", "title": "label", "validate": validate_subscription, "after_save": after_subscription, "order": '"subscriptions".id DESC',
                          "list": ["customer_id", "plan_id", "billing", "seats", "status", "started", "trial_ends"], "search": ["label"], "filters": ["status", "plan_id", "billing"],
                          "fields": [{"name": "customer_id", "label": "Customer", "type": "fk", "to": "customers", "show": "company", "required": True}, {"name": "plan_id", "label": "Plan", "type": "fk", "to": "plans", "required": True},
                                     {"name": "billing", "type": "choice", "choices": ["Monthly", "Yearly"], "default": "Monthly", "required": True}, {"name": "seats", "type": "int", "required": True, "min": 1, "default": 1},
                                     {"name": "started", "type": "date", "default": "today", "required": True}, {"name": "trial_ends", "label": "Trial ends", "type": "date"},
                                     {"name": "status", "type": "choice", "choices": ["Trialing", "Active", "Past due", "Cancelled"], "default": "Trialing", "hidden": True},
                                     {"name": "cancelled_on", "type": "date", "hidden": True}, {"name": "label", "type": "text", "hidden": True}],
                          "actions": [{"name": "activate", "label": "Activate", "fn": _activate, "when": lambda r: r["status"] == "Trialing"},
                                      {"name": "invoice", "label": "Generate invoice", "fn": _generate, "when": lambda r: r["status"] in ("Active", "Past due")},
                                      {"name": "cancel", "label": "Cancel", "fn": _cancel, "when": lambda r: r["status"] != "Cancelled"}]},
        "invoices": {"label": "Invoices", "singular": "Invoice", "table": "invoices", "title": "number", "validate": validate_invoice, "order": '"invoices".id DESC',
                     "list": ["number", "customer_id", "period_start", "period_end", "amount", "status", "due_date", "paid_on"], "search": ["number", "label"], "filters": ["status"],
                     "fields": [{"name": "number", "type": "text", "unique": True, "hidden": True}, {"name": "customer_id", "label": "Customer", "type": "fk", "to": "customers", "show": "company", "required": True},
                                {"name": "subscription_id", "label": "Subscription", "type": "fk", "to": "subscriptions", "show": "label", "required": True}, {"name": "label", "type": "text", "hidden": True},
                                {"name": "period_start", "label": "Period start", "type": "date", "required": True}, {"name": "period_end", "label": "Period end", "type": "date", "required": True},
                                {"name": "amount", "type": "money", "required": True, "min": 0}, {"name": "status", "type": "choice", "choices": ["Draft", "Open", "Paid", "Overdue", "Void"], "default": "Open", "required": True},
                                {"name": "due_date", "label": "Due date", "type": "date", "required": True}, {"name": "paid_on", "type": "date", "hidden": True}],
                     "actions": [{"name": "paid", "label": "Mark paid", "fn": _paid, "when": lambda r: r["status"] in ("Open", "Overdue")}, {"name": "void", "label": "Void", "fn": _void, "when": lambda r: r["status"] in ("Draft", "Open")}]},
    },
    "dashboard": {
        "buttons": [{"label": "Generate due invoices", "endpoint": "run_billing", "confirm": "Create invoices for every subscription that is due?"}],
        "cards": [
            {"label": "MRR", "format": "money", "hint": "Active and past-due, yearly plans divided by 12",
             "sql": "SELECT COALESCE(SUM(CASE s.billing WHEN 'Monthly' THEN p.price_monthly * s.seats ELSE p.price_yearly * s.seats / 12.0 END),0) FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.status IN ('Active','Past due')"},
            {"label": "ARR", "format": "money", "hint": "MRR x 12",
             "sql": "SELECT COALESCE(SUM(CASE s.billing WHEN 'Monthly' THEN p.price_monthly * s.seats ELSE p.price_yearly * s.seats / 12.0 END),0) * 12 FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.status IN ('Active','Past due')"},
            {"label": "Paying customers", "sql": "SELECT COUNT(DISTINCT customer_id) FROM subscriptions WHERE status IN ('Active','Past due')"},
            {"label": "Trials", "sql": "SELECT COUNT(*) FROM subscriptions WHERE status = 'Trialing'"},
            {"label": "Past due customers", "sql": "SELECT COUNT(DISTINCT customer_id) FROM subscriptions WHERE status = 'Past due'"},
            {"label": "Overdue amount", "format": "money", "sql": "SELECT COALESCE(SUM(amount),0) FROM invoices WHERE status = 'Overdue'"},
            {"label": "Collected this month", "format": "money", "sql": "SELECT COALESCE(SUM(amount),0) FROM invoices WHERE status = 'Paid' AND strftime('%Y-%m', paid_on) = strftime('%Y-%m','now','localtime')"},
            {"label": "Cancellations (30 days)", "sql": "SELECT COUNT(*) FROM subscriptions WHERE cancelled_on >= date('now','localtime','-30 days')"},
            {"label": "Subscription churn (30 days)", "format": "percent", "hint": "Approximate: cancelled / (live + cancelled)",
             "sql": "SELECT COALESCE(100.0 * SUM(cancelled_on >= date('now','localtime','-30 days')) / NULLIF(SUM(status IN ('Active','Past due') OR cancelled_on >= date('now','localtime','-30 days')),0), 0) FROM subscriptions"},
        ],
        "tables": [
            {"title": "MRR by plan", "columns": ["Plan", "Subscriptions", "Seats", "MRR"], "money": ["MRR"],
             "sql": "SELECT p.name, COUNT(s.id), COALESCE(SUM(s.seats),0), COALESCE(SUM(CASE s.billing WHEN 'Monthly' THEN p.price_monthly * s.seats ELSE p.price_yearly * s.seats / 12.0 END),0) AS MRR FROM plans p LEFT JOIN subscriptions s ON s.plan_id = p.id AND s.status IN ('Active','Past due') GROUP BY p.id ORDER BY p.price_monthly"},
            {"title": "Overdue invoices", "columns": ["Invoice", "Customer", "Amount", "Due date"], "money": ["Amount"],
             "sql": "SELECT i.number, c.company, i.amount AS Amount, i.due_date FROM invoices i JOIN customers c ON c.id = i.customer_id WHERE i.status = 'Overdue' ORDER BY i.due_date"},
            {"title": "Trials ending in 7 days", "columns": ["Customer", "Plan", "Trial ends"],
             "sql": "SELECT c.company, p.name, s.trial_ends FROM subscriptions s JOIN customers c ON c.id = s.customer_id JOIN plans p ON p.id = s.plan_id WHERE s.status = 'Trialing' AND s.trial_ends BETWEEN date('now','localtime') AND date('now','localtime','+7 days') ORDER BY s.trial_ends"},
        ],
    },
}


def seed(db):
    today = date.today()
    db.executemany("INSERT INTO plans (name, price_monthly, price_yearly, max_seats, active) VALUES (?,?,?,?,1)", [("Starter", 10, 100, 5), ("Pro", 25, 250, 50), ("Business", 60, 600, 500)])
    cust = [("Acme Logistics", "Priya Nair", "priya@acme.example", "India"), ("BrightPay", "Karan Shah", "karan@brightpay.example", "India"), ("Orbit Labs", "Neha Rao", "neha@orbit.example", "UK"),
            ("Northwind Retail", "Sam Lee", "sam@northwind.example", "USA"), ("Pixel Studio", "Tara Joshi", "tara@pixel.example", "Singapore"), ("Greenleaf Foods", "Dev Patel", "dev@greenleaf.example", "India")]
    db.executemany("INSERT INTO customers (company, contact_name, email, country, created) VALUES (?,?,?,?,?)", [(*c, (today - timedelta(days=90)).isoformat()) for c in cust])
    subs = [(1, 3, "Monthly", 40, today - timedelta(days=80), None, None), (2, 2, "Yearly", 12, today - timedelta(days=200), None, None), (3, 2, "Monthly", 8, today - timedelta(days=60), None, None),
            (4, 1, "Monthly", 4, today - timedelta(days=5), today + timedelta(days=3), None), (5, 3, "Monthly", 30, today - timedelta(days=120), None, today - timedelta(days=10)), (6, 1, "Monthly", 3, today - timedelta(days=2), today + timedelta(days=12), None)]
    for cid, pid, billing, seats, started, trial, cancelled in subs:
        cur = db.execute("INSERT INTO subscriptions (customer_id, plan_id, billing, seats, started, trial_ends, status, cancelled_on) VALUES (?,?,?,?,?,?,?,?)",
                         (cid, pid, billing, seats, started.isoformat(), trial.isoformat() if trial else None, "Trialing" if trial else "Cancelled" if cancelled else "Active", cancelled.isoformat() if cancelled else None))
        after_subscription(db, cur.lastrowid, {"customer_id": cid, "plan_id": pid, "trial_ends": trial.isoformat() if trial else None}, False)
        sync_customer(db, cid)
    # a few invoices: one paid, one open, one overdue
    def inv(sub_id, start, status, due_off, paid):
        s = db.execute("SELECT * FROM subscriptions WHERE id = ?", (sub_id,)).fetchone(); p = db.execute("SELECT * FROM plans WHERE id = ?", (s["plan_id"],)).fetchone()
        db.execute("INSERT INTO invoices (number, customer_id, subscription_id, label, period_start, period_end, amount, status, due_date, paid_on) VALUES (?,?,?,?,?,?,?,?,?,?)",
                   (_new_number(db), s["customer_id"], sub_id, s["label"], start.isoformat(), period_end(start, s["billing"]).isoformat(), price_for(s, p), status, (today + timedelta(days=due_off)).isoformat(), today.isoformat() if paid else None))
    inv(1, today - timedelta(days=30), "Paid", -16, True); inv(1, today, "Open", 14, False); inv(3, today - timedelta(days=30), "Overdue", -10, False)
    refresh(db)


SPEC["seed"] = seed


def create_app(config=None):
    return make_app(SPEC, config)

"""Property lead inbox: a shared view of new enquiries, their source, the next action and follow-up status for a small advisory team.

Lead stages (one place to change them): New -> Contacted -> Viewing booked -> Negotiating -> Won, or Lost at any open stage (with a reason).
A public enquiry form (/enquire) maps its fields onto a lead and files it as source "Website form", rate-limited and with a honeypot field.
"""
import time
from datetime import date, datetime, timedelta

from flask import flash, redirect, render_template_string, request, url_for

from bizkit import ActionError, create_app as make_app

STAGES = ["New", "Contacted", "Viewing booked", "Negotiating", "Won", "Lost"]
OPEN = STAGES[:4]
NEXT = {"New": "Contacted", "Contacted": "Viewing booked", "Viewing booked": "Negotiating", "Negotiating": "Won"}
SOURCES = ["Website form", "Phone call", "WhatsApp", "Referral", "Walk-in", "Property portal"]
TYPES = ["Buy", "Rent", "Sell", "Invest"]
ENQUIRY_FIELD_MAP = {"name": "name", "phone": "phone", "email": "email", "looking_to": "kind", "area": "area", "message": "message"}   # form field -> lead field


def _log(db, lead_id, text, user=None):
    db.execute("INSERT INTO notes (lead_id, at, author, text) VALUES (?,?,?,?)", (lead_id, datetime.now().strftime("%Y-%m-%d %H:%M"), user["username"] if user else "system", text[:500]))


def validate_lead(db, data, row_id):
    errors = {}
    if data["next_date"] and not data["next_action"]:
        errors["next_action"] = "Say what the next action is, or clear the date."
    if data["stage"] in OPEN and not data["next_action"] and not row_id:
        data["next_action"] = "Make first contact"
        data["next_date"] = data["next_date"] or date.today().isoformat()
    if data["stage"] == "Lost" and not data["lost_reason"]:
        errors["lost_reason"] = "Give a reason when a lead is lost."
    return errors


def _advance(db, row, user, form):
    if row["stage"] not in NEXT:
        raise ActionError(f"A lead that is '{row['stage']}' cannot move forward.")
    to = NEXT[row["stage"]]
    nxt, when = form.get("next_action", "").strip(), form.get("next_date", "").strip()
    if to != "Won":
        if not nxt:
            raise ActionError("Say what the next action is before moving the lead forward.")
        try:
            when = datetime.strptime(when, "%Y-%m-%d").date().isoformat() if when else (date.today() + timedelta(days=2)).isoformat()
        except ValueError:
            raise ActionError("The follow-up date must be YYYY-MM-DD.")
    else:
        nxt, when = None, None
    db.execute("UPDATE leads SET stage = ?, next_action = ?, next_date = ? WHERE id = ?", (to, nxt, when, row["id"]))
    _log(db, row["id"], f"Moved to {to}" + (f". Next: {nxt} by {when}" if nxt else ""), user)
    return f"Moved to {to}."


def _lost(db, row, user, form):
    if row["stage"] not in OPEN:
        raise ActionError("Only an open lead can be marked as lost.")
    reason = form.get("reason", "").strip()
    if not reason:
        raise ActionError("Give a reason when a lead is lost.")
    db.execute("UPDATE leads SET stage = 'Lost', lost_reason = ?, next_action = NULL, next_date = NULL WHERE id = ?", (reason[:200], row["id"]))
    _log(db, row["id"], f"Lost: {reason[:200]}", user)
    return "Marked as lost."


def _reopen(db, row, user, form):
    if row["stage"] != "Lost":
        raise ActionError("Only a lost lead can be reopened.")
    db.execute("UPDATE leads SET stage = 'New', lost_reason = NULL, next_action = 'Re-contact', next_date = ? WHERE id = ?", (date.today().isoformat(), row["id"]))
    _log(db, row["id"], "Reopened", user)
    return "Lead reopened."


def _note(db, row, user, form):
    text = form.get("text", "").strip()
    if not text:
        raise ActionError("Write a note first.")
    _log(db, row["id"], text, user)
    return "Note added."


def after_lead(db, lead_id, data, is_new):
    if is_new:
        _log(db, lead_id, f"Lead created from {data['source']}")


ENQUIRY_PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Property enquiry</title><meta name="robots" content="noindex">
<style>body{font:16px/1.6 system-ui,Arial,sans-serif;max-width:560px;margin:30px auto;padding:0 16px}label{display:block;margin-top:10px;font-size:14px;color:#556}input,select,textarea{width:100%;padding:9px;font:inherit}.err{color:#b42318}.hp{position:absolute;left:-9999px}button{margin-top:14px;padding:10px 18px;font:inherit}</style></head><body>
<h1>Tell us what you are looking for</h1>{% if done %}<p role="status"><b>Thank you.</b> A member of the team will contact you. This does not promise a viewing or a price.</p>{% else %}
{% if error %}<p class="err" role="alert">{{ error }}</p>{% endif %}
<form method="post"><input type="hidden" name="csrf_token" value="{{ csrf_token() }}"><div class="hp" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" name="website" tabindex="-1" autocomplete="off"></div>
<label for="name">Your name</label><input id="name" name="name" required maxlength="80" value="{{ v.get('name','') }}"><label for="phone">Phone</label><input id="phone" name="phone" required maxlength="20" value="{{ v.get('phone','') }}">
<label for="email">Email (optional)</label><input id="email" name="email" type="email" maxlength="120" value="{{ v.get('email','') }}"><label for="looking_to">I am looking to</label><select id="looking_to" name="looking_to">{% for t in types %}<option {{ 'selected' if v.get('looking_to')==t }}>{{ t }}</option>{% endfor %}</select>
<label for="area">Area or property (optional)</label><input id="area" name="area" maxlength="120" value="{{ v.get('area','') }}"><label for="message">Message (optional)</label><textarea id="message" name="message" rows="3" maxlength="500">{{ v.get('message','') }}</textarea>
<button>Send</button></form>{% endif %}</body></html>"""
_hits = {}


def register(app, h):
    from bizkit.fields import PHONE, EMAIL
    import hmac
    import secrets
    from flask import session

    def token():
        if "csrf" not in session:
            session["csrf"] = secrets.token_urlsafe(24)
        return session["csrf"]
    app.jinja_env.globals.setdefault("csrf_token", token)

    @app.route("/enquire", methods=["GET", "POST"], endpoint="enquire")
    def enquire():
        v, error = {}, None
        if request.method == "POST":
            v = request.form.to_dict()
            ip = request.headers.get("X-Forwarded-For", request.remote_addr or "local").split(",")[0].strip()
            now = time.time()
            hits = [t for t in _hits.get(ip, []) if now - t < 600]
            if request.form.get("website"):                    # honeypot: humans never fill this
                return render_template_string(ENQUIRY_PAGE, done=True, v={}, types=TYPES, error=None)
            if len(hits) >= 5:
                return render_template_string(ENQUIRY_PAGE, done=False, v=v, types=TYPES, error="Too many enquiries from this connection. Please try again later."), 429
            name, phone, email = v.get("name", "").strip(), v.get("phone", "").strip(), v.get("email", "").strip()
            if not request.form.get("csrf_token") or not hmac.compare_digest(request.form["csrf_token"], session.get("csrf", "")):
                return render_template_string(ENQUIRY_PAGE, done=False, v=v, types=TYPES, error="The form expired. Please try again."), 400
            if not name or len(name) > 80:
                error = "Please enter your name."
            elif not PHONE.match(phone):
                error = "Please enter a valid phone number."
            elif email and not EMAIL.match(email):
                error = "Please enter a valid email address."
            elif v.get("looking_to") not in TYPES:
                error = "Please choose what you are looking to do."
            if error:
                return render_template_string(ENQUIRY_PAGE, done=False, v=v, types=TYPES, error=error), 400
            hits.append(now); _hits[ip] = hits
            db = h["db"]()
            vals = {lead: (v.get(form, "").strip()[:500] or None) for form, lead in ENQUIRY_FIELD_MAP.items()}
            db.execute("INSERT INTO leads (name, phone, email, kind, area, message, source, stage, next_action, next_date, created) VALUES (?,?,?,?,?,?,'Website form','New','Make first contact',?,?)",
                       (vals["name"], vals["phone"], (vals["email"] or "").lower() or None, vals["kind"], vals["area"], vals["message"], date.today().isoformat(), date.today().isoformat()))
            lid = db.execute("SELECT last_insert_rowid()").fetchone()[0]
            _log(db, lid, "Lead created from Website form")
            db.commit()
            return render_template_string(ENQUIRY_PAGE, done=True, v={}, types=TYPES, error=None)
        return render_template_string(ENQUIRY_PAGE, done=False, v=v, types=TYPES, error=None)


SPEC = {
    "name": "Property Lead Inbox", "slug": "leads", "theme": "gold", "icon": "🏠", "currency": "₹", "register": register,
    "menu": ["leads", "notes", "advisors"],
    "entities": {
        "advisors": {"label": "Advisors", "singular": "Advisor", "table": "advisors", "title": "name", "list": ["name", "phone", "email"], "search": ["name"], "order": '"advisors".name',
                     "fields": [{"name": "name", "type": "text", "required": True, "max": 80}, {"name": "phone", "type": "phone"}, {"name": "email", "type": "email"}]},
        "leads": {"label": "Leads", "singular": "Lead", "table": "leads", "title": "name", "validate": validate_lead, "after_save": after_lead, "order": '"leads".next_date IS NULL, "leads".next_date',
                  "list": ["name", "phone", "kind", "source", "stage", "advisor_id", "next_action", "next_date"], "search": ["name", "phone", "area", "message", "next_action"], "filters": ["stage", "source", "advisor_id", "kind"],
                  "fields": [{"name": "name", "type": "text", "required": True, "max": 80}, {"name": "phone", "type": "phone", "required": True}, {"name": "email", "type": "email"},
                             {"name": "kind", "label": "Looking to", "type": "choice", "choices": TYPES, "required": True, "default": "Buy"}, {"name": "area", "label": "Area or property", "type": "text", "max": 120},
                             {"name": "source", "type": "choice", "choices": SOURCES, "required": True, "default": "Phone call"}, {"name": "advisor_id", "label": "Assigned to", "type": "fk", "to": "advisors"},
                             {"name": "stage", "type": "choice", "choices": STAGES, "required": True, "default": "New"}, {"name": "next_action", "label": "Next action", "type": "text", "max": 160}, {"name": "next_date", "label": "Do by", "type": "date"},
                             {"name": "lost_reason", "label": "Reason lost", "type": "text", "max": 200}, {"name": "message", "type": "textarea", "max": 500}, {"name": "created", "type": "date", "default": "today", "required": True}],
                  "actions": [{"name": "advance", "label": "Move forward", "fn": _advance, "params": [{"name": "next_action", "label": "Next action"}, {"name": "next_date", "label": "YYYY-MM-DD"}], "when": lambda r: r["stage"] in NEXT},
                              {"name": "lost", "label": "Lost", "fn": _lost, "params": [{"name": "reason", "label": "Reason", "required": True}], "when": lambda r: r["stage"] in OPEN},
                              {"name": "reopen", "label": "Reopen", "fn": _reopen, "when": lambda r: r["stage"] == "Lost"},
                              {"name": "note", "label": "Add note", "fn": _note, "params": [{"name": "text", "label": "Note", "required": True}]}]},
        "notes": {"label": "Activity", "singular": "Note", "table": "notes", "title": "at", "order": '"notes".id DESC', "list": ["at", "lead_id", "author", "text"], "search": ["text", "author"],
                  "fields": [{"name": "lead_id", "label": "Lead", "type": "fk", "to": "leads", "show": "name", "required": True}, {"name": "at", "label": "When", "type": "datetime", "default": "now", "required": True}, {"name": "author", "type": "text", "max": 40, "default": "staff"}, {"name": "text", "type": "textarea", "required": True, "max": 500}]},
    },
    "dashboard": {
        "cards": [
            {"label": "New leads", "sql": "SELECT COUNT(*) FROM leads WHERE stage = 'New'"},
            {"label": "Unassigned", "sql": "SELECT COUNT(*) FROM leads WHERE advisor_id IS NULL AND stage IN ('New','Contacted','Viewing booked','Negotiating')"},
            {"label": "Follow-ups overdue", "sql": "SELECT COUNT(*) FROM leads WHERE stage IN ('New','Contacted','Viewing booked','Negotiating') AND next_date < date('now','localtime')"},
            {"label": "Follow-ups due today", "sql": "SELECT COUNT(*) FROM leads WHERE stage IN ('New','Contacted','Viewing booked','Negotiating') AND next_date = date('now','localtime')"},
            {"label": "Open leads", "sql": "SELECT COUNT(*) FROM leads WHERE stage IN ('New','Contacted','Viewing booked','Negotiating')"},
            {"label": "Won (this month)", "sql": "SELECT COUNT(*) FROM leads WHERE stage = 'Won' AND strftime('%Y-%m', created) = strftime('%Y-%m','now','localtime')"},
        ],
        "tables": [
            {"title": "Next actions (overdue first)", "columns": ["Lead", "Stage", "Next action", "Do by", "Advisor"],
             "sql": "SELECT l.name, l.stage, l.next_action, l.next_date, COALESCE(a.name,'Unassigned') FROM leads l LEFT JOIN advisors a ON a.id=l.advisor_id WHERE l.stage IN ('New','Contacted','Viewing booked','Negotiating') ORDER BY l.next_date IS NULL, l.next_date LIMIT 15"},
            {"title": "Pipeline by stage", "columns": ["Stage", "Leads"], "sql": "SELECT stage, COUNT(*) FROM leads GROUP BY stage ORDER BY CASE stage WHEN 'New' THEN 1 WHEN 'Contacted' THEN 2 WHEN 'Viewing booked' THEN 3 WHEN 'Negotiating' THEN 4 WHEN 'Won' THEN 5 ELSE 6 END"},
            {"title": "Where leads come from", "columns": ["Source", "Leads"], "sql": "SELECT source, COUNT(*) FROM leads GROUP BY source ORDER BY 2 DESC"},
            {"title": "Why leads were lost", "columns": ["Reason", "Leads"], "sql": "SELECT lost_reason, COUNT(*) FROM leads WHERE stage = 'Lost' GROUP BY lost_reason ORDER BY 2 DESC"},
        ],
    },
}


def seed(db):
    t = date.today()
    d = lambda n: (t + timedelta(days=n)).isoformat()
    db.executemany("INSERT INTO advisors (name, phone) VALUES (?,?)", [("Ritu Kapoor", "+91 94000 00001"), ("Sameer Khan", "+91 94000 00002")])
    leads = [("Anil Gupta", "+91 93000 00001", "Buy", "Vesu, Surat", "Website form", None, "New", "Make first contact", d(0), None), ("Pooja Shah", "+91 93000 00002", "Rent", "Adajan", "Phone call", 1, "Contacted", "Send three listings", d(-1), None),
             ("Harsh Patel", "+91 93000 00003", "Invest", "Pal", "Referral", 2, "Viewing booked", "Confirm viewing time", d(1), None), ("Mira Joshi", "+91 93000 00004", "Sell", "Athwa", "WhatsApp", 1, "Negotiating", "Share the buyer's offer", d(-3), None),
             ("Dev Mehta", "+91 93000 00005", "Buy", "City Light", "Property portal", 2, "Won", None, None, None), ("Isha Rao", "+91 93000 00006", "Rent", "Piplod", "Walk-in", 2, "Lost", None, None, "Budget too low")]
    for n, ph, k, a, src, adv, st, na, nd, lr in leads:
        cur = db.execute("INSERT INTO leads (name, phone, kind, area, source, advisor_id, stage, next_action, next_date, lost_reason, created) VALUES (?,?,?,?,?,?,?,?,?,?,?)", (n, ph, k, a, src, adv, st, na, nd, lr, t.isoformat()))
        _log(db, cur.lastrowid, f"Lead created from {src}")


SPEC["seed"] = seed


def create_app(config=None):
    return make_app(SPEC, config)

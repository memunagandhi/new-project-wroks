"""Nail art parlour manager: appointments (no double booking), services, technicians, clients, daily revenue."""
from datetime import datetime, timedelta

from bizkit import ActionError, create_app as make_app

OPEN_HOUR, CLOSE_HOUR = 10, 20          # the parlour is open 10:00 to 20:00
ACTIVE = ("Booked", "Completed")


def _end(start, minutes):
    return datetime.strptime(start, "%Y-%m-%d %H:%M") + timedelta(minutes=minutes)


def validate_appointment(db, data, row_id):
    errors = {}
    svc = db.execute("SELECT * FROM services WHERE id = ?", (data["service_id"],)).fetchone()
    tech = db.execute("SELECT * FROM technicians WHERE id = ?", (data["technician_id"],)).fetchone()
    if svc and not svc["active"] and data["status"] == "Booked":
        errors["service_id"] = "That service is not offered any more."
    if tech and not tech["active"] and data["status"] == "Booked":
        errors["technician_id"] = "That technician is not working at the moment."
    if svc:   # defaults come from the service when left empty
        data["duration_min"] = data.get("duration_min") or svc["duration_min"]
        if data.get("price") is None:
            data["price"] = svc["price"]
    if errors or not data.get("duration_min"):
        return errors
    start = datetime.strptime(data["starts_at"], "%Y-%m-%d %H:%M")
    end = start + timedelta(minutes=data["duration_min"])
    if start.hour < OPEN_HOUR or end > start.replace(hour=CLOSE_HOUR, minute=0):
        errors["starts_at"] = f"The parlour is open {OPEN_HOUR}:00 to {CLOSE_HOUR}:00. The appointment must start and finish within those hours."
        return errors
    if data["status"] in ACTIVE:           # a technician cannot be in two places at once
        others = db.execute("SELECT id, starts_at, duration_min FROM appointments WHERE technician_id = ? AND status IN ('Booked','Completed') AND date(starts_at) = date(?) AND id != ?",
                            (data["technician_id"], data["starts_at"], row_id or 0)).fetchall()
        for o in others:
            o_start = datetime.strptime(o["starts_at"], "%Y-%m-%d %H:%M")
            if start < o_start + timedelta(minutes=o["duration_min"]) and end > o_start:
                errors["technician_id"] = f"This technician already has an appointment at {o['starts_at'][11:]} that overlaps."
                break
    return errors


def _set(status, allowed, msg, extra=""):
    def fn(db, row, user, form):
        if row["status"] not in allowed:
            raise ActionError(f"Only {' or '.join(allowed)} appointments can be changed this way (this one is {row['status']}).")
        db.execute(f"UPDATE appointments SET status = ?{extra} WHERE id = ?", (status, row["id"]))
        return msg
    return fn


def _paid(db, row, user, form):
    if row["status"] != "Completed":
        raise ActionError("Only a completed appointment can be marked as paid.")
    if row["paid"]:
        raise ActionError("This appointment is already marked as paid.")
    db.execute("UPDATE appointments SET paid = 1 WHERE id = ?", (row["id"],))
    return "Marked as paid."


SPEC = {
    "name": "Nail Art Parlour", "slug": "nails", "theme": "pink", "icon": "💅", "currency": "₹",
    "menu": ["appointments", "clients", "services", "technicians"],
    "entities": {
        "services": {"label": "Services", "singular": "Service", "table": "services", "title": "name", "list": ["name", "category", "duration_min", "price", "active"], "search": ["name"], "filters": ["category"], "order": '"services".name',
                     "fields": [{"name": "name", "type": "text", "required": True, "unique": True, "max": 80},
                                {"name": "category", "type": "choice", "choices": ["Manicure", "Pedicure", "Nail art", "Extensions", "Removal"], "required": True},
                                {"name": "duration_min", "label": "Duration (minutes)", "type": "int", "required": True, "min": 5, "max": 300, "default": 45},
                                {"name": "price", "type": "money", "required": True, "min": 0}, {"name": "active", "type": "bool", "default": 1}]},
        "technicians": {"label": "Technicians", "singular": "Technician", "table": "technicians", "title": "name", "list": ["name", "phone", "specialty", "active"], "search": ["name"], "order": '"technicians".name',
                        "fields": [{"name": "name", "type": "text", "required": True, "max": 80}, {"name": "phone", "type": "phone"}, {"name": "specialty", "type": "text", "max": 80}, {"name": "active", "type": "bool", "default": 1}]},
        "clients": {"label": "Clients", "singular": "Client", "table": "clients", "title": "name", "list": ["name", "phone", "email"], "search": ["name", "phone"], "order": '"clients".name',
                    "fields": [{"name": "name", "type": "text", "required": True, "max": 80}, {"name": "phone", "type": "phone", "required": True, "unique": True}, {"name": "email", "type": "email"},
                               {"name": "notes", "label": "Notes and sensitivities", "type": "textarea", "max": 500}]},
        "appointments": {"label": "Appointments", "singular": "Appointment", "table": "appointments", "title": "starts_at", "order": '"appointments".starts_at DESC',
                         "list": ["starts_at", "client_id", "service_id", "technician_id", "price", "status", "paid"], "search": [], "filters": ["status", "technician_id"], "validate": validate_appointment,
                         "fields": [{"name": "client_id", "label": "Client", "type": "fk", "to": "clients", "required": True},
                                    {"name": "service_id", "label": "Service", "type": "fk", "to": "services", "required": True},
                                    {"name": "technician_id", "label": "Technician", "type": "fk", "to": "technicians", "required": True},
                                    {"name": "starts_at", "label": "Starts at", "type": "datetime", "required": True},
                                    {"name": "duration_min", "label": "Duration (minutes, blank = service default)", "type": "int", "min": 5, "max": 480},
                                    {"name": "price", "label": "Price (blank = service price)", "type": "money", "min": 0},
                                    {"name": "status", "type": "choice", "choices": ["Booked", "Completed", "Cancelled", "No-show"], "default": "Booked", "required": True},
                                    {"name": "paid", "type": "bool"}, {"name": "notes", "type": "textarea", "max": 300}],
                         "actions": [{"name": "complete", "label": "Complete", "fn": _set("Completed", ("Booked",), "Marked as completed."), "when": lambda r: r["status"] == "Booked"},
                                     {"name": "paid", "label": "Mark paid", "fn": _paid, "when": lambda r: r["status"] == "Completed" and not r["paid"]},
                                     {"name": "cancel", "label": "Cancel", "fn": _set("Cancelled", ("Booked",), "Appointment cancelled."), "when": lambda r: r["status"] == "Booked"},
                                     {"name": "noshow", "label": "No-show", "fn": _set("No-show", ("Booked",), "Marked as a no-show."), "when": lambda r: r["status"] == "Booked"}]},
    },
    "extra_sql": ["CREATE INDEX IF NOT EXISTS ix_appt_tech_start ON appointments(technician_id, starts_at)"],
    "dashboard": {
        "cards": [
            {"label": "Appointments today", "sql": "SELECT COUNT(*) FROM appointments WHERE date(starts_at) = date('now','localtime') AND status IN ('Booked','Completed')"},
            {"label": "Revenue today (paid)", "sql": "SELECT COALESCE(SUM(price),0) FROM appointments WHERE paid = 1 AND date(starts_at) = date('now','localtime')", "format": "money"},
            {"label": "Revenue this month (paid)", "sql": "SELECT COALESCE(SUM(price),0) FROM appointments WHERE paid = 1 AND strftime('%Y-%m', starts_at) = strftime('%Y-%m','now','localtime')", "format": "money"},
            {"label": "Completed, not yet paid", "sql": "SELECT COALESCE(SUM(price),0) FROM appointments WHERE status = 'Completed' AND paid = 0", "format": "money"},
            {"label": "Upcoming bookings", "sql": "SELECT COUNT(*) FROM appointments WHERE status = 'Booked' AND starts_at >= datetime('now','localtime')"},
            {"label": "No-show rate (this month)", "sql": "SELECT COALESCE(100.0 * SUM(status='No-show') / NULLIF(SUM(status IN ('Completed','No-show')),0), 0) FROM appointments WHERE strftime('%Y-%m', starts_at) = strftime('%Y-%m','now','localtime')", "format": "percent"},
            {"label": "Clients", "sql": "SELECT COUNT(*) FROM clients"},
        ],
        "tables": [
            {"title": "Today's schedule", "columns": ["Time", "Client", "Service", "Technician", "Status"],
             "sql": """SELECT substr(a.starts_at,12) AS t, c.name, s.name, t.name, a.status FROM appointments a JOIN clients c ON c.id=a.client_id JOIN services s ON s.id=a.service_id JOIN technicians t ON t.id=a.technician_id
                       WHERE date(a.starts_at) = date('now','localtime') ORDER BY a.starts_at"""},
            {"title": "Revenue by technician (paid, this month)", "columns": ["Technician", "Appointments", "Revenue"], "money": ["Revenue"],
             "sql": """SELECT t.name, COUNT(*), SUM(a.price) AS Revenue FROM appointments a JOIN technicians t ON t.id=a.technician_id WHERE a.paid=1 AND strftime('%Y-%m', a.starts_at)=strftime('%Y-%m','now','localtime') GROUP BY t.id ORDER BY Revenue DESC"""},
            {"title": "Top services (paid, this month)", "columns": ["Service", "Times", "Revenue"], "money": ["Revenue"],
             "sql": """SELECT s.name, COUNT(*), SUM(a.price) AS Revenue FROM appointments a JOIN services s ON s.id=a.service_id WHERE a.paid=1 AND strftime('%Y-%m', a.starts_at)=strftime('%Y-%m','now','localtime') GROUP BY s.id ORDER BY Revenue DESC LIMIT 5"""},
        ],
    },
}


def seed(db):
    """Fictional demo data around today."""
    today = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    db.executemany("INSERT INTO services (name, category, duration_min, price, active) VALUES (?,?,?,?,1)",
                   [("Classic manicure", "Manicure", 40, 500), ("Gel polish", "Manicure", 60, 900), ("Spa pedicure", "Pedicure", 60, 1100), ("Nail art (per hand)", "Nail art", 60, 1500), ("Acrylic extensions", "Extensions", 120, 2800), ("Gel removal", "Removal", 30, 300)])
    db.executemany("INSERT INTO technicians (name, phone, specialty, active) VALUES (?,?,?,1)", [("Aarohi", "+91 98200 00001", "Nail art", ), ("Kavya", "+91 98200 00002", "Extensions"), ("Sana", "+91 98200 00003", "Manicure and pedicure")])
    names = ["Isha Patel", "Meera Shah", "Riya Mehta", "Diya Nair", "Anaya Rao", "Zoya Khan", "Tara Joshi", "Naina Iyer"]
    db.executemany("INSERT INTO clients (name, phone, email) VALUES (?,?,?)", [(n, f"+91 99000 {i:05d}", f"{n.split()[0].lower()}@example.com") for i, n in enumerate(names, 1)])

    def appt(day_offset, hour, client, service, tech, status, paid):
        start = (today + timedelta(days=day_offset)).replace(hour=hour).strftime("%Y-%m-%d %H:%M")
        s = db.execute("SELECT duration_min, price FROM services WHERE id = ?", (service,)).fetchone()
        db.execute("INSERT INTO appointments (client_id, service_id, technician_id, starts_at, duration_min, price, status, paid) VALUES (?,?,?,?,?,?,?,?)", (client, service, tech, start, s[0], s[1], status, paid))
    appt(-3, 11, 1, 2, 1, "Completed", 1); appt(-3, 14, 2, 3, 3, "Completed", 1); appt(-2, 12, 3, 4, 1, "Completed", 1); appt(-2, 15, 4, 5, 2, "Completed", 1)
    appt(-1, 11, 5, 1, 3, "Completed", 0); appt(-1, 13, 6, 2, 1, "No-show", 0); appt(0, 11, 7, 2, 1, "Booked", 0); appt(0, 13, 8, 3, 3, "Booked", 0)
    appt(0, 16, 1, 4, 1, "Booked", 0); appt(1, 12, 2, 5, 2, "Booked", 0); appt(2, 15, 3, 1, 3, "Booked", 0); appt(3, 11, 4, 6, 3, "Booked", 0)


SPEC["seed"] = seed


def create_app(config=None):
    return make_app(SPEC, config)

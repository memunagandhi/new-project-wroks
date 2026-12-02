"""Logistics chain manager: hubs, vehicles, drivers, shipments with an enforced status flow, event log and a public tracking page."""
import secrets
import time
from datetime import date, datetime

from flask import render_template_string, request

from bizkit import ActionError, create_app as make_app

ACTIVE = ("Created", "Picked up", "In transit", "Out for delivery")          # shipments that use a vehicle and driver
FLOW = {"pickup": ("Created", "Picked up"), "in_transit": ("Picked up", "In transit"), "out_for_delivery": ("In transit", "Out for delivery"),
        "deliver": ("Out for delivery", "Delivered")}
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _event(db, shipment_id, status, location="", note=""):
    db.execute("INSERT INTO events (shipment_id, at, location, status, note) VALUES (?,?,?,?,?)", (shipment_id, datetime.now().strftime("%Y-%m-%d %H:%M"), location, status, note))


def _release(db, vehicle_id, driver_id):
    """Free a vehicle or driver when it has no other active shipment."""
    for table, col, vid in (("vehicles", "vehicle_id", vehicle_id), ("drivers", "driver_id", driver_id)):
        if vid and not db.execute(f"SELECT 1 FROM shipments WHERE {col} = ? AND status IN ('Picked up','In transit','Out for delivery')", (vid,)).fetchone():
            db.execute(f"UPDATE {table} SET status = 'Available' WHERE id = ? AND status = 'On trip'", (vid,))


def validate_shipment(db, data, row_id):
    errors = {}
    if data["origin_hub_id"] == data["destination_hub_id"]:
        errors["destination_hub_id"] = "The destination must be a different hub from the origin."
    if data.get("vehicle_id"):
        v = db.execute("SELECT * FROM vehicles WHERE id = ?", (data["vehicle_id"],)).fetchone()
        if v["status"] == "Maintenance":
            errors["vehicle_id"] = "That vehicle is in maintenance."
        load = db.execute("SELECT COALESCE(SUM(weight_kg),0) FROM shipments WHERE vehicle_id = ? AND status IN ('Created','Picked up','In transit','Out for delivery') AND id != ?", (v["id"], row_id or 0)).fetchone()[0]
        if data["status"] in ACTIVE and load + data["weight_kg"] > v["capacity_kg"]:
            errors["vehicle_id"] = f"Over capacity: the vehicle carries {load:g} kg already and holds {v['capacity_kg']} kg."
    if data.get("driver_id"):
        d = db.execute("SELECT status FROM drivers WHERE id = ?", (data["driver_id"],)).fetchone()
        if d["status"] == "Off duty":
            errors["driver_id"] = "That driver is off duty."
    return errors


def after_shipment(db, row_id, data, is_new):
    if is_new:
        tn = ""
        while not tn or db.execute("SELECT 1 FROM shipments WHERE tracking_no = ?", (tn,)).fetchone():
            tn = "SHP-" + "".join(secrets.choice(ALPHABET) for _ in range(8))     # unguessable, so the public page does not leak other shipments
        db.execute("UPDATE shipments SET tracking_no = ? WHERE id = ?", (tn, row_id))
        loc = db.execute("SELECT name FROM hubs WHERE id = ?", (data["origin_hub_id"],)).fetchone()[0]
        _event(db, row_id, "Created", loc, "Shipment booked")


def _step(name):
    frm, to = FLOW[name]

    def fn(db, row, user, form):
        if row["status"] != frm:
            raise ActionError(f"This shipment is '{row['status']}'. It must be '{frm}' to do this step.")
        if name == "pickup":
            if not row["vehicle_id"] or not row["driver_id"]:
                raise ActionError("Assign a vehicle and a driver before pickup.")
            v = db.execute("SELECT status FROM vehicles WHERE id = ?", (row["vehicle_id"],)).fetchone()
            if v["status"] == "Maintenance":
                raise ActionError("The assigned vehicle is in maintenance.")
            db.execute("UPDATE vehicles SET status = 'On trip' WHERE id = ?", (row["vehicle_id"],))
            db.execute("UPDATE drivers SET status = 'On trip' WHERE id = ?", (row["driver_id"],))
        if name == "deliver":
            db.execute("UPDATE shipments SET status = ?, delivered_at = ? WHERE id = ?", (to, datetime.now().strftime("%Y-%m-%d %H:%M"), row["id"]))
            _release(db, row["vehicle_id"], row["driver_id"])
            where = db.execute("SELECT name FROM hubs WHERE id = ?", (row["destination_hub_id"],)).fetchone()[0]
        else:
            db.execute("UPDATE shipments SET status = ? WHERE id = ?", (to, row["id"]))
            where = db.execute("SELECT name FROM hubs WHERE id = ?", (row["origin_hub_id"] if name == "pickup" else row["destination_hub_id"],)).fetchone()[0]
        _event(db, row["id"], to, where if name != "in_transit" else "On the road", form.get("note", "").strip()[:200])
        return f"{row['tracking_no']}: {to}."
    return fn


def _exception(db, row, user, form):
    if row["status"] not in ACTIVE:
        raise ActionError("Only a shipment that is still moving can be put on hold.")
    reason = form.get("reason", "").strip()
    if not reason:
        raise ActionError("Give a reason for the exception.")
    db.execute("UPDATE shipments SET status = 'Exception' WHERE id = ?", (row["id"],))
    _release(db, row["vehicle_id"], row["driver_id"])
    _event(db, row["id"], "Exception", "", reason[:200])
    return f"{row['tracking_no']} put on hold: {reason[:60]}"


def _retry(db, row, user, form):
    if row["status"] != "Exception":
        raise ActionError("Only a shipment with an exception can be retried.")
    if not row["vehicle_id"] or not row["driver_id"]:
        raise ActionError("Assign a vehicle and a driver before retrying.")
    db.execute("UPDATE shipments SET status = 'In transit' WHERE id = ?", (row["id"],))
    db.execute("UPDATE vehicles SET status = 'On trip' WHERE id = ?", (row["vehicle_id"],))
    db.execute("UPDATE drivers SET status = 'On trip' WHERE id = ?", (row["driver_id"],))
    _event(db, row["id"], "In transit", "On the road", "Retry after exception")
    return f"{row['tracking_no']} is moving again."


def _return(db, row, user, form):
    if row["status"] != "Exception":
        raise ActionError("Only a shipment with an exception can be returned to the sender.")
    db.execute("UPDATE shipments SET status = 'Returned' WHERE id = ?", (row["id"],))
    _event(db, row["id"], "Returned", "", form.get("reason", "Returned to sender")[:200])
    return f"{row['tracking_no']} returned to sender."


TRACK_PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">
<title>Track a shipment</title><style>body{font:16px/1.6 system-ui,Arial,sans-serif;max-width:640px;margin:30px auto;padding:0 16px}input,button{font:inherit;padding:8px 10px}li{margin:6px 0}.err{color:#b42318}</style></head><body>
<h1>Track your shipment</h1>
<form method="get" action="{{ url }}"><label for="no">Tracking number</label> <input id="no" name="no" value="{{ no }}" maxlength="20" required> <button>Track</button></form>
{% if error %}<p class="err" role="alert">{{ error }}</p>{% endif %}
{% if s %}<h2>{{ s['tracking_no'] }}: {{ s['status'] }}</h2><p>From {{ s['origin'] }} to {{ s['destination'] }}{% if s['promised_by'] %}. Promised by {{ s['promised_by'] }}{% endif %}.</p>
<ol>{% for e in events %}<li><b>{{ e['status'] }}</b> · {{ e['at'] }}{% if e['location'] %} · {{ e['location'] }}{% endif %}</li>{% endfor %}</ol>{% endif %}
</body></html>"""
_track_hits = {}


def register(app, h):
    """Public tracking page: shows status and events only (no names, phone numbers or notes), rate-limited per IP."""
    @app.get("/track")
    def track():
        no = request.args.get("no", "").strip().upper()
        ip = request.headers.get("X-Forwarded-For", request.remote_addr or "local").split(",")[0].strip()
        now = time.time()
        hits = [t for t in _track_hits.get(ip, []) if now - t < 600]
        if no:
            if len(hits) >= 30:
                return render_template_string(TRACK_PAGE, no=no, s=None, events=[], error="Too many lookups. Please try again later.", url=request.path), 429
            hits.append(now)
            _track_hits[ip] = hits
        s, events, error = None, [], None
        if no:
            s = h["db"]().execute("""SELECT s.tracking_no, s.status, s.promised_by, o.name AS origin, d.name AS destination FROM shipments s
                                      JOIN hubs o ON o.id = s.origin_hub_id JOIN hubs d ON d.id = s.destination_hub_id WHERE s.tracking_no = ?""", (no,)).fetchone()
            if s:
                events = h["db"]().execute("SELECT status, at, location FROM events WHERE shipment_id = (SELECT id FROM shipments WHERE tracking_no = ?) ORDER BY id DESC", (no,)).fetchall()
            else:
                error = "We could not find that tracking number."
        return render_template_string(TRACK_PAGE, no=no, s=s, events=events, error=error, url=request.script_root + request.path)


HUB_FILTER = {"name": "hub_id"}
SPEC = {
    "name": "Logistics Manager", "slug": "logistics", "theme": "ocean", "icon": "🚚", "currency": "₹", "register": register,
    "menu": ["shipments", "events", "vehicles", "drivers", "hubs"],
    "entities": {
        "hubs": {"label": "Hubs", "singular": "Hub", "table": "hubs", "title": "name", "list": ["code", "name", "city", "type"], "search": ["code", "name", "city"], "filters": ["type"], "order": '"hubs".code',
                 "fields": [{"name": "code", "type": "text", "required": True, "unique": True, "max": 12}, {"name": "name", "type": "text", "required": True, "unique": True, "max": 80}, {"name": "city", "type": "text", "required": True, "max": 60},
                            {"name": "type", "type": "choice", "choices": ["Warehouse", "Sorting hub", "Delivery station"], "required": True}, {"name": "phone", "type": "phone"}]},
        "vehicles": {"label": "Vehicles", "singular": "Vehicle", "table": "vehicles", "title": "reg_no", "list": ["reg_no", "type", "capacity_kg", "status", "hub_id"], "search": ["reg_no"], "filters": ["status", "type"], "order": '"vehicles".reg_no',
                     "fields": [{"name": "reg_no", "label": "Registration number", "type": "text", "required": True, "unique": True, "max": 20}, {"name": "type", "type": "choice", "choices": ["Bike", "Van", "Truck"], "required": True},
                                {"name": "capacity_kg", "label": "Capacity (kg)", "type": "int", "required": True, "min": 1, "max": 40000}, {"name": "status", "type": "choice", "choices": ["Available", "On trip", "Maintenance"], "default": "Available", "required": True},
                                {"name": "hub_id", "label": "Home hub", "type": "fk", "to": "hubs", "show": "name"}]},
        "drivers": {"label": "Drivers", "singular": "Driver", "table": "drivers", "title": "name", "list": ["name", "phone", "licence_no", "status", "hub_id"], "search": ["name", "phone"], "filters": ["status"], "order": '"drivers".name',
                    "fields": [{"name": "name", "type": "text", "required": True, "max": 80}, {"name": "phone", "type": "phone", "required": True, "unique": True}, {"name": "licence_no", "label": "Licence number", "type": "text", "max": 30},
                               {"name": "status", "type": "choice", "choices": ["Available", "On trip", "Off duty"], "default": "Available", "required": True}, {"name": "hub_id", "label": "Home hub", "type": "fk", "to": "hubs", "show": "name"}]},
        "shipments": {"label": "Shipments", "singular": "Shipment", "table": "shipments", "title": "tracking_no", "validate": validate_shipment, "after_save": after_shipment, "order": '"shipments".id DESC',
                      "list": ["tracking_no", "origin_hub_id", "destination_hub_id", "weight_kg", "status", "promised_by", "vehicle_id"], "search": ["tracking_no", "receiver_name"], "filters": ["status"],
                      "fields": [{"name": "tracking_no", "type": "text", "unique": True, "hidden": True},
                                 {"name": "sender_name", "label": "Sender", "type": "text", "required": True, "max": 80}, {"name": "receiver_name", "label": "Receiver", "type": "text", "required": True, "max": 80},
                                 {"name": "receiver_phone", "label": "Receiver phone", "type": "phone", "required": True},
                                 {"name": "origin_hub_id", "label": "Origin hub", "type": "fk", "to": "hubs", "show": "name", "required": True}, {"name": "destination_hub_id", "label": "Destination hub", "type": "fk", "to": "hubs", "show": "name", "required": True},
                                 {"name": "weight_kg", "label": "Weight (kg)", "type": "money", "required": True, "min": 0.1, "max": 40000},
                                 {"name": "status", "type": "choice", "choices": ["Created", "Picked up", "In transit", "Out for delivery", "Delivered", "Exception", "Returned"], "default": "Created", "required": True, "readonly": True},
                                 {"name": "vehicle_id", "label": "Vehicle", "type": "fk", "to": "vehicles", "show": "reg_no"}, {"name": "driver_id", "label": "Driver", "type": "fk", "to": "drivers", "show": "name"},
                                 {"name": "promised_by", "label": "Promised by", "type": "date"}, {"name": "delivered_at", "type": "text", "hidden": True}, {"name": "notes", "type": "textarea", "max": 300}],
                      "actions": [{"name": "pickup", "label": "Pick up", "fn": _step("pickup"), "when": lambda r: r["status"] == "Created"},
                                  {"name": "in_transit", "label": "In transit", "fn": _step("in_transit"), "when": lambda r: r["status"] == "Picked up"},
                                  {"name": "out_for_delivery", "label": "Out for delivery", "fn": _step("out_for_delivery"), "when": lambda r: r["status"] == "In transit"},
                                  {"name": "deliver", "label": "Delivered", "fn": _step("deliver"), "when": lambda r: r["status"] == "Out for delivery"},
                                  {"name": "exception", "label": "Hold", "fn": _exception, "params": [{"name": "reason", "label": "Reason", "required": True}], "when": lambda r: r["status"] in ACTIVE},
                                  {"name": "retry", "label": "Retry", "fn": _retry, "when": lambda r: r["status"] == "Exception"},
                                  {"name": "return", "label": "Return to sender", "fn": _return, "when": lambda r: r["status"] == "Exception"}]},
        "events": {"label": "Tracking events", "singular": "Event", "table": "events", "title": "at", "list": ["at", "shipment_id", "status", "location", "note"], "search": ["location", "note"], "filters": ["status"], "order": '"events".id DESC',
                   "fields": [{"name": "shipment_id", "label": "Shipment", "type": "fk", "to": "shipments", "show": "tracking_no", "required": True}, {"name": "at", "type": "datetime", "default": "now", "required": True},
                              {"name": "location", "type": "text", "max": 80}, {"name": "status", "type": "choice", "choices": ["Created", "Picked up", "In transit", "Out for delivery", "Delivered", "Exception", "Returned"], "required": True}, {"name": "note", "type": "text", "max": 200}]},
    },
    "dashboard": {
        "cards": [
            {"label": "In transit", "sql": "SELECT COUNT(*) FROM shipments WHERE status IN ('Picked up','In transit')"},
            {"label": "Out for delivery", "sql": "SELECT COUNT(*) FROM shipments WHERE status = 'Out for delivery'"},
            {"label": "Delivered today", "sql": "SELECT COUNT(*) FROM shipments WHERE status = 'Delivered' AND date(delivered_at) = date('now','localtime')"},
            {"label": "Open exceptions", "sql": "SELECT COUNT(*) FROM shipments WHERE status = 'Exception'"},
            {"label": "Late shipments", "sql": "SELECT COUNT(*) FROM shipments WHERE promised_by < date('now','localtime') AND status NOT IN ('Delivered','Returned')"},
            {"label": "On-time delivery", "sql": "SELECT COALESCE(100.0 * SUM(date(delivered_at) <= promised_by) / NULLIF(COUNT(*),0), 0) FROM shipments WHERE status = 'Delivered' AND promised_by IS NOT NULL", "format": "percent"},
            {"label": "Vehicles available", "sql": "SELECT COUNT(*) FROM vehicles WHERE status = 'Available'"},
        ],
        "tables": [
            {"title": "Late shipments", "columns": ["Tracking", "Status", "Promised by", "Destination"], "sql": "SELECT s.tracking_no, s.status, s.promised_by, d.name FROM shipments s JOIN hubs d ON d.id=s.destination_hub_id WHERE s.promised_by < date('now','localtime') AND s.status NOT IN ('Delivered','Returned') ORDER BY s.promised_by"},
            {"title": "Exceptions", "columns": ["Tracking", "Reason", "Since"], "sql": "SELECT s.tracking_no, (SELECT note FROM events WHERE shipment_id=s.id AND status='Exception' ORDER BY id DESC LIMIT 1), (SELECT at FROM events WHERE shipment_id=s.id AND status='Exception' ORDER BY id DESC LIMIT 1) FROM shipments s WHERE s.status='Exception'"},
            {"title": "Active shipments by origin hub", "columns": ["Hub", "Shipments", "Total kg"], "sql": "SELECT h.name, COUNT(*), SUM(s.weight_kg) FROM shipments s JOIN hubs h ON h.id=s.origin_hub_id WHERE s.status IN ('Created','Picked up','In transit','Out for delivery') GROUP BY h.id ORDER BY COUNT(*) DESC"},
        ],
    },
}


def seed(db):
    from datetime import timedelta
    today = date.today()
    db.executemany("INSERT INTO hubs (code, name, city, type, phone) VALUES (?,?,?,?,?)", [("MUM-01", "Mumbai Central Warehouse", "Mumbai", "Warehouse", "+91 22 5550 0001"), ("PNQ-01", "Pune Sorting Hub", "Pune", "Sorting hub", "+91 20 5550 0002"), ("AMD-01", "Ahmedabad Delivery Station", "Ahmedabad", "Delivery station", "+91 79 5550 0003"), ("SRT-01", "Surat Delivery Station", "Surat", "Delivery station", "+91 261 555 0004")])
    db.executemany("INSERT INTO vehicles (reg_no, type, capacity_kg, status, hub_id) VALUES (?,?,?,?,?)", [("MH-01-AB-1001", "Truck", 8000, "Available", 1), ("MH-12-CD-2002", "Van", 1200, "Available", 2), ("GJ-01-EF-3003", "Van", 1000, "Maintenance", 3), ("GJ-05-GH-4004", "Bike", 40, "Available", 4)])
    db.executemany("INSERT INTO drivers (name, phone, licence_no, status, hub_id) VALUES (?,?,?,?,?)", [("Ramesh Yadav", "+91 98900 00001", "MH0120200001", "Available", 1), ("Sunil Pawar", "+91 98900 00002", "MH1220200002", "Available", 2), ("Imran Qureshi", "+91 98900 00003", "GJ0120200003", "Off duty", 3), ("Hitesh Desai", "+91 98900 00004", "GJ0520200004", "Available", 4)])
    rows = [("Asha Traders", "Bharat Stores", "+91 98000 10001", 1, 2, 900, "Created", 3, 1, 1), ("Nikhil Exports", "Jay Mart", "+91 98000 10002", 2, 3, 300, "Created", -2, 2, 2),
            ("Sapna Boutique", "Style Hub", "+91 98000 10003", 1, 4, 25, "Created", 1, 4, 4)]
    for s, r, ph, o, d, w, st, promise, veh, drv in rows:
        cur = db.execute("INSERT INTO shipments (sender_name, receiver_name, receiver_phone, origin_hub_id, destination_hub_id, weight_kg, status, promised_by, vehicle_id, driver_id) VALUES (?,?,?,?,?,?,?,?,?,?)",
                         (s, r, ph, o, d, w, st, (today + timedelta(days=promise)).isoformat(), veh, drv))
        after_shipment(db, cur.lastrowid, {"origin_hub_id": o}, True)
    # one delivered shipment and one exception, with their events
    cur = db.execute("INSERT INTO shipments (sender_name, receiver_name, receiver_phone, origin_hub_id, destination_hub_id, weight_kg, status, promised_by, delivered_at) VALUES ('Dev Foods','Metro Cash','+91 98000 10004',1,3,450,'Delivered',?,?)",
                     (today.isoformat(), datetime.now().strftime("%Y-%m-%d %H:%M")))
    after_shipment(db, cur.lastrowid, {"origin_hub_id": 1}, True); _event(db, cur.lastrowid, "Delivered", "Ahmedabad Delivery Station")
    cur = db.execute("INSERT INTO shipments (sender_name, receiver_name, receiver_phone, origin_hub_id, destination_hub_id, weight_kg, status, promised_by) VALUES ('Kiran Auto','Raj Garage','+91 98000 10005',2,1,200,'Exception',?)", ((today - timedelta(days=1)).isoformat(),))
    after_shipment(db, cur.lastrowid, {"origin_hub_id": 2}, True); _event(db, cur.lastrowid, "Exception", "Pune Sorting Hub", "Receiver not available")


SPEC["seed"] = seed


def create_app(config=None):
    return make_app(SPEC, config)

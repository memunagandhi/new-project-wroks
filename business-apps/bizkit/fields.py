"""Field types: parsing, validation and SQL column types for the spec-driven apps."""
import re
from datetime import date, datetime

EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PHONE = re.compile(r"^\+?[0-9][0-9 \-]{6,18}$")

SQL_TYPES = {"text": "TEXT", "textarea": "TEXT", "email": "TEXT", "phone": "TEXT", "choice": "TEXT", "date": "TEXT", "datetime": "TEXT",
             "int": "INTEGER", "bool": "INTEGER", "fk": "INTEGER", "money": "REAL", "float": "REAL"}


def today():
    return date.today().isoformat()


def default_of(f):
    d = f.get("default")
    if d == "today":
        return today()
    if d == "now":
        return datetime.now().strftime("%Y-%m-%dT%H:%M")
    return d() if callable(d) else d


def parse(f, raw, options=None):
    """Return (value, error). `raw` is the submitted string (or None). Empty optional values become None."""
    t, label = f["type"], f.get("label") or f["name"].replace("_", " ").capitalize()
    raw = raw.strip() if isinstance(raw, str) else raw
    empty = raw is None or raw == ""
    if t == "bool":
        return (1 if raw in ("1", "on", "true", "yes") else 0), None
    if empty:
        if f.get("required"):
            return None, f"{label} is required."
        return None, None
    if t in ("text", "textarea"):
        mx = f.get("max", 2000 if t == "textarea" else 200)
        if len(raw) > mx:
            return None, f"{label} must be at most {mx} characters."
        if f.get("min") and len(raw) < f["min"]:
            return None, f"{label} must be at least {f['min']} characters."
        return raw, None
    if t == "email":
        return (raw.lower(), None) if EMAIL.match(raw) and len(raw) <= 120 else (None, f"{label} must be a valid email address.")
    if t == "phone":
        return (raw, None) if PHONE.match(raw) else (None, f"{label} must be a valid phone number.")
    if t == "choice":
        return (raw, None) if raw in f["choices"] else (None, f"{label} must be one of: {', '.join(f['choices'])}.")
    if t == "date":
        try:
            return datetime.strptime(raw, "%Y-%m-%d").date().isoformat(), None
        except ValueError:
            return None, f"{label} must be a date (YYYY-MM-DD)."
    if t == "datetime":
        for fmt in ("%Y-%m-%dT%H:%M", "%Y-%m-%d %H:%M"):
            try:
                return datetime.strptime(raw, fmt).strftime("%Y-%m-%d %H:%M"), None
            except ValueError:
                pass
        return None, f"{label} must be a date and time."
    if t in ("int", "money", "float", "fk"):
        try:
            v = int(raw) if t in ("int", "fk") else round(float(raw), 2)
        except ValueError:
            return None, f"{label} must be a number."
        if t == "money" and v != v:
            return None, f"{label} must be a number."
        if "min" in f and v < f["min"]:
            return None, f"{label} must be at least {f['min']}."
        if "max" in f and v > f["max"]:
            return None, f"{label} must be at most {f['max']}."
        if t == "fk" and options is not None and v not in options:
            return None, f"{label} refers to a record that does not exist."
        return v, None
    return raw, None


def input_type(f):
    return {"date": "date", "datetime": "datetime-local", "int": "number", "money": "number", "float": "number", "email": "email", "phone": "tel"}.get(f["type"], "text")

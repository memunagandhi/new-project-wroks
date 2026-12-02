"""Ads Analytics: one place to analyse paid campaigns on Facebook, Instagram, Google and LinkedIn.

HOW DATA GETS IN: people upload the CSV report they download from each ad platform (Ads Manager, Google Ads, Campaign Manager), or type daily results by hand.
THIS APP DOES NOT CONNECT TO THE PLATFORMS LIVE. Live reporting needs each platform's API access and approval (keys, tokens, app review) that this project does not have.
Column names in the platforms' exports change over time, so the importer matches common names and tells you exactly which column it could not find.

Formulas (all computed from the rows you hold, never estimated):
  CTR = clicks / impressions        CPC = spend / clicks        Cost per conversion = spend / conversions        ROAS = revenue / spend
A ratio with a zero denominator is shown as empty or 0, never invented. Conversions and revenue are whatever the platform (or you) recorded; this app cannot check them.
"""
import csv
import io
import random
import re
from datetime import date, timedelta

from bizkit import create_app as make_app

PLATFORMS = ["Facebook", "Instagram", "Google", "LinkedIn"]
OBJECTIVES = ["Awareness", "Traffic", "Leads", "Sales"]
MAX_UPLOAD, MAX_ROWS = 2 * 1024 * 1024, 5000
ATTENTION_MIN_SPEND = 1000            # rupees spent in 14 days before a campaign can be flagged
CPA_RISE_PCT = 50                     # flag when cost per conversion rose by more than this vs the previous 14 days

# Header aliases, compared after lower-casing and removing everything except letters and digits.
ALIASES = {
    "platform": {"platform", "network", "channel"},
    "campaign": {"campaign", "campaignname", "campaigntitle"},
    "day": {"day", "date", "reportingstarts", "startdate", "startdateinutc", "datestart"},
    "impressions": {"impressions", "impr", "impression"},
    "clicks": {"clicks", "linkclicks", "clicksall", "clicksalldevices"},
    "spend": {"spend", "cost", "amountspent", "amountspentinr", "totalspent", "costinr"},
    "conversions": {"conversions", "results", "conv", "leads", "purchases"},
    "revenue": {"revenue", "conversionvalue", "convvalue", "purchaseconversionvalue", "websitepurchaseconversionvalue", "allconversionvalue"},
}
REQUIRED = ["campaign", "day", "impressions", "clicks", "spend"]


def _key(h):
    return re.sub(r"[^a-z0-9]", "", (h or "").lower())


def _num(raw, kind):
    """Parse '₹1,234.50', 'INR 12', '1 234' ... returns int or float, or raises ValueError."""
    s = re.sub(r"[₹$€£,\s]|INR|USD", "", str(raw or "").strip(), flags=re.I)
    if s == "" or s == "--":
        return 0 if kind == "int" else 0.0
    v = float(s)
    if v < 0 or v != v or v in (float("inf"),):
        raise ValueError("negative or invalid")
    if kind == "int":
        if v != int(v):
            raise ValueError("must be a whole number")
        return int(v)
    return round(v, 2)


def parse_report(text, default_platform):
    """Validate a whole CSV. Returns (rows, errors). If errors is not empty, nothing should be saved."""
    errors, rows = [], []
    try:
        dialect = csv.Sniffer().sniff(text[:2000], delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    reader = csv.reader(io.StringIO(text), dialect)
    try:
        header = next(reader)
    except StopIteration:
        return [], ["The file is empty."]
    cols = {}
    for i, h in enumerate(header):
        for name, alias in ALIASES.items():
            if _key(h) in alias and name not in cols:
                cols[name] = i
    missing = [n for n in REQUIRED if n not in cols]
    if missing:
        return [], [f"Could not find a column for: {', '.join(missing)}. Columns in your file: {', '.join(h for h in header if h) or '(none)'}."]
    if "platform" not in cols and default_platform not in PLATFORMS:
        return [], ["Choose which platform this report is from."]
    today = date.today()
    for n, rec in enumerate(reader, start=2):
        if not any(c.strip() for c in rec):
            continue
        if len(rows) >= MAX_ROWS:
            errors.append(f"More than {MAX_ROWS} rows. Split the file.")
            break
        get = lambda k: rec[cols[k]].strip() if k in cols and cols[k] < len(rec) else ""
        problems = []
        platform = get("platform").title() or default_platform
        if platform not in PLATFORMS:
            problems.append(f"platform '{platform}' is not one of {', '.join(PLATFORMS)}")
        name = get("campaign")
        if not 1 <= len(name) <= 120:
            problems.append("campaign name is missing or too long")
        try:
            day = date.fromisoformat(get("day")[:10])
            if day > today:
                problems.append("date is in the future")
        except ValueError:
            day = None
            problems.append("date must look like 2026-11-28")
        vals = {}
        for k, kind in (("impressions", "int"), ("clicks", "int"), ("conversions", "int"), ("spend", "money"), ("revenue", "money")):
            try:
                vals[k] = _num(get(k), kind)
            except ValueError as e:
                problems.append(f"{k}: {e}")
        if not problems and vals["clicks"] > vals["impressions"]:
            problems.append("clicks are higher than impressions")
        if problems:
            errors.append(f"Row {n}: " + "; ".join(problems))
        else:
            rows.append({"platform": platform, "campaign": name, "day": day.isoformat(), **vals})
    if not rows and not errors:
        errors.append("The file has a header but no data rows.")
    return rows, errors


def save_rows(db, rows):
    """Upsert: the same campaign and day replaces the old numbers, so importing an overlapping report twice never doubles anything."""
    created = updated = added = 0
    ids = {}
    for r in rows:
        key = (r["platform"], r["campaign"].lower())
        if key not in ids:
            row = db.execute("SELECT id FROM campaigns WHERE platform = ? AND lower(name) = lower(?)", (r["platform"], r["campaign"])).fetchone()
            if row:
                ids[key] = row[0]
            else:
                ids[key] = db.execute("INSERT INTO campaigns (platform, name, objective, status, start_date) VALUES (?,?,?,?,?)", (r["platform"], r["campaign"], "Traffic", "Active", r["day"])).lastrowid
                created += 1
        cid = ids[key]
        old = db.execute("SELECT id FROM daily_stats WHERE campaign_id = ? AND day = ?", (cid, r["day"])).fetchone()
        if old:
            db.execute("UPDATE daily_stats SET impressions=?, clicks=?, spend=?, conversions=?, revenue=? WHERE id = ?", (r["impressions"], r["clicks"], r["spend"], r["conversions"], r["revenue"], old[0]))
            updated += 1
        else:
            db.execute("INSERT INTO daily_stats (campaign_id, day, impressions, clicks, spend, conversions, revenue) VALUES (?,?,?,?,?,?,?)", (cid, r["day"], r["impressions"], r["clicks"], r["spend"], r["conversions"], r["revenue"]))
            added += 1
    return created, added, updated


# ---------------------------------------------------------------- validation
def validate_campaign(db, data, row_id):
    errors = {}
    if db.execute("SELECT 1 FROM campaigns WHERE platform = ? AND lower(name) = lower(?) AND id != ?", (data["platform"], data["name"], row_id or 0)).fetchone():
        errors["name"] = "This platform already has a campaign with that name."
    if data.get("end_date") and data.get("start_date") and data["end_date"] < data["start_date"]:
        errors["end_date"] = "The end date cannot be before the start date."
    return errors


def validate_stat(db, data, row_id):
    errors = {}
    if data["clicks"] > data["impressions"]:
        errors["clicks"] = "Clicks cannot be higher than impressions."
    if data["day"] > date.today().isoformat():
        errors["day"] = "The date cannot be in the future."
    if db.execute("SELECT 1 FROM daily_stats WHERE campaign_id = ? AND day = ? AND id != ?", (data["campaign_id"], data["day"], row_id or 0)).fetchone():
        errors["day"] = "This campaign already has results for that day. Edit that row instead."
    return errors


# ---------------------------------------------------------------- import page
def register(app, h):
    from flask import flash, redirect, render_template, request, url_for

    @app.route("/import", methods=["GET", "POST"], endpoint="import_data")
    @h["login_required"]()
    def import_data():
        errors, summary = [], None
        if request.method == "POST":
            f = request.files.get("report")
            platform = request.form.get("platform", "")
            if not f or not f.filename:
                errors = ["Choose a CSV file."]
            else:
                raw = f.read(MAX_UPLOAD + 1)
                if len(raw) > MAX_UPLOAD:
                    errors = ["The file is larger than 2 MB. Split it into smaller files."]
                elif not raw.strip():
                    errors = ["The file is empty."]
                else:
                    try:
                        text = raw.decode("utf-8-sig")
                    except UnicodeDecodeError:
                        try:
                            text = raw.decode("utf-16") if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else raw.decode("cp1252")
                        except UnicodeDecodeError:
                            text, errors = "", ["The file is not readable text. Export it as CSV."]
                    if text:
                        rows, errors = parse_report(text, platform)
                        if not errors:
                            created, added, updated = save_rows(h["db"](), rows)
                            h["audit"]("import", "daily_stats", None, f"{len(rows)} rows from {f.filename[:60]}")
                            h["db"]().commit()
                            summary = f"Imported {len(rows)} row(s): {added} new, {updated} replaced, {created} new campaign(s) created."
                            flash(summary, "ok")
                            return redirect(url_for("dashboard"))
        return render_template("ads_import.html", errors=errors[:12], more=max(0, len(errors) - 12), platforms=PLATFORMS, chosen=request.form.get("platform", "")), (400 if errors else 200)

    @app.get("/import/template.csv", endpoint="import_template")
    @h["login_required"]()
    def template():
        from flask import Response
        body = "platform,campaign,date,impressions,clicks,spend,conversions,revenue\nGoogle,Brand search,2026-11-01,1200,60,540.50,4,3200\n"
        return Response(body, mimetype="text/csv", headers={"Content-Disposition": 'attachment; filename="ads-template.csv"'})


# ---------------------------------------------------------------- dashboard SQL (all windows count back from today)
W30 = "d.day >= date('now','localtime','-29 days')"
RATIOS = """ROUND(SUM(d.spend),2) AS Spend, SUM(d.impressions) AS Impressions, SUM(d.clicks) AS Clicks,
  COALESCE(ROUND(100.0*SUM(d.clicks)/NULLIF(SUM(d.impressions),0),2),0) AS "CTR %",
  COALESCE(ROUND(SUM(d.spend)/NULLIF(SUM(d.clicks),0),2),0) AS CPC,
  SUM(d.conversions) AS Conversions, COALESCE(ROUND(SUM(d.spend)/NULLIF(SUM(d.conversions),0),2),0) AS "Cost per conversion",
  ROUND(SUM(d.revenue),2) AS Revenue, COALESCE(ROUND(SUM(d.revenue)/NULLIF(SUM(d.spend),0),2),0) AS ROAS"""
TOTAL = lambda expr: f"SELECT COALESCE({expr},0) FROM daily_stats d WHERE {W30}"
D14, D28 = "date('now','localtime','-13 days')", "date('now','localtime','-27 days')"

ATTENTION_SQL = f"""
WITH w AS (SELECT campaign_id,
  SUM(CASE WHEN day >= {D14} THEN spend ELSE 0 END) s1, SUM(CASE WHEN day >= {D14} THEN conversions ELSE 0 END) c1,
  SUM(CASE WHEN day < {D14} AND day >= {D28} THEN spend ELSE 0 END) s0, SUM(CASE WHEN day < {D14} AND day >= {D28} THEN conversions ELSE 0 END) c0
  FROM daily_stats GROUP BY campaign_id)
SELECT c.platform AS Platform, c.name AS Campaign, 'Spent ' || CAST(ROUND(w.s1) AS INTEGER) || ' in 14 days with no conversions' AS Issue
  FROM w JOIN campaigns c ON c.id = w.campaign_id WHERE c.status = 'Active' AND w.s1 >= {ATTENTION_MIN_SPEND} AND w.c1 = 0
UNION ALL
SELECT c.platform, c.name, 'Cost per conversion up ' || CAST(ROUND(100.0 * ((w.s1 / w.c1) / (w.s0 / w.c0) - 1)) AS INTEGER) || '% vs the previous 14 days'
  FROM w JOIN campaigns c ON c.id = w.campaign_id WHERE c.status = 'Active' AND w.c1 > 0 AND w.c0 > 0 AND w.s0 >= {ATTENTION_MIN_SPEND} AND (w.s1 / w.c1) > (1 + {CPA_RISE_PCT} / 100.0) * (w.s0 / w.c0)
ORDER BY 1, 2"""

WEEK_SQL = """SELECT c.platform AS Platform,
  ROUND(SUM(CASE WHEN d.day >= date('now','localtime','-6 days') THEN d.spend ELSE 0 END),2) AS "Last 7 days",
  ROUND(SUM(CASE WHEN d.day < date('now','localtime','-6 days') AND d.day >= date('now','localtime','-13 days') THEN d.spend ELSE 0 END),2) AS "Previous 7 days",
  COALESCE(CAST(CAST(ROUND(100.0 * (SUM(CASE WHEN d.day >= date('now','localtime','-6 days') THEN d.spend ELSE 0 END) /
    NULLIF(SUM(CASE WHEN d.day < date('now','localtime','-6 days') AND d.day >= date('now','localtime','-13 days') THEN d.spend ELSE 0 END),0) - 1)) AS INTEGER) AS TEXT) || '%', 'n/a') AS Change
  FROM campaigns c JOIN daily_stats d ON d.campaign_id = c.id WHERE d.day >= date('now','localtime','-13 days') GROUP BY c.platform ORDER BY c.platform"""

SPEC = {
    "name": "Ads Analytics", "slug": "ads", "theme": "teal", "icon": "📊", "currency": "₹", "register": register,
    "max_upload": MAX_UPLOAD + 64 * 1024, "menu": ["campaigns", "daily_stats"], "nav_extra": [{"label": "Import report", "endpoint": "import_data"}],
    "extra_sql": ["CREATE UNIQUE INDEX IF NOT EXISTS ux_stats_day ON daily_stats(campaign_id, day)"],
    "entities": {
        "campaigns": {"label": "Campaigns", "singular": "Campaign", "table": "campaigns", "title": "name", "validate": validate_campaign, "order": '"campaigns".platform, "campaigns".name',
                      "list": ["platform", "name", "objective", "status", "daily_budget", "start_date"], "search": ["name"], "filters": ["platform", "status", "objective"],
                      "fields": [{"name": "platform", "type": "choice", "choices": PLATFORMS, "required": True}, {"name": "name", "label": "Campaign name", "type": "text", "required": True, "max": 120},
                                 {"name": "objective", "type": "choice", "choices": OBJECTIVES, "default": "Leads", "required": True}, {"name": "status", "type": "choice", "choices": ["Active", "Paused", "Ended"], "default": "Active", "required": True},
                                 {"name": "daily_budget", "label": "Daily budget", "type": "money", "min": 0}, {"name": "start_date", "label": "Start date", "type": "date"}, {"name": "end_date", "label": "End date", "type": "date"},
                                 {"name": "notes", "type": "textarea", "max": 500}]},
        "daily_stats": {"label": "Daily results", "singular": "Daily result", "table": "daily_stats", "title": "day", "validate": validate_stat, "order": '"daily_stats".day DESC, "daily_stats".id DESC',
                        "list": ["day", "campaign_id", "impressions", "clicks", "spend", "conversions", "revenue"], "filters": ["campaign_id"],
                        "fields": [{"name": "campaign_id", "label": "Campaign", "type": "fk", "to": "campaigns", "show": "name", "required": True}, {"name": "day", "label": "Date", "type": "date", "default": "today", "required": True},
                                   {"name": "impressions", "type": "int", "required": True, "min": 0}, {"name": "clicks", "type": "int", "required": True, "min": 0}, {"name": "spend", "type": "money", "required": True, "min": 0},
                                   {"name": "conversions", "type": "int", "min": 0, "default": 0}, {"name": "revenue", "type": "money", "min": 0, "default": 0, "label": "Revenue (conversion value)"}]},
    },
    "dashboard": {
        "charts": [
            {"title": "Daily spend by platform (last 30 days)", "kind": "line", "format": "money", "series_order": PLATFORMS,
             "sql": f"SELECT d.day, c.platform, ROUND(SUM(d.spend),2) FROM daily_stats d JOIN campaigns c ON c.id = d.campaign_id WHERE {W30} GROUP BY d.day, c.platform ORDER BY d.day"},
            {"title": "Spend by platform", "kind": "bars", "format": "money", "series_order": PLATFORMS,
             "sql": f"SELECT c.platform, ROUND(SUM(d.spend),2) FROM daily_stats d JOIN campaigns c ON c.id = d.campaign_id WHERE {W30} GROUP BY c.platform ORDER BY SUM(d.spend) DESC"},
            {"title": "Click-through rate by platform", "kind": "bars", "format": "pct", "series_order": PLATFORMS, "note": "Higher is not always better: compare within a platform over time, since typical rates differ a lot between platforms.",
             "sql": f"SELECT c.platform, 100.0*SUM(d.clicks)/NULLIF(SUM(d.impressions),0) FROM daily_stats d JOIN campaigns c ON c.id = d.campaign_id WHERE {W30} GROUP BY c.platform ORDER BY c.platform"},
            {"title": "Cost per conversion by platform", "kind": "bars", "format": "money", "series_order": PLATFORMS, "none_text": "no conversions", "note": "Lower is better. A platform with no recorded conversions has no cost per conversion.",
             "sql": f"SELECT c.platform, SUM(d.spend)/NULLIF(SUM(d.conversions),0) FROM daily_stats d JOIN campaigns c ON c.id = d.campaign_id WHERE {W30} GROUP BY c.platform ORDER BY c.platform"},
        ],
        "cards": [
            {"label": "Spend (30 days)", "format": "money", "sql": TOTAL("SUM(d.spend)")},
            {"label": "Impressions (30 days)", "sql": TOTAL("SUM(d.impressions)")},
            {"label": "Clicks (30 days)", "sql": TOTAL("SUM(d.clicks)")},
            {"label": "CTR", "hint": "clicks / impressions", "sql": f"SELECT printf('%.2f%%', COALESCE(100.0*SUM(d.clicks)/NULLIF(SUM(d.impressions),0),0)) FROM daily_stats d WHERE {W30}"},
            {"label": "Cost per click", "format": "money", "hint": "spend / clicks", "sql": TOTAL("SUM(d.spend)/NULLIF(SUM(d.clicks),0)")},
            {"label": "Conversions (30 days)", "hint": "as recorded by the platforms", "sql": TOTAL("SUM(d.conversions)")},
            {"label": "Cost per conversion", "format": "money", "hint": "spend / conversions", "sql": TOTAL("SUM(d.spend)/NULLIF(SUM(d.conversions),0)")},
            {"label": "ROAS", "hint": "revenue / spend", "sql": f"SELECT printf('%.2fx', COALESCE(SUM(d.revenue)/NULLIF(SUM(d.spend),0),0)) FROM daily_stats d WHERE {W30}"},
        ],
        "tables": [
            {"title": "By platform (last 30 days)", "money": ["Spend", "CPC", "Cost per conversion", "Revenue"], "sql": f"SELECT c.platform AS Platform, {RATIOS} FROM campaigns c JOIN daily_stats d ON d.campaign_id = c.id WHERE {W30} GROUP BY c.platform ORDER BY SUM(d.spend) DESC"},
            {"title": "Spend: last 7 days vs previous 7 days", "money": ["Last 7 days", "Previous 7 days"], "sql": WEEK_SQL},
            {"title": "Campaigns ranked by ROAS (last 30 days)", "money": ["Spend", "CPC", "Cost per conversion", "Revenue"],
             "sql": f"SELECT c.platform AS Platform, c.name AS Campaign, c.status AS Status, {RATIOS} FROM campaigns c JOIN daily_stats d ON d.campaign_id = c.id WHERE {W30} GROUP BY c.id ORDER BY COALESCE(SUM(d.revenue)/NULLIF(SUM(d.spend),0),0) DESC, SUM(d.spend) DESC"},
            {"title": f"Needs attention (active campaigns, last 14 days; flagged above {ATTENTION_MIN_SPEND} spent)", "sql": ATTENTION_SQL},
        ],
    },
}


def seed(db):
    """Fictional sample data for 30 days. Not real campaigns. Numbers are random but reproducible."""
    rnd = random.Random(11)
    plan = [("Facebook", "Diwali offer: lead form", "Leads", 900, 0.012, 0.09), ("Facebook", "Retargeting: site visitors", "Sales", 600, 0.02, 0.06), ("Instagram", "Reels: new collection", "Awareness", 700, 0.009, 0.015),
            ("Instagram", "Stories: festive sale", "Sales", 800, 0.014, 0.05), ("Google", "Brand search", "Sales", 500, 0.05, 0.05), ("Google", "Generic search: dealers", "Leads", 1200, 0.03, 0.03),
            ("Google", "Display remarketing", "Traffic", 400, 0.006, 0.0), ("LinkedIn", "Decision makers: demo request", "Leads", 1500, 0.006, 0.03), ("LinkedIn", "Content: whitepaper", "Traffic", 900, 0.005, 0.02)]
    today = date.today()
    for platform, name, obj, budget, ctr, cvr in plan:
        cid = db.execute("INSERT INTO campaigns (platform, name, objective, status, daily_budget, start_date) VALUES (?,?,?,?,?,?)", (platform, name, obj, "Active", budget, (today - timedelta(days=45)).isoformat())).lastrowid
        for back in range(30):
            day = today - timedelta(days=back)
            spend = round(budget * rnd.uniform(0.7, 1.05), 2)
            cpm = {"Facebook": 120, "Instagram": 110, "Google": 90, "LinkedIn": 480}[platform] * rnd.uniform(0.85, 1.15)
            impressions = int(spend / cpm * 1000)
            clicks = min(impressions, int(impressions * ctr * rnd.uniform(0.8, 1.2)))
            conversions = sum(rnd.random() < cvr for _ in range(clicks))      # each click converts with probability cvr
            if name.startswith("Display") and back < 14:
                conversions = 0                                   # one campaign spends without converting, so the "needs attention" table has something to show
            revenue = round(conversions * rnd.uniform(700, 1400), 2) if obj == "Sales" else 0
            db.execute("INSERT INTO daily_stats (campaign_id, day, impressions, clicks, spend, conversions, revenue) VALUES (?,?,?,?,?,?,?)", (cid, day.isoformat(), impressions, clicks, spend, conversions, revenue))


SPEC["seed"] = seed


def create_app(config=None):
    return make_app(SPEC, config)

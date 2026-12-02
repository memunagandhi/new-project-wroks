"""One web server for all seven apps.

  /          a small page that links to each app (no data on it)
  /nails  /gym  /logistics  /school  /saas  /studio  /leads      each app, with its own sign-in, cookie and database file

Production:  gunicorn wsgi:application
Local:       python run.py            (all apps)   or   python run.py gym    (one app)
Environment: ADMIN_PASSWORD (10+ characters), SECRET_KEY (24+ characters), optional DATA_DIR, SEED_DEMO=1, ENABLED_APPS=gym,school
"""
import importlib
import os

from flask import Flask, render_template_string
from werkzeug.middleware.dispatcher import DispatcherMiddleware

APPS = {
    "nails": ("Nail Art Parlour", "apps.nail_parlour", "Appointments with no double booking, services, technicians and daily revenue."),
    "gym": ("Gym Manager", "apps.gym", "Members, plans, payments that renew memberships, check-ins and expiries."),
    "logistics": ("Logistics Manager", "apps.logistics", "Shipments with an enforced status flow, vehicles, drivers, hubs and public tracking."),
    "school": ("School Manager", "apps.school", "Students, attendance, marks, report cards and fees."),
    "saas": ("SaaS Admin", "apps.saas_admin", "Customers, plans, subscriptions, invoices, MRR and churn."),
    "studio": ("Studio CRM", "apps.studio", "Fitness studio staff portal: enquiries, members, plans, payments and attendance."),
    "leads": ("Property Lead Inbox", "apps.property_leads", "Lead stages, next actions, follow-ups and a public enquiry form."),
}
PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Business apps</title>
<style>body{font:16px/1.6 system-ui,Arial,sans-serif;max-width:720px;margin:40px auto;padding:0 16px}li{margin:12px 0}small{color:#667}</style></head><body>
<h1>Business apps</h1><p>Choose an app and sign in.</p><ul>{% for path, title, text in apps %}<li><a href="/{{ path }}/"><b>{{ title }}</b></a><br><small>{{ text }}</small></li>{% endfor %}</ul></body></html>"""


def create_site(data_dir=None, config=None):
    data_dir = data_dir or os.environ.get("DATA_DIR") or os.path.join(os.getcwd(), "data")
    os.makedirs(data_dir, exist_ok=True)
    enabled = [a.strip() for a in os.environ.get("ENABLED_APPS", ",".join(APPS)).split(",") if a.strip() in APPS]
    portal = Flask("portal")

    @portal.get("/")
    def index():
        resp = render_template_string(PAGE, apps=[(p, APPS[p][0], APPS[p][2]) for p in enabled])
        return resp, 200, {"X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store"}

    @portal.get("/healthz")
    def healthz():
        return "ok"

    mounts = {}
    for path in enabled:
        module = importlib.import_module(APPS[path][1])
        cfg = dict(config or {})
        cfg["DATABASE_PATH"] = os.path.join(data_dir, f"{module.SPEC['slug']}.db")
        mounts["/" + path] = module.create_app(cfg)
    return DispatcherMiddleware(portal, mounts)


application = None
if os.environ.get("ADMIN_PASSWORD") and os.environ.get("SECRET_KEY"):     # created on import only when configured (gunicorn wsgi:application)
    application = create_site()

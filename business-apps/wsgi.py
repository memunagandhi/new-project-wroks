"""One web server for all eight apps.

  /          a small page that links to each app (no data on it)
  /nails  /gym  /logistics  /school  /saas  /studio  /leads  /ads      each app, with its own sign-in, cookie and database file

Production:  gunicorn wsgi:application
Local:       python run.py            (all apps)   or   python run.py gym    (one app)
Environment: ADMIN_PASSWORD (10+ characters), SECRET_KEY (24+ characters), optional DATA_DIR, SEED_DEMO=1, ENABLED_APPS=gym,school
"""
import importlib
import os

from flask import Flask, render_template_string
from werkzeug.middleware.dispatcher import DispatcherMiddleware

APPS = {  # path: (title, module, description, icon, accent colour for the marketplace card)
    "nails": ("Nail Art Parlour", "apps.nail_parlour", "Appointments with no double booking, services, technicians and daily revenue.", "💅", "#b0155f"),
    "gym": ("Gym Manager", "apps.gym", "Members, plans, payments that renew memberships, check-ins and expiries.", "🏋️", "#c2410c"),
    "logistics": ("Logistics Manager", "apps.logistics", "Shipments with an enforced status flow, vehicles, drivers, hubs and public tracking.", "🚚", "#0b5cad"),
    "school": ("School Manager", "apps.school", "Students, attendance, marks, report cards and fees.", "🎓", "#1d6b46"),
    "saas": ("SaaS Admin", "apps.saas_admin", "Customers, plans, subscriptions, invoices, MRR and churn.", "☁️", "#6d3fd6"),
    "studio": ("Studio CRM", "apps.studio", "Fitness studio staff portal: enquiries, members, plans, payments and attendance.", "🧘", "#c8323f"),
    "ads": ("Ads Analytics", "apps.ads", "Facebook, Instagram, Google and LinkedIn campaigns: import reports, see spend, CTR, cost per conversion and ROAS.", "📊", "#0f766e"),
    "leads": ("Property Lead Inbox", "apps.property_leads", "Lead stages, next actions, follow-ups and a public enquiry form.", "🏠", "#1e3a8a"),
}
PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Business app marketplace</title>
<style>
:root{--bg:#f6f7fb;--card:#fff;--ink:#1c2230;--mute:#59647a;--line:#e1e5ee}
@media(prefers-color-scheme:dark){:root{--bg:#0f131b;--card:#181e2a;--ink:#eaeef6;--mute:#a9b3c7;--line:#2a3347}}
*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,Segoe UI,Arial,sans-serif;background:var(--bg);color:var(--ink)}
header{padding:44px 20px 24px;text-align:center}h1{margin:0 0 6px;font-size:clamp(1.6rem,4vw,2.4rem)}header p{margin:0 auto;max-width:560px;color:var(--mute)}
main{max-width:1060px;margin:0 auto;padding:8px 18px 48px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:18px}
.app{--c:#555;background:var(--card);border:1px solid var(--line);border-top:6px solid var(--c);border-radius:18px;padding:20px;display:flex;flex-direction:column;gap:8px;box-shadow:0 8px 22px rgba(0,0,0,.07);transition:transform .15s}
.app:hover{transform:translateY(-3px)}.ic{font-size:2rem;width:56px;height:56px;display:grid;place-items:center;border-radius:16px;background:color-mix(in srgb,var(--c) 14%,transparent)}
.app h2{margin:4px 0 0;font-size:1.15rem}.app p{margin:0;color:var(--mute);flex:1}.open{align-self:flex-start;margin-top:6px;background:var(--c);color:#fff;text-decoration:none;font-weight:700;padding:9px 18px;border-radius:99px}
.open:focus-visible{outline:3px solid #1d6fd8;outline-offset:3px}footer{text-align:center;color:var(--mute);font-size:.9rem;padding:0 16px 32px}
@media(prefers-reduced-motion:reduce){.app{transition:none}.app:hover{transform:none}}
</style></head><body>
<header><h1>Business app marketplace</h1><p>Pick an app, sign in, and manage that business. Each app has its own login, data and colour.</p></header>
<main><div class="grid">{% for path, title, text, icon, colour in apps %}
<article class="app" style="--c:{{ colour }}"><div class="ic" aria-hidden="true">{{ icon }}</div><h2>{{ title }}</h2><p>{{ text }}</p><a class="open" href="/{{ path }}/" aria-label="Open {{ title }}">Open app</a></article>{% endfor %}</div></main>
<footer>Demo apps with fictional sample data.</footer></body></html>"""


def create_site(data_dir=None, config=None):
    data_dir = data_dir or os.environ.get("DATA_DIR") or os.path.join(os.getcwd(), "data")
    os.makedirs(data_dir, exist_ok=True)
    enabled = [a.strip() for a in os.environ.get("ENABLED_APPS", ",".join(APPS)).split(",") if a.strip() in APPS]
    portal = Flask("portal")

    @portal.get("/")
    def index():
        resp = render_template_string(PAGE, apps=[(p, APPS[p][0], APPS[p][2], APPS[p][3], APPS[p][4]) for p in enabled])
        return resp, 200, {"X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store"}

    @portal.get("/healthz")
    def healthz():
        return "ok"

    mounts = {}
    for path in enabled:
        module = importlib.import_module(APPS[path][1])
        cfg = dict(config or {})
        cfg["PORTAL_APPS"] = [(p, APPS[p][0], APPS[p][3]) for p in enabled]
        cfg["DATABASE_PATH"] = os.path.join(data_dir, f"{module.SPEC['slug']}.db")
        mounts["/" + path] = module.create_app(cfg)
    return DispatcherMiddleware(portal, mounts)


application = None
if os.environ.get("ADMIN_PASSWORD") and os.environ.get("SECRET_KEY"):     # created on import only when configured (gunicorn wsgi:application)
    application = create_site()

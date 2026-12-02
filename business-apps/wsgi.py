"""One web server for all eight apps.

  /          a small page that links to each app (no data on it)
  /nails  /gym  /logistics  /school  /saas  /studio  /leads  /ads      each app, with its own sign-in, cookie and database file

Production:  gunicorn wsgi:application
Local:       python run.py            (all apps)   or   python run.py gym    (one app)
Environment: ADMIN_PASSWORD (10+ characters), SECRET_KEY (24+ characters), optional DATA_DIR, SEED_DEMO=1, ENABLED_APPS=gym,school
"""
import importlib
import os

from flask import Flask, Response, render_template_string
from werkzeug.middleware.dispatcher import DispatcherMiddleware

from bizkit import logos

APPS = {  # path: (title, module, description, logo key, accent colour). The logo and colour come from bizkit/logos.py, so they always match the app's theme.
    "nails": ("Nail Art Parlour", "apps.nail_parlour", "Appointments with no double booking, services, technicians and daily revenue."),
    "gym": ("Gym Manager", "apps.gym", "Members, plans, payments that renew memberships, check-ins and expiries."),
    "logistics": ("Logistics Manager", "apps.logistics", "Shipments with an enforced status flow, vehicles, drivers, hubs and public tracking."),
    "school": ("School Manager", "apps.school", "Students, attendance, marks, report cards and fees."),
    "saas": ("SaaS Admin", "apps.saas_admin", "Customers, plans, subscriptions, invoices, MRR and churn."),
    "studio": ("Studio CRM", "apps.studio", "Fitness studio staff portal: enquiries, members, plans, payments and attendance."),
    "ads": ("Ads Analytics", "apps.ads", "Facebook, Instagram, Google and LinkedIn campaigns: import reports, see spend, CTR, cost per conversion and ROAS, with charts."),
    "leads": ("Property Lead Inbox", "apps.property_leads", "Lead stages, next actions, follow-ups and a public enquiry form."),
}
APPS = {k: (*v, k, logos.COLOURS[k][0]) for k, v in APPS.items()}
PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Business app marketplace</title>
<link rel="icon" type="image/svg+xml" href="/logo.svg">
<style>
:root{--bg:#f6f7fb;--card:#fff;--ink:#1c2230;--mute:#59647a;--line:#e1e5ee;--glow:rgba(30,40,80,.10)}
@media(prefers-color-scheme:dark){:root{--bg:#0e121a;--card:#171d29;--ink:#eaeef6;--mute:#a9b3c7;--line:#2a3347;--glow:rgba(0,0,0,.45)}}
*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,Segoe UI,Arial,sans-serif;background:var(--bg);color:var(--ink)}
.hero{padding:48px 20px 34px;text-align:center;background:radial-gradient(900px 260px at 20% 0,rgba(176,21,95,.16),transparent),radial-gradient(900px 260px at 80% 0,rgba(11,92,173,.18),transparent),radial-gradient(700px 240px at 50% 30%,rgba(15,118,110,.14),transparent)}
.mark{display:inline-flex;align-items:center;gap:12px;font-weight:800;letter-spacing:-.01em}h1{margin:10px 0 6px;font-size:clamp(1.7rem,4.2vw,2.6rem);letter-spacing:-.02em}.hero p{margin:0 auto;max-width:560px;color:var(--mute)}
main{max-width:1080px;margin:0 auto;padding:10px 18px 48px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:20px}
.app{--c:#555;position:relative;overflow:hidden;background:var(--card);border:1px solid var(--line);border-radius:20px;padding:22px;display:flex;flex-direction:column;gap:8px;box-shadow:0 10px 28px var(--glow);transition:transform .15s,box-shadow .15s}
.app::before{content:"";position:absolute;inset:0 0 auto 0;height:5px;background:var(--c)}.app:hover{transform:translateY(-3px);box-shadow:0 16px 34px var(--glow)}
.app h2{margin:6px 0 0;font-size:1.15rem;letter-spacing:-.01em}.app p{margin:0;color:var(--mute);flex:1}
.open{align-self:flex-start;margin-top:8px;background:var(--c);color:#fff;text-decoration:none;font-weight:700;padding:10px 20px;border-radius:99px}.open:hover{filter:brightness(1.08)}.open:focus-visible{outline:3px solid #1d6fd8;outline-offset:3px}
footer{text-align:center;color:var(--mute);font-size:.9rem;padding:0 16px 32px}@media(prefers-reduced-motion:reduce){.app{transition:none}.app:hover{transform:none}}
</style></head><body>
<header class="hero"><div class="mark">{{ mark }}<span>Business apps</span></div><h1>Business app marketplace</h1><p>Pick an app, sign in, and manage that business. Each app has its own login, data, logo and colours.</p></header>
<main><div class="grid">{% for path, title, text, logo, colour, svg in apps %}
<article class="app" style="--c:{{ colour }}">{{ svg }}<h2>{{ title }}</h2><p>{{ text }}</p><a class="open" href="/{{ path }}/" aria-label="Open {{ title }}">Open app</a></article>{% endfor %}</div></main>
<footer>Demo apps with fictional sample data.</footer></body></html>"""


def create_site(data_dir=None, config=None):
    data_dir = data_dir or os.environ.get("DATA_DIR") or os.path.join(os.getcwd(), "data")
    os.makedirs(data_dir, exist_ok=True)
    enabled = [a.strip() for a in os.environ.get("ENABLED_APPS", ",".join(APPS)).split(",") if a.strip() in APPS]
    portal = Flask("portal")

    @portal.get("/")
    def index():
        resp = render_template_string(PAGE, apps=[(p, APPS[p][0], APPS[p][2], APPS[p][3], APPS[p][4], logos.badge_standalone(p, 56)) for p in enabled], mark=logos.marketplace_mark(40))
        return resp, 200, {"X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store"}

    @portal.get("/logo.svg")
    def portal_logo():
        return Response(str(logos.marketplace_mark(64)), mimetype="image/svg+xml", headers={"Cache-Control": "public, max-age=86400"})

    @portal.get("/healthz")
    def healthz():
        return "ok"

    mounts = {}
    for path in enabled:
        module = importlib.import_module(APPS[path][1])
        cfg = dict(config or {})
        cfg["PORTAL_APPS"] = [(p, APPS[p][0]) for p in enabled]
        cfg["DATABASE_PATH"] = os.path.join(data_dir, f"{module.SPEC['slug']}.db")
        mounts["/" + path] = module.create_app(cfg)
    return DispatcherMiddleware(portal, mounts)


application = None
if os.environ.get("ADMIN_PASSWORD") and os.environ.get("SECRET_KEY"):     # created on import only when configured (gunicorn wsgi:application)
    application = create_site()

"""Local development server.   python run.py [nails|gym|logistics|school|saas]

Sets sensible LOCAL defaults (demo data on). In production use gunicorn and set your own ADMIN_PASSWORD and SECRET_KEY.
"""
import importlib
import os
import sys

os.environ.setdefault("SEED_DEMO", "1")
os.environ.setdefault("ADMIN_PASSWORD", "local-admin-password")
os.environ.setdefault("SECRET_KEY", "local-development-secret-key-1234567890")

import wsgi  # noqa: E402

if __name__ == "__main__":
    which = sys.argv[1] if len(sys.argv) > 1 else None
    port = int(os.environ.get("PORT", 5000))
    if which:
        if which not in wsgi.APPS:
            sys.exit(f"Unknown app '{which}'. Choose one of: {', '.join(wsgi.APPS)}")
        app = importlib.import_module(wsgi.APPS[which][1]).create_app()
        print(f"{wsgi.APPS[which][0]} on http://127.0.0.1:{port}   sign in as admin / {os.environ['ADMIN_PASSWORD']}")
        app.run(host="127.0.0.1", port=port)
    else:
        from werkzeug.serving import run_simple
        print(f"All apps on http://127.0.0.1:{port}   sign in as admin / {os.environ['ADMIN_PASSWORD']}")
        run_simple("127.0.0.1", port, wsgi.create_site(), use_reloader=False)

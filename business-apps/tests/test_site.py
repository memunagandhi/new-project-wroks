"""The combined server: all seven apps mounted under one WSGI application."""
import re
import tempfile
import unittest

from werkzeug.test import Client as WClient

from helpers import ADMIN_PW, SECRET  # noqa: F401  (sets sys.path)
import os
import wsgi


class Site(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        os.environ["ADMIN_PASSWORD"], os.environ["SECRET_KEY"] = ADMIN_PW, SECRET
        self.site = wsgi.create_site(self.tmp.name, {"SEED_DEMO": True})
        self.c = WClient(self.site)

    def tearDown(self):
        self.tmp.cleanup()

    def login(self, prefix):
        page = self.c.get(f"{prefix}/login").get_data(as_text=True)
        tok = re.search(r'name="csrf_token" value="([^"]+)"', page).group(1)
        return self.c.post(f"{prefix}/login", data={"username": "admin", "password": ADMIN_PW, "csrf_token": tok})

    def test_portal_lists_all_apps_and_has_no_data(self):
        page = self.c.get("/").get_data(as_text=True)
        for path in wsgi.APPS:
            self.assertIn(f'href="/{path}/"', page)
        self.assertNotIn("Aarav", page)
        self.assertEqual(self.c.get("/healthz").status_code, 200)

    def test_every_app_has_its_own_theme_and_icon(self):
        themes = {"nails": "pink", "gym": "ember", "logistics": "ocean", "school": "campus", "saas": "violet", "studio": "coral", "leads": "gold", "ads": "teal"}
        self.assertEqual(set(themes), set(wsgi.APPS))
        for path, theme in themes.items():
            page = self.c.get(f"/{path}/login").get_data(as_text=True)
            self.assertIn(f'class="theme-{theme}"', page, path)
            self.assertIn('href="/">', page)                       # way back to the marketplace
        self.assertEqual(len(set(themes.values())), 8)             # no two apps share a theme

    def test_nav_has_app_switcher_active_link_and_user_menu(self):
        for path in wsgi.APPS:
            self.login(f"/{path}")
            page = self.c.get(f"/{path}/").get_data(as_text=True)
            self.assertIn('aria-current="page">Dashboard', page, path)
            for other in wsgi.APPS:
                self.assertIn(f'href="/{other}/"', page, (path, other))        # switcher lists every app
            self.assertIn(f'href="/{path}/" aria-current="true"', page)         # and marks the current one
            self.assertIn("Sign out", page); self.assertIn('class="avatar"', page)

    def test_active_link_follows_the_page(self):
        self.login("/gym")
        page = self.c.get("/gym/e/members/").get_data(as_text=True)
        self.assertIn('aria-current="page">Members', page); self.assertNotIn('aria-current="page">Dashboard', page)

    def test_marketplace_cards_have_colour_and_link(self):
        page = self.c.get("/").get_data(as_text=True)
        self.assertIn("Business app marketplace", page)
        for path, spec in wsgi.APPS.items():
            self.assertIn(f'style="--c:{spec[4]}"', page); self.assertIn(f'aria-label="Open {spec[0]}"', page)

    def test_single_app_mode_has_no_switcher(self):
        import importlib
        app = importlib.import_module("apps.gym").create_app({"DATABASE_PATH": os.path.join(self.tmp.name, "solo.db"), "SEED_DEMO": True})
        c = app.test_client(); page = c.get("/login").get_data(as_text=True)
        tok = re.search(r'name="csrf_token" value="([^"]+)"', page).group(1)
        c.post("/login", data={"username": "admin", "password": ADMIN_PW, "csrf_token": tok})
        self.assertNotIn("class=\"dd apps\"", c.get("/").get_data(as_text=True))

    def test_each_app_is_mounted_and_protected(self):
        for path in wsgi.APPS:
            r = self.c.get(f"/{path}/")
            self.assertEqual(r.status_code, 302, path)
            self.assertTrue(r.headers["Location"].startswith(f"/{path}/login"), r.headers["Location"])       # redirects keep the prefix
            self.assertEqual(self.c.get(f"/{path}/healthz").status_code, 200)

    def test_login_works_under_a_prefix_and_sessions_are_separate(self):
        r = self.login("/gym")
        self.assertEqual(r.status_code, 302); self.assertEqual(r.headers["Location"], "/gym/")
        dash = self.c.get("/gym/")
        self.assertEqual(dash.status_code, 200); self.assertIn("Gym Manager", dash.get_data(as_text=True))
        self.assertIn('href="/gym/e/members/"', dash.get_data(as_text=True))
        self.assertEqual(self.c.get("/gym/static/style.css").status_code, 200)
        self.assertEqual(self.c.get("/school/").status_code, 302)                                              # signing in to the gym does not sign in to the school
        self.assertEqual(self.c.get("/saas/").status_code, 302)

    def test_next_parameter_keeps_the_prefix(self):
        r = self.c.get("/school/e/students/")
        self.assertIn("next=/school/e/students/", r.headers["Location"])
        page = self.c.get(r.headers["Location"]).get_data(as_text=True)
        tok = re.search(r'name="csrf_token" value="([^"]+)"', page).group(1)
        done = self.c.post(r.headers["Location"], data={"username": "admin", "password": ADMIN_PW, "csrf_token": tok})
        self.assertEqual(done.headers["Location"], "/school/e/students/")

    def test_databases_are_separate_files(self):
        files = sorted(f for f in os.listdir(self.tmp.name) if f.endswith(".db"))
        self.assertEqual(files, ["ads.db", "gym.db", "leads.db", "logistics.db", "nails.db", "saas.db", "school.db", "studio.db"])

    def test_public_tracking_page_works_under_its_prefix(self):
        page = self.c.get("/logistics/track").get_data(as_text=True)
        self.assertIn('action="/logistics/track"', page)

    def test_logout_returns_to_the_apps_own_login(self):
        self.login("/nails")
        page = self.c.get("/nails/").get_data(as_text=True)
        tok = re.search(r'action="/nails/logout"[^>]*><input type="hidden" name="csrf_token" value="([^"]+)"', page).group(1)
        r = self.c.post("/nails/logout", data={"csrf_token": tok})
        self.assertEqual(r.headers["Location"], "/nails/login")

    def test_enabled_apps_can_be_limited(self):
        os.environ["ENABLED_APPS"] = "gym,school"
        try:
            c = WClient(wsgi.create_site(tempfile.mkdtemp()))
            self.assertEqual(c.get("/gym/healthz").status_code, 200)
            self.assertEqual(c.get("/saas/healthz").status_code, 404)
        finally:
            del os.environ["ENABLED_APPS"]


if __name__ == "__main__":
    unittest.main(verbosity=2)

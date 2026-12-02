"""Colour themes, vector logos and the CSP-safe page rules."""
import os
import re
import tempfile
import unittest
import xml.etree.ElementTree as ET

from werkzeug.test import Client as WClient

from helpers import ADMIN_PW, SECRET  # noqa: F401  (sets sys.path)
from bizkit import logos
import wsgi

CSS = open(os.path.join(os.path.dirname(__file__), "..", "bizkit", "static", "style.css"), encoding="utf-8").read()
EMOJI = re.compile("[\U0001F300-\U0001FAFF\u2600-\u27BF\uFE0F]")


def lum(h):
    if len(h) == 4:
        h = "#" + "".join(c * 2 for c in h[1:])
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    c = [x / 12.92 if x <= .03928 else ((x + .055) / 1.055) ** 2.4 for x in c]
    return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]


def ratio(a, b):
    x, y = sorted((lum(a), lum(b)), reverse=True)
    return (x + .05) / (y + .05)


def themes():
    out = {}
    for m in re.finditer(r"(@media\(prefers-color-scheme:dark\)\{)?body\.theme-(\w+)\{(--bg[^}]*)\}", CSS):
        out[(m.group(2), "dark" if m.group(1) else "light")] = {k[2:]: v for k, v in (p.split(":") for p in m.group(3).split(";") if p)}
    return out


class Themes(unittest.TestCase):
    def test_every_theme_has_light_and_dark(self):
        t = themes()
        self.assertEqual({n for n, _ in t}, {"pink", "ember", "ocean", "campus", "violet", "coral", "gold", "teal"})
        self.assertEqual(len(t), 16)

    def test_text_and_button_contrast_in_both_modes(self):
        for (name, mode), v in themes().items():
            pairs = {"button text on accent": (v["on"], v["accent"]), "button text on accent2": (v["on"], v["accent2"]), "text on page": (v["ink"], v["bg"]), "text on card": (v["ink"], v["card"]),
                     "muted on page": (v["mute"], v["bg"]), "muted on card": (v["mute"], v["card"]), "link on page": (v["accent"], v["bg"]), "link on card": (v["accent"], v["card"]),
                     "brand on header start": (v["brand"], v["h1"]), "brand on header end": (v["brand"], v["h2"]), "table head on card": (v["brand"], v["card"])}
            for label, (fg, bg) in pairs.items():
                self.assertGreaterEqual(ratio(fg, bg), 4.5, f"{name}/{mode}: {label} {fg} on {bg} = {ratio(fg, bg):.2f}")

    def test_light_accents_match_the_logo_colours(self):
        slug_theme = {"nails": "pink", "gym": "ember", "logistics": "ocean", "school": "campus", "saas": "violet", "studio": "coral", "leads": "gold", "ads": "teal"}
        for slug, theme in slug_theme.items():
            v = themes()[(theme, "light")]
            self.assertEqual((v["accent"], v["accent2"]), logos.COLOURS[slug])
        for slug, (a, b) in logos.COLOURS.items():                       # the white glyph on the logo gradient
            self.assertGreaterEqual(min(ratio("#ffffff", a), ratio("#ffffff", b)), 4.5, slug)

    def test_themes_are_visibly_different(self):
        accents = [v["accent"] for (n, m), v in themes().items() if m == "light"]
        self.assertEqual(len(set(accents)), 8)


class Logos(unittest.TestCase):
    def test_every_app_has_its_own_valid_logo(self):
        self.assertEqual(set(logos.GLYPHS), set(wsgi.APPS))
        shapes = set()
        for slug in wsgi.APPS:
            for svg in (logos.badge(slug, 32), logos.badge_standalone(slug, 64)):
                root = ET.fromstring(str(svg)); self.assertTrue(root.tag.endswith("svg"))
            shapes.add(logos.GLYPHS[slug])
        self.assertEqual(len(shapes), 8)                                  # no two apps share a drawing
        ET.fromstring(str(logos.marketplace_mark()))

    def test_unknown_slug_still_renders(self):
        ET.fromstring(str(logos.badge("nope"))); ET.fromstring(str(logos.badge_standalone("nope")))


class Pages(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        os.environ["ADMIN_PASSWORD"], os.environ["SECRET_KEY"] = ADMIN_PW, SECRET
        self.c = WClient(wsgi.create_site(self.tmp.name, {"SEED_DEMO": True}))

    def tearDown(self):
        self.tmp.cleanup()

    def login(self, prefix):
        pg = self.c.get(f"{prefix}/login").get_data(as_text=True)
        t = re.search(r'name="csrf_token" value="([^"]+)"', pg).group(1)
        self.c.post(f"{prefix}/login", data={"username": "admin", "password": ADMIN_PW, "csrf_token": t})

    def test_no_emoji_anywhere_and_logos_are_used(self):
        pages = {"/": self.c.get("/").get_data(as_text=True)}
        for p in wsgi.APPS:
            pages[f"/{p}/login"] = self.c.get(f"/{p}/login").get_data(as_text=True)
            self.login(f"/{p}"); pages[f"/{p}/"] = self.c.get(f"/{p}/").get_data(as_text=True)
        for url, html in pages.items():
            self.assertIsNone(EMOJI.search(html), f"emoji left on {url}: {EMOJI.search(html)}")
            self.assertIn("<svg", html, url)
        self.assertIn('class="logo"', pages["/nails/"])
        self.assertEqual(len(re.findall(r'<article class="app"', pages["/"])), 8)

    def test_switcher_shows_every_apps_logo(self):
        self.login("/gym")
        html = self.c.get("/gym/").get_data(as_text=True)
        panel = html.split('class="panel" role="menu"')[1].split("</div>")[0]
        self.assertEqual(panel.count('<svg class="logo"'), 8)

    def test_favicon_routes(self):
        for p in wsgi.APPS:
            r = self.c.get(f"/{p}/logo.svg")
            self.assertEqual((r.status_code, r.headers["Content-Type"]), (200, "image/svg+xml; charset=utf-8" if "charset" in r.headers["Content-Type"] else "image/svg+xml"), p)
            ET.fromstring(r.get_data(as_text=True))
            self.assertIn(logos.COLOURS[p][0], r.get_data(as_text=True))       # the favicon carries that app's colour
            self.assertIn('rel="icon"', self.c.get(f"/{p}/login").get_data(as_text=True))
        self.assertEqual(self.c.get("/logo.svg").status_code, 200)

    def test_pages_use_no_inline_scripts_or_styles(self):          # the content security policy would block them
        bad = re.compile(r'\son(?:submit|click|change|load)=|javascript:|\sstyle=|<style')
        for p in wsgi.APPS:
            self.login(f"/{p}")
            for path in ("/", "/login", "/users", "/audit"):
                html = self.c.get(f"/{p}{path}").get_data(as_text=True)
                self.assertIsNone(bad.search(html), f"/{p}{path}: {bad.search(html)}")

    def test_confirm_prompts_still_exist_as_data_attributes(self):
        self.login("/saas")
        self.assertIn('data-confirm="Create invoices for every subscription that is due?"', self.c.get("/saas/").get_data(as_text=True))
        self.login("/gym")
        self.assertIn('data-confirm="Delete this record?"', self.c.get("/gym/e/members/").get_data(as_text=True))
        js = self.c.get("/gym/static/app.js"); self.assertEqual(js.status_code, 200); self.assertIn("data-confirm", js.get_data(as_text=True))

    def test_school_report_card_is_styled_and_printable_without_inline_code(self):
        self.login("/school")
        sid = re.search(r"/school/students/(\d+)/report", self.c.get("/school/e/students/").get_data(as_text=True))
        self.assertIsNotNone(sid, "the students list should link to a report card")
        html = self.c.get(f"/school/students/{sid.group(1)}/report").get_data(as_text=True)
        self.assertIn('class="report"', html); self.assertIn("style.css", html); self.assertIn("data-print", html)
        self.assertNotIn("onclick", html); self.assertNotIn("javascript:", html); self.assertNotIn("<style", html)


if __name__ == "__main__":
    unittest.main()

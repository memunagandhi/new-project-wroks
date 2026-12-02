import re
import unittest
import xml.etree.ElementTree as ET
from datetime import date, timedelta

from helpers import Client, make_app
from bizkit import charts
from apps.ads import create_app

TODAY = date.today()
D = lambda n: (TODAY - timedelta(days=n)).isoformat()
SVGNS = ""            # inline SVG in HTML needs no xmlns, so tags are un-namespaced


def parse(svg):
    return ET.fromstring(str(svg))          # raises if the SVG is not well-formed XML


class ChartUnits(unittest.TestCase):
    def test_axis_top_has_round_tick_steps(self):
        for v, want in ((0, 4), (0.7, 0.8), (13060, 16000), (2200, 2400), (100, 100), (101, 120), (1, 1)):
            self.assertAlmostEqual(charts.axis_top(v), want, places=6, msg=v)
            if v: self.assertGreaterEqual(charts.axis_top(v), v)               # the axis always covers the biggest value

    def test_formats(self):
        self.assertEqual(charts.fmt_value(12345.0, "money", "₹"), "₹12,345")
        self.assertEqual(charts.fmt_value(12.5, "money", "₹"), "₹12.50"); self.assertEqual(charts.fmt_value(2.345, "pct", "₹"), "2.35%"); self.assertEqual(charts.fmt_value(None, "money", "₹"), "")
        self.assertEqual(charts.short(15000, "money", "₹"), "₹15k"); self.assertEqual(charts.short(120000, "money", "₹"), "₹1.2L"); self.assertEqual(charts.short(2.5, "pct", "₹"), "2.5%")

    def line(self, rows, **kw):
        return charts.render({"title": "Spend", "kind": "line", "format": "money", "series_order": ["Facebook", "Google"], **kw}, rows, "₹")

    def test_line_chart_is_valid_svg_with_exact_tooltips(self):
        c = self.line([("2026-11-01", "Google", 300.0), ("2026-11-02", "Google", 100.0), ("2026-11-01", "Facebook", 50.0), ("2026-11-02", "Facebook", 80.0)])
        root = parse(c["svg"])
        tips = [t.text for t in root.iter(SVGNS + "title")]
        self.assertIn("Google, 01 Nov: ₹300.00", tips); self.assertIn("Facebook, 02 Nov: ₹80.00", tips)
        self.assertEqual(len(list(root.iter(SVGNS + "path"))), 2)                                # one line per series
        self.assertEqual([l[0] for l in c["legend"]], ["Facebook", "Google"])                    # legend follows series_order
        self.assertIn("Highest point: Google, 01 Nov, ₹300.00", [d.text for d in root.iter(SVGNS + "desc")][0])
        self.assertNotEqual(c["legend"][0][2], c["legend"][1][2])                                # different line styles, not colour alone

    def test_axis_scale_covers_the_largest_value(self):
        svg = str(self.line([("2026-11-01", "Google", 13060.0), ("2026-11-02", "Google", 200.0)])["svg"])
        self.assertIn("₹16k", svg); self.assertNotIn("₹20k", svg); self.assertIn("₹4k", svg)
        ys = [float(m) for m in re.findall(r'<path class="c0 ln" d="M[\d.]+ ([\d.]+) L[\d.]+ ([\d.]+)', svg)[0]]
        self.assertLess(ys[0], ys[1])                                                            # bigger value is higher on screen (smaller y)

    def test_gaps_break_the_line_and_single_points_show(self):
        c = self.line([("2026-11-01", "Google", 5.0), ("2026-11-02", "Facebook", 1.0), ("2026-11-03", "Google", 6.0)])
        svg = str(c["svg"]); parse(svg)
        self.assertEqual(svg.count('class="c1 dot"') + svg.count('class="c0 dot"'), 3)           # three isolated points, none joined across a gap
        self.assertNotIn("<path", svg)

    def test_single_day_and_no_data(self):
        parse(self.line([("2026-11-01", "Google", 5.0)])["svg"])
        for rows in ([], [("2026-11-01", "Google", None)]):
            c = self.line(rows); self.assertTrue(c["empty"]); self.assertEqual(c["svg"], "")

    def test_all_zero_values_do_not_divide_by_zero(self):
        parse(self.line([("2026-11-01", "Google", 0.0), ("2026-11-02", "Google", 0.0)])["svg"])

    def test_labels_are_escaped(self):
        evil = '<script>alert(1)</script>&"'
        for kind, rows in (("line", [("2026-11-01", evil, 5.0), ("2026-11-02", evil, 6.0)]), ("bars", [(evil, 5.0)])):
            svg = str(charts.render({"title": evil, "kind": kind, "format": "money"}, rows, "₹")["svg"])
            self.assertNotIn("<script>", svg); parse(svg)

    def bars(self, rows, **kw):
        return charts.render({"title": "Cost", "kind": "bars", "format": "money", "series_order": ["Facebook", "Google"], **kw}, rows, "₹")

    def test_bars_scale_and_none(self):
        c = self.bars([("Google", 100.0), ("Facebook", 50.0), ("LinkedIn", None)], none_text="no conversions")
        root = parse(c["svg"]); rects = {r.find(SVGNS + "title").text.split(":")[0]: float(r.get("width")) for r in root.iter(SVGNS + "rect")}
        self.assertAlmostEqual(rects["Facebook"] / rects["Google"], 0.5, places=2)                # bar length is proportional to the value
        self.assertIn("no conversions", str(c["svg"])); self.assertNotIn("LinkedIn:", [t.text for t in root.iter(SVGNS + "title")][0])
        self.assertIn("Google: ₹100.00", "".join(d.text for d in root.iter(SVGNS + "desc")))

    def test_bars_zero_and_empty(self):
        parse(self.bars([("Google", 0.0)])["svg"]); self.assertTrue(self.bars([])["empty"])


class ChartsOnDashboard(unittest.TestCase):
    def setUp(self):
        self.app = make_app(create_app); self.a = Client(self.app); self.a.login()

    def tearDown(self):
        self.app._tmp.cleanup()

    def stat(self, camp, day, imp, clk, spend, conv=0, platform="Google"):
        db = self.a.db()
        row = db.execute("SELECT id FROM campaigns WHERE name = ?", (camp,)).fetchone()
        if not row:
            db.execute("INSERT INTO campaigns (platform, name, objective, status) VALUES (?,?,?,?)", (platform, camp, "Leads", "Active"))
            row = db.execute("SELECT id FROM campaigns WHERE name = ?", (camp,)).fetchone()
        db.execute("INSERT INTO daily_stats (campaign_id, day, impressions, clicks, spend, conversions, revenue) VALUES (?,?,?,?,?,?,0)", (row[0], day, imp, clk, spend, conv))

    def test_empty_dashboard_says_no_data_and_still_loads(self):
        page = self.a.text("/")
        self.assertEqual(page.count("No data yet for this chart."), 4); self.assertNotIn("<svg class=\"chartsvg\"", page)

    def test_charts_show_the_stored_numbers(self):
        self.stat("G", D(1), 1000, 50, 300, 5, "Google"); self.stat("F", D(1), 1000, 10, 100, 0, "Facebook")
        page = self.a.text("/")
        for svg in re.findall(r'<svg class="chartsvg".*?</svg>', page, re.S): ET.fromstring(svg)           # every chart is well-formed
        self.assertIn(f"Google, {(TODAY - timedelta(days=1)).strftime('%d %b')}: ₹300.00", page)         # exact spend on that day
        self.assertIn("Google: ₹300.00", page); self.assertIn("Google: 5.00%", page); self.assertIn("Google: ₹60.00", page)      # spend, CTR, cost per conversion
        self.assertIn("Facebook: no conversions", page)                                                  # no invented number for 0 conversions

    def test_old_rows_are_not_charted(self):
        self.stat("Old", D(45), 1000, 50, 999, 1, "Google")
        self.assertEqual(self.a.text("/").count("No data yet for this chart."), 4)

    def test_charts_add_no_scripts_and_other_apps_are_unchanged(self):
        self.stat("G", D(1), 1000, 50, 300, 5, "Google")
        self.assertIsNone(re.search(r"<script(?![^>]*src=)", self.a.text("/")))          # only the external app.js, no inline script
        from apps.gym import create_app as gym
        g = make_app(gym, seed=True); c = Client(g); c.login()
        try:
            self.assertNotIn("chartsvg", c.text("/"))
        finally:
            g._tmp.cleanup()


if __name__ == "__main__":
    unittest.main()

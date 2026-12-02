import io
import re
import unittest
from datetime import date, timedelta

from helpers import Client, make_app
from apps import ads
from apps.ads import create_app, parse_report

TODAY = date.today()
D = lambda n: (TODAY - timedelta(days=n)).isoformat()
HDR = "Campaign name,Day,Impressions,Link clicks,Amount spent (INR),Results,Purchase conversion value\n"


class Ads(unittest.TestCase):
    def setUp(self):
        self.app = make_app(create_app)
        self.a = Client(self.app)
        self.a.login()

    def tearDown(self):
        self.app._tmp.cleanup()

    def up(self, text, platform="Facebook", name="r.csv"):
        data = {"platform": platform, "report": (io.BytesIO(text.encode("utf-8")), name)}
        return self.a.post("/import", data, page="/import", follow_redirects=False)

    def n(self, table):
        return self.a.db().execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]

    def card(self, label):
        return re.search(rf"<small>{re.escape(label)}</small><b>([^<]*)</b>", self.a.text("/")).group(1)

    def stat(self, camp, day, imp, clk, spend, conv=0, rev=0, platform="Google"):
        db = self.a.db()
        row = db.execute("SELECT id FROM campaigns WHERE name = ?", (camp,)).fetchone()
        if not row:
            db.execute("INSERT INTO campaigns (platform, name, objective, status) VALUES (?,?,?,?)", (platform, camp, "Leads", "Active"))
            row = db.execute("SELECT id FROM campaigns WHERE name = ?", (camp,)).fetchone()
        db.execute("INSERT INTO daily_stats (campaign_id, day, impressions, clicks, spend, conversions, revenue) VALUES (?,?,?,?,?,?,?)", (row[0], day, imp, clk, spend, conv, rev))

    # ------------------------------------------------------------ import
    def test_import_meta_style_report(self):
        r = self.up(HDR + f"Diwali leads,{D(2)},1000,40,500.50,4,0\nDiwali leads,{D(1)},2000,100,800,10,0\n")
        self.assertEqual(r.status_code, 302)
        self.assertEqual((self.n("campaigns"), self.n("daily_stats")), (1, 2))
        self.assertIn("Imported 2 row(s): 2 new, 0 replaced, 1 new campaign(s) created.", self.a.text("/"))      # shown once, on the page after the import
        self.assertEqual(self.card("Spend (30 days)"), "₹1,300.50")

    def test_importing_the_same_report_twice_never_doubles(self):
        body = HDR + f"Diwali leads,{D(2)},1000,40,500,4,0\n"
        self.up(body); self.up(body.replace("500,4", "700,5"))        # overlapping report with corrected numbers
        self.assertEqual(self.n("daily_stats"), 1)
        self.assertEqual(self.a.db().execute("SELECT spend, conversions FROM daily_stats").fetchone()[:], (700.0, 5))

    def test_one_bad_row_saves_nothing_and_names_the_row(self):
        r = self.up(HDR + f"A,{D(2)},1000,40,500,4,0\nB,{D(1)},100,500,10,0,0\nC,{D(1)},100,5,x,0,0\n")
        self.assertEqual(r.status_code, 400)
        page = r.get_data(as_text=True)
        self.assertIn("Nothing was imported", page); self.assertIn("Row 3: clicks are higher than impressions", page); self.assertIn("Row 4: spend", page)
        self.assertEqual((self.n("campaigns"), self.n("daily_stats")), (0, 0))

    def test_rejects_bad_values(self):
        for line, msg in ((f"A,{D(-3)},10,1,5,0,0", "future"), (f"A,{D(1)},10,1,-5,0,0", "spend"), (f"A,{D(1)},10.5,1,5,0,0", "whole number"), (f"A,31-12-2026,10,1,5,0,0", "date must look like"), (",%s,10,1,5,0,0" % D(1), "campaign name")):
            r = self.up(HDR + line + "\n"); self.assertEqual(r.status_code, 400, line); self.assertIn(msg, r.get_data(as_text=True), line)
        self.assertEqual(self.n("daily_stats"), 0)

    def test_missing_column_and_platform_are_explained(self):
        r = self.up("Campaign,Day,Impressions\nA,%s,10\n" % D(1))
        self.assertIn("Could not find a column for: clicks, spend", r.get_data(as_text=True))
        self.assertIn("Choose which platform", self.up(HDR + f"A,{D(1)},10,1,5,0,0\n", platform="").get_data(as_text=True))

    def test_platform_column_and_other_export_styles(self):
        linkedin = f"Campaign Name;Start Date (in UTC);Impressions;Clicks;Total Spent;Conversions\nWhitepaper;{D(1)};5.000;0;₹1,250.00;2\n"      # semicolons, rupee sign, comma amounts
        self.assertEqual(self.up(linkedin.replace("5.000", "5000"), platform="LinkedIn").status_code, 302)
        google = f"platform,campaign,date,impressions,clicks,spend,conversions,revenue\ngoogle,Brand,{D(1)},1000,50,100,5,400\n"
        self.assertEqual(self.up(google, platform="").status_code, 302)
        got = {r[0] for r in self.a.db().execute("SELECT platform FROM campaigns").fetchall()}
        self.assertEqual(got, {"LinkedIn", "Google"})

    def test_upload_guards(self):
        self.assertEqual(self.a.post("/import", {"platform": "Google"}, page="/import").status_code, 400)                           # no file
        self.assertEqual(self.a.c.post("/import", data={"platform": "Google", "report": (io.BytesIO(b"x"), "a.csv")}).status_code, 400)   # no CSRF token
        big = b"campaign,date\n" + b"x" * (2 * 1024 * 1024 + 10)
        r = self.a.post("/import", {"platform": "Google", "report": (io.BytesIO(big), "big.csv")}, page="/import")
        self.assertIn("larger than 2 MB", r.get_data(as_text=True))
        huge = b"x" * (4 * 1024 * 1024)                                    # beyond what the server accepts at all: friendly page, not a raw error
        r = self.a.post("/import", {"platform": "Google", "report": (io.BytesIO(huge), "huge.csv")}, page="/import")
        self.assertEqual(r.status_code, 413); self.assertIn("File too large", r.get_data(as_text=True))
        self.assertIn("empty", self.up("").get_data(as_text=True))
        self.assertIn("no data rows", self.up(HDR).get_data(as_text=True))

    def test_import_needs_sign_in(self):
        anon = self.app.test_client()
        r = anon.get("/import"); self.assertEqual(r.status_code, 302); self.assertIn("/login", r.headers["Location"])
        self.assertEqual(anon.get("/import/template.csv").status_code, 302)

    def test_template_file_imports_cleanly(self):
        body = self.a.get("/import/template.csv").get_data(as_text=True)
        body = body.replace("2026-11-01", D(3))
        self.assertEqual(self.up(body, platform="").status_code, 302)

    def test_parse_report_unit(self):
        rows, errs = parse_report(HDR + f"A,{D(1)},1000,10,₹ 1 250.5,,\n", "Facebook")
        self.assertEqual((errs, rows[0]["spend"], rows[0]["conversions"], rows[0]["revenue"]), ([], 1250.5, 0, 0.0))
        self.assertEqual(parse_report("a,b\n", "Google")[1][0].startswith("Could not find"), True)

    # ------------------------------------------------------------ manual entry rules
    def test_manual_rows_are_validated(self):
        self.stat("Brand", D(1), 1000, 50, 100)
        cid = self.a.db().execute("SELECT id FROM campaigns").fetchone()[0]
        base = {"campaign_id": cid, "day": D(2), "impressions": 100, "clicks": 10, "spend": 50, "conversions": 1, "revenue": 0}
        for change, msg in (({"day": D(1)}, "already has results"), ({"clicks": 500}, "Clicks cannot be higher"), ({"day": D(-2)}, "cannot be in the future")):
            r = self.a.post("/e/daily_stats/new", {**base, **change}, page="/e/daily_stats/new")
            self.assertIn(msg, r.get_data(as_text=True)); self.assertEqual(self.n("daily_stats"), 1)
        self.a.post("/e/daily_stats/new", base, page="/e/daily_stats/new"); self.assertEqual(self.n("daily_stats"), 2)

    def test_campaign_name_unique_per_platform(self):
        d = {"platform": "Google", "name": "Brand", "objective": "Leads", "status": "Active"}
        self.a.post("/e/campaigns/new", d, page="/e/campaigns/new")
        self.assertIn("already has a campaign", self.a.post("/e/campaigns/new", {**d, "name": "brand"}, page="/e/campaigns/new").get_data(as_text=True))
        self.a.post("/e/campaigns/new", {**d, "platform": "LinkedIn"}, page="/e/campaigns/new"); self.assertEqual(self.n("campaigns"), 2)

    # ------------------------------------------------------------ the numbers
    def test_dashboard_formulas(self):
        self.stat("Brand", D(1), 1000, 50, 100, 5, 400)
        self.assertEqual((self.card("CTR"), self.card("Cost per click"), self.card("Cost per conversion"), self.card("ROAS")), ("5.00%", "₹2.00", "₹20.00", "4.00x"))
        self.assertEqual((self.card("Spend (30 days)"), self.card("Clicks (30 days)"), self.card("Conversions (30 days)")), ("₹100.00", "50", "5"))

    def test_zero_denominators_are_zero_not_errors(self):
        self.stat("Awareness", D(1), 5000, 0, 200)
        self.assertEqual((self.card("Cost per click"), self.card("Cost per conversion"), self.card("ROAS")), ("₹0.00", "₹0.00", "0.00x"))
        self.assertEqual(self.a.get("/").status_code, 200)
        self.assertEqual(self.app.test_client().get("/healthz").status_code, 200)

    def test_empty_database_dashboard(self):
        self.assertEqual(self.card("CTR"), "0.00%"); self.assertEqual(self.card("Spend (30 days)"), "₹0.00")

    def test_thirty_day_window_excludes_older_rows(self):
        self.stat("Old", D(40), 1000, 50, 999, 1, 1); self.stat("New", D(29), 1000, 50, 100)
        self.assertEqual(self.card("Spend (30 days)"), "₹100.00")

    def test_platform_table_groups_and_week_change(self):
        self.stat("G1", D(1), 1000, 50, 300, platform="Google"); self.stat("G1", D(10), 1000, 50, 200, platform="Google"); self.stat("F1", D(2), 1000, 20, 100, platform="Facebook")
        page = self.a.text("/")
        week = page.split("Spend: last 7 days")[1].split("</section>")[0]
        self.assertIn("₹300.00", week); self.assertIn("₹200.00", week); self.assertIn("50%", week)                 # Google: 300 vs 200 = +50%
        self.assertIn("n/a", week)                                                                                 # Facebook had nothing the week before
        byp = page.split("By platform")[1].split("</section>")[0]
        self.assertLess(byp.index("Google"), byp.index("Facebook"))                                                # bigger spend first

    def test_needs_attention_rules(self):
        for i in range(14): self.stat("Burner", D(i), 1000, 20, 100, 0)                       # 1400 spent, no conversions: flagged
        for i in range(14): self.stat("Small", D(i), 1000, 20, 50, 0)                         # 700 spent: below the threshold
        for i in range(14): self.stat("Rising", D(i), 1000, 20, 100, 2); self.stat("Rising", D(i + 14), 1000, 20, 100, 10)      # 7 conversions x... cost per conversion 5x
        for i in range(14): self.stat("Steady", D(i), 1000, 20, 100, 5); self.stat("Steady", D(i + 14), 1000, 20, 100, 5)
        att = self.a.text("/").split("Needs attention")[1]
        self.assertIn("Burner", att); self.assertIn("no conversions", att); self.assertIn("Rising", att); self.assertIn("Cost per conversion up 400%", att)
        self.assertNotIn("Small", att); self.assertNotIn("Steady", att)

    def test_paused_campaigns_are_not_flagged(self):
        for i in range(14): self.stat("Burner", D(i), 1000, 20, 100, 0)
        self.a.db().execute("UPDATE campaigns SET status = 'Paused'")
        self.assertNotIn("Burner", self.a.text("/").split("Needs attention")[1])

    def test_names_are_escaped(self):
        self.stat('<script>alert(1)</script>', D(1), 100, 1, 10)
        page = self.a.text("/"); self.assertNotIn("<script>alert(1)</script>", page); self.assertIn("&lt;script&gt;", page)

    # ------------------------------------------------------------ nav and demo data
    def test_nav_has_import_link_marked_when_open(self):
        self.assertIn('href="/import">Import report', self.a.text("/"))
        self.assertIn('aria-current="page">Import report', self.a.text("/import"))

    def test_demo_data_is_sensible(self):
        app = make_app(create_app, seed=True); b = Client(app); b.login()
        try:
            page = b.text("/")
            for p in ads.PLATFORMS: self.assertIn(p, page.split("By platform")[1].split("</section>")[0])
            self.assertIn("Needs attention", page); self.assertIn("Display remarketing", page.split("Needs attention")[1])
            self.assertEqual(b.db().execute("SELECT COUNT(*) FROM daily_stats WHERE clicks > impressions OR spend < 0").fetchone()[0], 0)
        finally:
            app._tmp.cleanup()

    def test_csv_export_is_available(self):
        self.stat("Brand", D(1), 100, 5, 10)
        r = self.a.get("/e/daily_stats/export.csv"); self.assertEqual(r.status_code, 200); self.assertIn("Brand", r.get_data(as_text=True))


if __name__ == "__main__":
    unittest.main()

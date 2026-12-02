import io, json, os, re, sys, tempfile, unittest
from datetime import datetime, timedelta
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import payments
from app import create_app, sale_price, shipping_for, normalise_phone

PW, KEY = "correct-horse-1", "k" * 32
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64
CUST = {"name": "Test Buyer", "email": "buyer@example.com", "phone": "98765 43210", "address": "12 Sample Street, Area", "city": "Surat", "state": "Gujarat", "pincode": "395007"}


class Clock:
    def __init__(self): self.t = datetime(2026, 12, 1, 10, 0)
    def __call__(self): return self.t


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.clock = Clock()
        self.app = create_app({"ADMIN_PASSWORD": PW, "SECRET_KEY": KEY, "DATABASE_PATH": os.path.join(self.tmp.name, "s.db")}, clock=self.clock, upload_dir=os.path.join(self.tmp.name, "up"))
        self.c = self.app.test_client()
    def tearDown(self): self.tmp.cleanup()
    def token(self, client=None):
        client = client or self.c
        html = client.get("/contact/").get_data(as_text=True)
        return re.search(r'data-csrf="([^"]+)"', html).group(1)
    def q(self, sql, *a):
        import sqlite3
        c = sqlite3.connect(os.path.join(self.tmp.name, "s.db")); c.row_factory = sqlite3.Row
        try: return c.execute(sql, a).fetchall()
        finally: c.close()
    def pid(self, slug): return self.q("SELECT id FROM products WHERE slug=?", slug)[0]["id"]
    def post_json(self, url, body, client=None):
        client = client or self.c
        return client.post(url, json=body, headers={"X-CSRF-Token": self.token(client)})
    def order(self, slug="block-print-kurti", size="M", qty=1, method="cod", cust=None):
        r = self.post_json("/api/checkout", {"items": [{"id": self.pid(slug), "size": size, "qty": qty}], "customer": cust or CUST, "method": method})
        return r
    def seller(self):
        c = self.app.test_client()
        c.post("/seller/login", data={"password": PW, "csrf_token": self.token(c)})
        return c
    def spost(self, c, url, **data):
        return c.post(url, data={"csrf_token": self.token(c), **data})


class TestPricing(unittest.TestCase):
    def test_sale_price(self):
        self.assertEqual(sale_price(1499, 20), 1199); self.assertEqual(sale_price(999, 0), 999)
    def test_shipping(self):
        self.assertEqual(shipping_for(998), 79); self.assertEqual(shipping_for(999), 0); self.assertEqual(shipping_for(0), 0)
    def test_phone(self):
        self.assertEqual(normalise_phone("+91 98765-43210"), "9876543210"); self.assertIsNone(normalise_phone("12345")); self.assertIsNone(normalise_phone("5876543210"))


class TestStartup(unittest.TestCase):
    def test_weak_config_refused(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
            for bad in ({"ADMIN_PASSWORD": "short", "SECRET_KEY": KEY}, {"ADMIN_PASSWORD": PW, "SECRET_KEY": "short"}):
                with self.assertRaises(RuntimeError): create_app({**bad, "DATABASE_PATH": os.path.join(d, "x.db")}, upload_dir=d)


class TestCatalogue(Base):
    def test_pages_and_filters(self):
        self.assertEqual(self.c.get("/shop/").status_code, 200)
        h = self.c.get("/shop/?style=Embroidered").get_data(as_text=True)
        self.assertIn("Embroidered Anarkali", h); self.assertNotIn("Cotton Stole", h)
        self.assertIn("Cotton Stole", self.c.get("/shop/?q=stole").get_data(as_text=True))
    def test_sort_price(self):
        h = self.c.get("/category/accessories/?sort=price_asc").get_data(as_text=True)
        self.assertLess(h.index("Cotton Stole"), h.index("Embroidered Potli"))
    def test_search_wildcards_literal(self):
        self.assertIn("No products match", self.c.get("/shop/?q=%25").get_data(as_text=True))
    def test_sql_injection_attempt_is_inert(self):
        self.assertEqual(self.c.get("/shop/?q=%27%3B+DROP+TABLE+products%3B--&sort=price;DROP").status_code, 200)
        self.assertGreater(len(self.q("SELECT * FROM products")), 0)
    def test_load_more_limit(self):
        self.assertNotIn("Load more", self.c.get("/shop/").get_data(as_text=True))        # exactly 12 products fit on one page
        import sqlite3
        db = sqlite3.connect(os.path.join(self.tmp.name, "s.db"))
        db.execute("INSERT INTO products (slug,name,category,art_style,price,discount,trending,description,image,created_at,active) VALUES ('extra','Extra Stole','accessories','Plain',500,0,0,'Extra item.','placeholder:#111,#eee','2026-12-01 10:00',1)"); db.commit(); db.close()
        self.assertIn("Load more", self.c.get("/shop/").get_data(as_text=True))
        self.assertNotIn("Load more", self.c.get("/shop/?limit=24").get_data(as_text=True))
        self.assertIn("Extra Stole", self.c.get("/shop/?limit=24").get_data(as_text=True))
    def test_product_schema_has_no_fake_ratings(self):
        h = self.c.get("/product/block-print-kurti/").get_data(as_text=True)
        self.assertIn('"@type": "Product"', h); self.assertIn("InStock", h)
        self.assertNotIn("aggregateRating", h); self.assertNotIn("\"review\"", h)
    def test_category_faq_matches_schema(self):
        h = self.c.get("/category/mens/").get_data(as_text=True)
        self.assertIn("FAQPage", h); self.assertIn("How do I choose my kurta size?", h)
    def test_unknown_pages_404(self):
        for u in ("/product/nope/", "/category/nope/", "/blog/nope/", "/media/placeholder/nope.svg"): self.assertEqual(self.c.get(u).status_code, 404, u)
    def test_machine_files(self):
        self.assertIn("Disallow: /seller", self.c.get("/robots.txt").get_data(as_text=True))
        sm = self.c.get("/sitemap.xml").get_data(as_text=True)
        self.assertIn("/product/block-print-kurti/", sm); self.assertNotIn("/seller", sm); self.assertNotIn("/checkout", sm)
    def test_security_headers(self):
        r = self.c.get("/"); self.assertEqual(r.headers["X-Frame-Options"], "DENY"); self.assertIn("default-src 'self'", r.headers["Content-Security-Policy"])
        self.assertIn("noindex", self.c.get("/checkout/").headers["X-Robots-Tag"])
    def test_cart_price_endpoint_uses_server_prices(self):
        r = self.post_json("/api/cart/price", {"items": [{"id": self.pid("block-print-kurti"), "size": "M", "qty": 2, "price": 1}]}).get_json()
        self.assertEqual(r["subtotal"], 2398); self.assertEqual(r["shipping"], 0); self.assertEqual(r["lines"][0]["unit"], 1199)
    def test_free_shipping_progress(self):
        r = self.post_json("/api/cart/price", {"items": [{"id": self.pid("cotton-stole"), "size": "One size", "qty": 1}]}).get_json()
        self.assertEqual((r["shipping"], r["free_ship_left"], r["total"]), (79, 400, 678))


class TestCheckout(Base):
    def test_cod_order_reserves_stock_and_reprices(self):
        stock0 = self.q("SELECT qty FROM stock WHERE product_id=? AND size='M'", self.pid("block-print-kurti"))[0]["qty"]
        r = self.post_json("/api/checkout", {"items": [{"id": self.pid("block-print-kurti"), "size": "M", "qty": 2, "unit": 1}], "customer": CUST, "method": "cod", "total": 1})
        self.assertEqual(r.status_code, 201)
        o = self.q("SELECT * FROM orders")[0]
        self.assertEqual((o["subtotal"], o["shipping"], o["total"], o["payment_status"], o["phone"]), (2398, 0, 2398, "cod", "9876543210"))
        self.assertEqual(self.q("SELECT qty FROM stock WHERE product_id=? AND size='M'", self.pid("block-print-kurti"))[0]["qty"], stock0 - 2)
        self.assertRegex(o["number"], r"^LL-[A-Z2-9]{10}$")
    def test_cannot_oversell(self):
        r = self.order("embroidered-anarkali", "S", 5)       # only 4 in stock
        self.assertEqual(r.status_code, 409); self.assertEqual(self.q("SELECT COUNT(*) c FROM orders")[0]["c"], 0)
        self.assertEqual(self.q("SELECT qty FROM stock WHERE product_id=? AND size='S'", self.pid("embroidered-anarkali"))[0]["qty"], 4)
    def test_last_item_goes_to_one_buyer(self):
        for _ in range(4): self.assertEqual(self.order("embroidered-anarkali", "M", 1).status_code, 201)
        self.assertEqual(self.order("embroidered-anarkali", "M", 1).status_code, 409)
        self.assertEqual(self.q("SELECT qty FROM stock WHERE product_id=? AND size='M'", self.pid("embroidered-anarkali"))[0]["qty"], 0)
    def test_validation_errors_per_field(self):
        r = self.order(cust={**CUST, "phone": "123", "pincode": "12", "email": "bad"})
        self.assertEqual(r.status_code, 400); self.assertEqual(set(r.get_json()["fields"]), {"phone", "pincode", "email"})
        self.assertEqual(self.q("SELECT COUNT(*) c FROM orders")[0]["c"], 0)
    def test_bad_items_rejected(self):
        for items in ([], "x", [{"id": "a", "size": "M", "qty": 1}], [{"id": 1, "size": "M", "qty": 0}], [{"id": 1, "size": "M", "qty": 11}], [{"id": 9999, "size": "M", "qty": 1}], [{"id": self.pid("block-print-kurti"), "size": "XXL", "qty": 1}]):
            r = self.post_json("/api/checkout", {"items": items, "customer": CUST, "method": "cod"})
            self.assertIn(r.status_code, (400, 409), items)
    def test_duplicate_lines_merge_and_cap(self):
        it = {"id": self.pid("block-print-kurti"), "size": "M", "qty": 6}
        self.assertEqual(self.post_json("/api/checkout", {"items": [it, it], "customer": CUST, "method": "cod"}).status_code, 400)
    def test_csrf_required(self):
        self.assertEqual(self.c.post("/api/checkout", json={}).status_code, 400)
        self.assertEqual(self.c.post("/contact/", data={"name": "a"}).status_code, 400)
    def test_checkout_rate_limit(self):
        self.app.config["X"] = 1
        codes = [self.order(qty=1, size="L").status_code for _ in range(11)]
        self.assertEqual(codes[-1], 429)
    def test_order_page_hides_personal_data(self):
        n = self.order().get_json()["number"]
        h = self.c.get("/order/" + n).get_data(as_text=True)
        self.assertIn(n, h); self.assertNotIn("9876543210", h); self.assertNotIn("Sample Street", h); self.assertNotIn("buyer@example.com", h)
        self.assertEqual(self.c.get("/order/LL-NOTREAL").status_code, 404)


class TestOnlinePayment(Base):
    def place(self):
        r = self.order(method="online"); self.assertEqual(r.status_code, 201)
        o = self.q("SELECT * FROM orders ORDER BY id DESC")[0]; return o
    def test_signature_rule(self):
        s = payments.sign("secret", "order_1", "pay_1"); self.assertTrue(payments.verify("secret", "order_1", "pay_1", s))
        self.assertFalse(payments.verify("secret", "order_1", "pay_2", s)); self.assertFalse(payments.verify("other", "order_1", "pay_1", s)); self.assertFalse(payments.verify("secret", "order_1", "pay_1", ""))
    def test_valid_payment_marks_paid_and_replay_is_safe(self):
        o = self.place(); self.assertEqual(o["payment_status"], "pending")
        sig = payments.sign(KEY, o["gateway_order_id"], "pay_x")
        body = {"gateway_order_id": o["gateway_order_id"], "payment_id": "pay_x", "signature": sig}
        self.assertEqual(self.c.post("/api/payment/verify", json=body).status_code, 200)
        self.assertEqual(self.q("SELECT payment_status FROM orders WHERE id=?", o["id"])[0][0], "paid")
        self.assertEqual(self.c.post("/api/payment/verify", json=body).status_code, 200)       # same payment again: harmless
        other = {**body, "payment_id": "pay_y", "signature": payments.sign(KEY, o["gateway_order_id"], "pay_y")}
        self.assertEqual(self.c.post("/api/payment/verify", json=other).status_code, 409)       # a different payment cannot replace it
        self.assertEqual(self.q("SELECT gateway_payment_id FROM orders WHERE id=?", o["id"])[0][0], "pay_x")
    def test_forged_signature_rejected(self):
        o = self.place()
        r = self.c.post("/api/payment/verify", json={"gateway_order_id": o["gateway_order_id"], "payment_id": "pay_x", "signature": "0" * 64})
        self.assertEqual(r.status_code, 400); self.assertEqual(self.q("SELECT payment_status FROM orders WHERE id=?", o["id"])[0][0], "pending")
        self.assertEqual(self.c.post("/api/payment/verify", json={"gateway_order_id": "nope", "payment_id": "p", "signature": "s"}).status_code, 404)
    def test_test_gateway_flow(self):
        o = self.place()
        self.assertEqual(self.c.get("/pay/" + o["number"]).status_code, 200)
        self.c.post(f"/pay/{o['number']}/complete", data={"outcome": "success", "csrf_token": self.token()})
        self.assertEqual(self.q("SELECT payment_status FROM orders WHERE id=?", o["id"])[0][0], "paid")
    def test_failed_payment_cancels_and_restocks(self):
        before = self.q("SELECT qty FROM stock WHERE product_id=? AND size='M'", self.pid("block-print-kurti"))[0][0]
        o = self.place()
        self.c.post(f"/pay/{o['number']}/complete", data={"outcome": "fail", "csrf_token": self.token()})
        row = self.q("SELECT * FROM orders WHERE id=?", o["id"])[0]
        self.assertEqual((row["cancelled"], row["payment_status"]), (1, "failed"))
        self.assertEqual(self.q("SELECT qty FROM stock WHERE product_id=? AND size='M'", self.pid("block-print-kurti"))[0][0], before)
    def test_unpaid_order_expires_and_returns_stock(self):
        before = self.q("SELECT qty FROM stock WHERE product_id=? AND size='M'", self.pid("block-print-kurti"))[0][0]
        o = self.place(); self.clock.t += timedelta(minutes=31)
        self.order(size="L")                                  # any checkout triggers the release
        self.assertEqual(self.q("SELECT cancelled FROM orders WHERE id=?", o["id"])[0][0], 1)
        self.assertEqual(self.q("SELECT qty FROM stock WHERE product_id=? AND size='M'", self.pid("block-print-kurti"))[0][0], before)
    def test_late_payment_for_cancelled_order_refused(self):
        o = self.place(); self.clock.t += timedelta(minutes=31); self.order(size="L")
        r = self.c.post("/api/payment/verify", json={"gateway_order_id": o["gateway_order_id"], "payment_id": "p", "signature": payments.sign(KEY, o["gateway_order_id"], "p")})
        self.assertEqual(r.status_code, 409)
    def test_gateway_failure_rolls_back(self):
        before = self.q("SELECT SUM(qty) FROM stock")[0][0]
        def boom(*a): raise OSError("down")
        self.app.gateway.create_order = boom
        self.assertEqual(self.order(method="online").status_code, 502)
        self.assertEqual(self.q("SELECT SUM(qty) FROM stock")[0][0], before); self.assertEqual(self.q("SELECT COUNT(*) FROM orders")[0][0], 0)
    def test_razorpay_adapter_builds_correct_request(self):
        seen = {}
        class R:
            def __enter__(s): return s
            def __exit__(s, *a): pass
            def read(s): return b'{"id": "order_rzp_1"}'
        def opener(req, timeout): seen["req"], seen["t"] = req, timeout; return R()
        g = payments.RazorpayGateway("rzp_test_x", "sec", opener)
        self.assertEqual(g.create_order(1199, "LL-1"), "order_rzp_1")
        self.assertEqual(json.loads(seen["req"].data), {"amount": 119900, "currency": "INR", "receipt": "LL-1"})
        self.assertTrue(seen["req"].get_header("Authorization").startswith("Basic "))
        with self.assertRaises(RuntimeError): payments.get_gateway({"PAYMENT_GATEWAY": "razorpay"})


class TestSeller(Base):
    def test_requires_login(self):
        for u in ("/seller/", "/seller/orders", "/seller/orders.csv", "/seller/products", "/seller/messages"):
            r = self.c.get(u); self.assertEqual(r.status_code, 302, u); self.assertIn("/seller/login", r.headers["Location"])
        self.assertEqual(self.c.post("/seller/products/1/delete", data={"csrf_token": self.token()}).status_code, 302)
    def test_wrong_password_and_rate_limit(self):
        c = self.app.test_client()
        self.assertEqual(c.post("/seller/login", data={"password": "nope", "csrf_token": self.token(c)}).status_code, 401)
        codes = [c.post("/seller/login", data={"password": "nope", "csrf_token": self.token(c)}).status_code for _ in range(9)]
        self.assertEqual(codes[-1], 429)
    def test_dashboard_and_advance_flow(self):
        n = self.order().get_json()["number"]; s = self.seller()
        oid = self.q("SELECT id FROM orders")[0][0]
        self.assertIn("Seller dashboard", s.get("/seller/").get_data(as_text=True))
        for _ in range(5): self.spost(s, f"/seller/orders/{oid}/advance")
        o = self.q("SELECT * FROM orders")[0]
        self.assertEqual((o["stage_index"], o["payment_status"]), (5, "paid"))        # COD is marked paid on delivery
        self.spost(s, f"/seller/orders/{oid}/advance"); self.assertEqual(self.q("SELECT stage_index FROM orders")[0][0], 5)
    def test_online_unpaid_cannot_advance(self):
        self.order(method="online"); s = self.seller(); oid = self.q("SELECT id FROM orders")[0][0]
        self.assertEqual(self.spost(s, f"/seller/orders/{oid}/advance").status_code, 409)
    def test_cancel_before_ship_restocks_and_only_before(self):
        before = self.q("SELECT qty FROM stock WHERE product_id=? AND size='M'", self.pid("block-print-kurti"))[0][0]
        self.order(qty=2); s = self.seller(); oid = self.q("SELECT id FROM orders")[0][0]
        self.spost(s, f"/seller/orders/{oid}/cancel", reason="Customer asked")
        self.assertEqual(self.q("SELECT cancelled FROM orders")[0][0], 1)
        self.assertEqual(self.q("SELECT qty FROM stock WHERE product_id=? AND size='M'", self.pid("block-print-kurti"))[0][0], before)
        self.spost(s, f"/seller/orders/{oid}/cancel")                                  # second cancel must not restock twice
        self.assertEqual(self.q("SELECT qty FROM stock WHERE product_id=? AND size='M'", self.pid("block-print-kurti"))[0][0], before)
        self.order(); oid2 = self.q("SELECT id FROM orders ORDER BY id DESC")[0][0]
        for _ in range(3): self.spost(s, f"/seller/orders/{oid2}/advance")
        self.assertEqual(self.spost(s, f"/seller/orders/{oid2}/cancel").status_code, 409)
    def test_paid_online_cancel_marks_refund_due(self):
        o = self.order(method="online"); row = self.q("SELECT * FROM orders")[0]
        self.c.post("/api/payment/verify", json={"gateway_order_id": row["gateway_order_id"], "payment_id": "p1", "signature": payments.sign(KEY, row["gateway_order_id"], "p1")})
        s = self.seller(); self.spost(s, f"/seller/orders/{row['id']}/cancel")
        self.assertEqual(self.q("SELECT payment_status FROM orders")[0][0], "refund_due")
    def test_orders_filter_and_csv_is_formula_safe(self):
        self.order(cust={**CUST, "name": "=HYPERLINK(\"http://x\")"}); self.order(size="L"); s = self.seller()
        self.assertEqual(len(self.q("SELECT * FROM orders")), 2)
        csvtxt = s.get("/seller/orders.csv").get_data(as_text=True)
        self.assertIn("'=HYPERLINK", csvtxt); self.assertNotIn(",=HYPERLINK", csvtxt)
        self.assertIn("LL-", s.get("/seller/orders?q=Test").get_data(as_text=True))
        self.assertIn("No orders match", s.get("/seller/orders?q=zzzz").get_data(as_text=True))
    def test_whatsapp_link_and_html_escaping(self):
        self.order(cust={**CUST, "name": "<script>alert(1)</script>"}); s = self.seller(); oid = self.q("SELECT id FROM orders")[0][0]
        h = s.get(f"/seller/orders/{oid}").get_data(as_text=True)
        self.assertIn("https://wa.me/919876543210", h); self.assertNotIn("<script>alert(1)</script>", h)
    def test_messages_saved_and_honeypot(self):
        t = self.token()
        self.c.post("/contact/", data={"name": "Asha", "email": "a@example.com", "message": "Where is my order?", "csrf_token": t})
        self.c.post("/contact/", data={"name": "Bot", "email": "b@example.com", "message": "buy pills", "website": "http://x", "csrf_token": t})
        self.assertEqual(self.c.post("/contact/", data={"name": "A", "email": "bad", "message": "x", "csrf_token": t}).status_code, 400)
        h = self.seller().get("/seller/messages").get_data(as_text=True)
        self.assertIn("Where is my order?", h); self.assertNotIn("buy pills", h)


class TestProducts(Base):
    def form(self, **kw):
        d = {"name": "Test Kurta", "category": "mens", "art_style": "Plain", "price": "1200", "discount": "10", "description": "A test product.", "stock_S": "2", "stock_M": "3", "stock_L": "0", "stock_XL": "1", "photo": (io.BytesIO(PNG), "p.png")}
        d.update(kw); return d
    def add(self, s, **kw):
        return s.post("/seller/products", data={**self.form(**kw), "csrf_token": self.token(s)}, content_type="multipart/form-data")
    def test_add_product_with_photo(self):
        s = self.seller(); self.assertEqual(self.add(s).status_code, 302)
        p = self.q("SELECT * FROM products WHERE name='Test Kurta'")[0]
        self.assertRegex(p["image"], r"^[0-9a-f]{20}\.png$"); self.assertEqual(self.q("SELECT SUM(qty) FROM stock WHERE product_id=?", p["id"])[0][0], 6)
        self.assertEqual(self.c.get("/media/" + p["image"]).status_code, 200)
        self.assertEqual(self.c.get("/product/test-kurta/").status_code, 200)
    def test_fake_image_rejected(self):
        s = self.seller(); r = self.add(s, photo=(io.BytesIO(b"<?php echo 1; ?>"), "shell.png"))
        self.assertEqual(r.status_code, 400); self.assertEqual(self.q("SELECT COUNT(*) FROM products WHERE name='Test Kurta'")[0][0], 0)
        self.assertEqual(os.listdir(os.path.join(self.tmp.name, "up")), [])
    def test_oversize_rejected(self):
        s = self.seller(); r = self.add(s, photo=(io.BytesIO(PNG + b"0" * (2 * 1024 * 1024)), "big.png"))
        self.assertIn(r.status_code, (400, 413))
    def test_field_validation(self):
        s = self.seller()
        for kw in ({"price": "abc"}, {"price": "0"}, {"discount": "95"}, {"name": "x"}, {"category": "nope"}, {"art_style": "nope"}, {"stock_S": "-1"}, {"description": "no"}):
            self.assertEqual(self.add(s, **kw).status_code, 400, kw)
    def test_path_traversal_blocked(self):
        for n in ("../app.py", "..%2Fapp.py", "a.png", "x/../y.png"): self.assertEqual(self.c.get("/media/" + n).status_code, 404, n)
    def test_delete_rules(self):
        s = self.seller(); self.add(s); pid = self.q("SELECT id, image FROM products WHERE name='Test Kurta'")[0]
        self.spost(s, f"/seller/products/{pid['id']}/delete")
        self.assertEqual(self.q("SELECT COUNT(*) FROM products WHERE id=?", pid["id"])[0][0], 0)
        self.assertFalse(os.path.exists(os.path.join(self.tmp.name, "up", pid["image"])))
        self.order(); bk = self.pid("block-print-kurti"); self.spost(s, f"/seller/products/{bk}/delete")
        self.assertEqual(self.q("SELECT active FROM products WHERE id=?", bk)[0][0], 0)          # ordered before: hidden, not erased
        self.assertEqual(self.c.get("/product/block-print-kurti/").status_code, 404)
        self.assertEqual(len(self.q("SELECT * FROM order_lines")), 1)


if __name__ == "__main__":
    unittest.main()

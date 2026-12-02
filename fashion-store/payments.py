"""Payment gateways behind one small interface.

TestGateway     built in, works offline: used for the demo and in all tests. It signs payments with HMAC-SHA256 exactly the way
                Razorpay documents it, so the verification code is exercised for real.
RazorpayGateway server side adapter (create order over HTTPS, verify signature). It is NOT tested against the live Razorpay service
                here (no account or keys were available). The browser side (Razorpay's checkout script) is not included either.
                Try it with Razorpay TEST keys first and read their current API documentation before going live.

Signature rule (same for both): signature = HMAC_SHA256(key = secret, message = gateway_order_id + "|" + payment_id), hex encoded.
Amounts are always rupees in the app and paise (integer) at the gateway.
"""
import base64
import hashlib
import hmac
import json
import secrets
import urllib.request


def sign(secret, gateway_order_id, payment_id):
    return hmac.new(secret.encode(), f"{gateway_order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()


def verify(secret, gateway_order_id, payment_id, signature):
    return bool(signature) and hmac.compare_digest(sign(secret, gateway_order_id, payment_id), str(signature))


class TestGateway:
    name = "test"

    def __init__(self, secret):
        self.secret = secret

    def create_order(self, amount_rupees, receipt):
        return "order_test_" + secrets.token_hex(8)

    def verify(self, gateway_order_id, payment_id, signature):
        return verify(self.secret, gateway_order_id, payment_id, signature)


class RazorpayGateway:
    name = "razorpay"

    def __init__(self, key_id, key_secret, opener=urllib.request.urlopen):
        self.key_id, self.secret, self._open = key_id, key_secret, opener

    def create_order(self, amount_rupees, receipt):
        body = json.dumps({"amount": int(round(amount_rupees * 100)), "currency": "INR", "receipt": receipt}).encode()
        req = urllib.request.Request("https://api.razorpay.com/v1/orders", data=body, method="POST")
        req.add_header("Content-Type", "application/json")
        req.add_header("Authorization", "Basic " + base64.b64encode(f"{self.key_id}:{self.secret}".encode()).decode())
        with self._open(req, timeout=15) as r:
            return json.loads(r.read().decode())["id"]

    def verify(self, gateway_order_id, payment_id, signature):
        return verify(self.secret, gateway_order_id, payment_id, signature)


def get_gateway(cfg):
    kind = cfg.get("PAYMENT_GATEWAY", "test")
    if kind == "razorpay":
        if not cfg.get("RAZORPAY_KEY_ID") or not cfg.get("RAZORPAY_KEY_SECRET"):
            raise RuntimeError("PAYMENT_GATEWAY=razorpay needs RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.")
        return RazorpayGateway(cfg["RAZORPAY_KEY_ID"], cfg["RAZORPAY_KEY_SECRET"])
    return TestGateway(cfg["SECRET_KEY"])

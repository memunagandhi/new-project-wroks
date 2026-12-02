import crypto from "node:crypto";

export const COOKIE = "admin_session";
const TTL_MS = 8 * 3600e3;
const prod = process.env.NODE_ENV === "production";

// In production the admin password and session secret MUST be set; no weak defaults.
export const configured = () => !prod || Boolean(process.env.ADMIN_PASSWORD && process.env.SESSION_SECRET);
const secret = () => process.env.SESSION_SECRET || "dev-only-secret";
const password = () => process.env.ADMIN_PASSWORD || "admin123";
const sign = (v) => crypto.createHmac("sha256", secret()).update(v).digest("hex");

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export const checkPassword = (p) => safeEqual(sign(String(p)), sign(password()));
export const makeToken = () => { const exp = String(Date.now() + TTL_MS); return `${exp}.${sign(exp)}`; };
export function isAdmin(req) {
  const t = req.cookies.get(COOKIE)?.value;
  if (!t) return false;
  const [exp, sig] = t.split(".");
  return Boolean(exp && sig && safeEqual(sig, sign(exp)) && Number(exp) > Date.now());
}
export const cookieOptions = { httpOnly: true, sameSite: "lax", secure: prod, path: "/", maxAge: TTL_MS / 1000 };

// tiny in-memory login throttle: 8 attempts / 10 min per IP
const tries = new Map();
export function throttled(ip) {
  const now = Date.now(), rec = (tries.get(ip) || []).filter((t) => now - t < 600e3);
  rec.push(now); tries.set(ip, rec);
  return rec.length > 8;
}

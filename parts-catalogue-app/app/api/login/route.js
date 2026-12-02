import { NextResponse } from "next/server";
import { COOKIE, checkPassword, configured, cookieOptions, isAdmin, makeToken, throttled } from "@/lib/auth";

export async function GET(req) {
  return NextResponse.json({ admin: isAdmin(req) });
}

export async function POST(req) {
  if (!configured()) return NextResponse.json({ error: "Server is missing ADMIN_PASSWORD / SESSION_SECRET" }, { status: 500 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (throttled(ip)) return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  const b = await req.json().catch(() => null);
  if (!b || !checkPassword(b.password ?? "")) return NextResponse.json({ error: "Wrong password" }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, makeToken(), cookieOptions);
  return res;
}

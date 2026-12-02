import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/auth";

const STATUSES = ["New", "Quoted", "Won", "Lost"];

export async function PATCH(req, { params }) {
  if (!isAdmin(req)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const { id } = await params;
  const b = await req.json().catch(() => null);
  if (!b || !STATUSES.includes(b.status)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  const r = db.prepare("UPDATE quotes SET status=? WHERE id=?").run(b.status, Number(id));
  return r.changes ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

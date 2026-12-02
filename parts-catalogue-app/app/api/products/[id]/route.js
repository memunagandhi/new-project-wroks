import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isAdmin } from "@/lib/auth";
import { validateProduct } from "@/lib/validate";

export async function PUT(req, { params }) {
  if (!isAdmin(req)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const { id } = await params;
  const { error, value } = validateProduct(await req.json().catch(() => null));
  if (error) return NextResponse.json({ error }, { status: 400 });
  try {
    const r = db.prepare("UPDATE products SET sku=?,name=?,app=?,cat=?,mat=?,specs=? WHERE id=?")
      .run(value.sku, value.name, value.app, value.cat, value.mat, JSON.stringify(value.specs), Number(id));
    if (!r.changes) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (/UNIQUE/.test(e.message)) return NextResponse.json({ error: "SKU already exists" }, { status: 409 });
    throw e;
  }
}

export async function DELETE(req, { params }) {
  if (!isAdmin(req)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const { id } = await params;
  const r = db.prepare("DELETE FROM products WHERE id=?").run(Number(id));
  return r.changes ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

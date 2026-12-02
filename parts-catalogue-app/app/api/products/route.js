import { NextResponse } from "next/server";
import { db, parseProduct } from "@/lib/db";
import { isAdmin } from "@/lib/auth";
import { validateProduct } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const q = (sp.get("q") || "").trim().toLowerCase();
  const filters = ["app", "cat", "mat"].map((k) => [k, sp.getAll(k)]).filter(([, v]) => v.length);

  let rows = db.prepare("SELECT * FROM products ORDER BY name").all().map(parseProduct);
  const facets = {};
  for (const k of ["app", "cat", "mat"]) facets[k] = [...new Set(rows.map((r) => r[k]))].sort();

  rows = rows.filter((r) => filters.every(([k, v]) => v.includes(r[k])));
  if (q) rows = rows.filter((r) => [r.sku, r.name, r.app, r.cat, r.mat, ...Object.values(r.specs)].join(" ").toLowerCase().includes(q));
  return NextResponse.json({ products: rows, facets });
}

export async function POST(req) {
  if (!isAdmin(req)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const { error, value } = validateProduct(await req.json().catch(() => null));
  if (error) return NextResponse.json({ error }, { status: 400 });
  try {
    const r = db.prepare("INSERT INTO products (sku,name,app,cat,mat,specs) VALUES (?,?,?,?,?,?)")
      .run(value.sku, value.name, value.app, value.cat, value.mat, JSON.stringify(value.specs));
    return NextResponse.json({ id: Number(r.lastInsertRowid) }, { status: 201 });
  } catch (e) {
    if (/UNIQUE/.test(e.message)) return NextResponse.json({ error: "SKU already exists" }, { status: 409 });
    throw e;
  }
}

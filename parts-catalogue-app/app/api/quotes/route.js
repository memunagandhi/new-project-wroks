import { NextResponse } from "next/server";
import { db, parseProduct } from "@/lib/db";
import { isAdmin } from "@/lib/auth";
import { validateQuote } from "@/lib/validate";
import { sendMail } from "@/lib/mail";

export const dynamic = "force-dynamic";

// Admin: list quote requests
export async function GET(req) {
  if (!isAdmin(req)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  return NextResponse.json({ quotes: db.prepare("SELECT * FROM quotes ORDER BY id DESC").all() });
}

// Public: submit a quote request (product-aware)
export async function POST(req) {
  const { error, value } = validateQuote(await req.json().catch(() => null));
  if (error) return NextResponse.json({ error }, { status: 400 });

  const row = db.prepare("SELECT * FROM products WHERE id=?").get(value.productId);
  if (!row) return NextResponse.json({ error: "Product not found" }, { status: 404 });
  const p = parseProduct(row);

  const r = db.prepare("INSERT INTO quotes (product_id,sku,product_name,name,company,email,qty,lead,notes) VALUES (?,?,?,?,?,?,?,?,?)")
    .run(p.id, p.sku, p.name, value.name, value.company, value.email, value.qty, value.lead, value.notes);
  const id = Number(r.lastInsertRowid);

  const specs = Object.entries(p.specs).map(([k, v]) => `  ${k}: ${v}`).join("\n");
  // Emails are best-effort: the quote is already saved even if SMTP is down.
  await sendMail({
    to: process.env.QUOTE_TO, replyTo: value.email,
    subject: `Quote request #${id}: ${p.sku} x ${value.qty}`,
    text: `New quote request #${id}\n\nProduct: ${p.name} (${p.sku})\n${specs}\n\nQuantity: ${value.qty}\nLead time: ${value.lead}\n\nFrom: ${value.name}, ${value.company} <${value.email}>\nNotes: ${value.notes || "-"}\n`,
  });
  await sendMail({
    to: value.email,
    subject: `We received your quote request #${id}`,
    text: `Hi ${value.name},\n\nThanks for your request for ${value.qty} x ${p.name} (${p.sku}). Our team will reply with pricing shortly.\n\nReference: #${id}\n`,
  });
  return NextResponse.json({ id }, { status: 201 });
}

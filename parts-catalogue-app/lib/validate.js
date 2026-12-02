const str = (v, max) => (typeof v === "string" && v.trim().length > 0 && v.trim().length <= max ? v.trim() : null);

export function validateProduct(b) {
  if (!b || typeof b !== "object") return { error: "Invalid body" };
  const v = { sku: str(b.sku, 40), name: str(b.name, 120), app: str(b.app, 60), cat: str(b.cat, 60), mat: str(b.mat, 60) };
  for (const [k, val] of Object.entries(v)) if (!val) return { error: `Field "${k}" is required` };
  const specs = {};
  if (b.specs && typeof b.specs === "object" && !Array.isArray(b.specs)) {
    const entries = Object.entries(b.specs).slice(0, 20);
    for (const [k, val] of entries) {
      const kk = str(k, 40), vv = str(String(val), 80);
      if (kk && vv) specs[kk] = vv;
    }
  }
  return { value: { ...v, specs } };
}

export function validateQuote(b) {
  if (!b || typeof b !== "object") return { error: "Invalid body" };
  const v = { name: str(b.name, 80), company: str(b.company, 100), email: str(b.email, 120), lead: str(b.lead, 40) };
  for (const [k, val] of Object.entries(v)) if (!val) return { error: `Field "${k}" is required` };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return { error: "Please enter a valid email" };
  const qty = Number(b.qty);
  if (!Number.isInteger(qty) || qty < 1 || qty > 1_000_000) return { error: "Quantity must be a whole number of 1 or more" };
  const productId = Number(b.productId);
  if (!Number.isInteger(productId)) return { error: "Product is required" };
  const notes = typeof b.notes === "string" ? b.notes.trim().slice(0, 1000) : "";
  return { value: { ...v, qty, productId, notes } };
}

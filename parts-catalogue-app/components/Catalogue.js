"use client";
import { useEffect, useMemo, useState } from "react";

const FACETS = [["app", "Application"], ["cat", "Category"], ["mat", "Material"]];

export default function Catalogue() {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState({ app: [], cat: [], mat: [] });
  const [data, setData] = useState({ products: [], facets: { app: [], cat: [], mat: [] } });
  const [loading, setLoading] = useState(true);
  const [cmp, setCmp] = useState([]);
  const [showCmp, setShowCmp] = useState(false);
  const [quoteFor, setQuoteFor] = useState(null);

  useEffect(() => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    for (const k of Object.keys(sel)) sel[k].forEach((v) => params.append(k, v));
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch("/api/products?" + params, { signal: ctl.signal })
        .then((r) => r.json()).then((d) => { setData(d); setLoading(false); })
        .catch(() => {});
    }, 200); // debounce typing
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q, sel]);

  const toggle = (k, v) => setSel((s) => ({ ...s, [k]: s[k].includes(v) ? s[k].filter((x) => x !== v) : [...s[k], v] }));
  const toggleCmp = (p) => setCmp((c) => c.some((x) => x.id === p.id) ? c.filter((x) => x.id !== p.id) : c.length < 4 ? [...c, p] : (alert("Compare up to 4 products."), c));

  return (
    <>
      <section className="hero">
        <h1>Find the right part. Compare specs. Request a quote.</h1>
        <p>Products grouped by application, with key specifications up front and quote requests that carry the product context.</p>
        <div style={{ maxWidth: 640 }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search part name, SKU, material, e.g. 'stainless' or 'BRG-6204'" />
        </div>
      </section>
      <div className="wrap">
        <aside>
          {FACETS.map(([k, label], i) => (
            <div key={k} style={{ marginTop: i ? 16 : 0 }}>
              <h3>{label}</h3>
              {data.facets[k].map((v) => (
                <label key={v}><input type="checkbox" checked={sel[k].includes(v)} onChange={() => toggle(k, v)} /> {v}</label>
              ))}
            </div>
          ))}
          <button className="ghost" style={{ marginTop: 14 }} onClick={() => { setSel({ app: [], cat: [], mat: [] }); setQ(""); }}>Reset filters</button>
        </aside>
        <main>
          <div className="bar">
            <span>{loading ? "Loading…" : `${data.products.length} products`}</span>
            <button className="ghost" onClick={() => cmp.length >= 2 ? setShowCmp(true) : alert("Select at least 2 products to compare.")}>Compare ({cmp.length})</button>
          </div>
          <div className="grid">
            {data.products.map((p) => (
              <div className="card" key={p.id}>
                <span className="tag">{p.app}</span>
                <h4>{p.name}</h4>
                <div className="sku">{p.sku} · {p.cat} · {p.mat}</div>
                <table className="spec"><tbody>{Object.entries(p.specs).map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>
                <div className="row">
                  <button onClick={() => setQuoteFor(p)}>Request quote</button>
                  <button className="ghost" onClick={() => toggleCmp(p)}>{cmp.some((x) => x.id === p.id) ? "✓ Added" : "Compare"}</button>
                </div>
              </div>
            ))}
            {!loading && !data.products.length && <p>No products match. Try clearing filters.</p>}
          </div>
        </main>
      </div>
      {showCmp && <Compare items={cmp} onClose={() => setShowCmp(false)} />}
      {quoteFor && <QuoteModal product={quoteFor} onClose={() => setQuoteFor(null)} />}
    </>
  );
}

function Compare({ items, onClose }) {
  const keys = useMemo(() => [...new Set(items.flatMap((p) => Object.keys(p.specs)))], [items]);
  const rows = [["Name", (p) => p.name], ["Application", (p) => p.app], ["Material", (p) => p.mat], ...keys.map((k) => [k, (p) => p.specs[k] || "—"])];
  return (
    <div className="modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="box">
        <h2>Compare specifications</h2>
        <table className="cmp"><tbody>
          <tr><th></th>{items.map((p) => <th key={p.id}>{p.sku}</th>)}</tr>
          {rows.map(([l, f]) => <tr key={l}><th>{l}</th>{items.map((p) => <td key={p.id}>{f(p)}</td>)}</tr>)}
        </tbody></table>
        <button className="ghost" style={{ marginTop: 12 }} onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

function QuoteModal({ product, onClose }) {
  const [form, setForm] = useState({ name: "", company: "", email: "", qty: "", lead: "Standard lead time", notes: "" });
  const [state, setState] = useState({ busy: false, error: "", id: null });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setState({ busy: true, error: "", id: null });
    const res = await fetch("/api/quotes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, productId: product.id }) });
    const d = await res.json().catch(() => ({}));
    setState(res.ok ? { busy: false, error: "", id: d.id } : { busy: false, error: d.error || "Something went wrong", id: null });
  }

  return (
    <div className="modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="box">
        <h2>Request a quote</h2>
        <div className="ctx"><b>{product.name}</b> ({product.sku})<br />{Object.entries(product.specs).map(([k, v]) => `${k}: ${v}`).join(" · ")}</div>
        {state.id ? (
          <>
            <p className="ok">Thanks {form.name} — your request #{state.id} has been received. We will reply shortly.</p>
            <button className="ghost" onClick={onClose}>Close</button>
          </>
        ) : (
          <form onSubmit={submit} style={{ marginTop: 12 }}>
            <input placeholder="Your name" value={form.name} onChange={set("name")} required />
            <input placeholder="Company" value={form.company} onChange={set("company")} required />
            <input type="email" placeholder="Work email" value={form.email} onChange={set("email")} required />
            <input type="number" min="1" placeholder="Quantity" value={form.qty} onChange={set("qty")} required />
            <select value={form.lead} onChange={set("lead")}><option>Standard lead time</option><option>Urgent (under 7 days)</option><option>Scheduled / recurring order</option></select>
            <textarea rows="3" placeholder="Notes (tolerances, certificates, delivery location)" value={form.notes} onChange={set("notes")} />
            <div className="err">{state.error}</div>
            <div className="row">
              <button disabled={state.busy}>{state.busy ? "Sending…" : "Send request"}</button>
              <button type="button" className="ghost" onClick={onClose}>Cancel</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

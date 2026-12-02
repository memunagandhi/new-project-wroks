"use client";
import { useCallback, useEffect, useState } from "react";

const EMPTY = { id: null, sku: "", name: "", app: "", cat: "", mat: "", specsText: "" };
const specsToText = (s) => Object.entries(s).map(([k, v]) => `${k}: ${v}`).join("\n");
const textToSpecs = (t) => Object.fromEntries(t.split("\n").map((l) => l.split(/:(.*)/s).slice(0, 2).map((x) => x.trim())).filter(([k, v]) => k && v));

export default function Admin() {
  const [authed, setAuthed] = useState(null); // null = checking
  const [tab, setTab] = useState("products");

  useEffect(() => { fetch("/api/login").then((r) => r.json()).then((d) => setAuthed(d.admin)); }, []);
  if (authed === null) return <div className="admin">Loading…</div>;
  if (!authed) return <Login onDone={() => setAuthed(true)} />;

  return (
    <div className="admin">
      <div className="bar">
        <h2 style={{ margin: 0, color: "var(--ink)" }}>Catalogue admin</h2>
        <span><a href="/">← Catalogue</a> · <a href="#" onClick={async (e) => { e.preventDefault(); await fetch("/api/logout", { method: "POST" }); setAuthed(false); }}>Log out</a></span>
      </div>
      <div className="tabs">
        {["products", "quotes"].map((t) => <button key={t} className={tab === t ? "" : "ghost"} onClick={() => setTab(t)}>{t === "products" ? "Products" : "Quote requests"}</button>)}
      </div>
      {tab === "products" ? <Products /> : <Quotes />}
    </div>
  );
}

function Login({ onDone }) {
  const [pw, setPw] = useState(""); const [err, setErr] = useState("");
  async function go(e) {
    e.preventDefault();
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (r.ok) onDone(); else setErr((await r.json().catch(() => ({}))).error || "Login failed");
  }
  return (
    <div className="admin" style={{ maxWidth: 380, paddingTop: 80 }}>
      <form className="panel" onSubmit={go} style={{ display: "grid", gap: 10 }}>
        <h2 style={{ margin: 0 }}>Admin login</h2>
        <input type="password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
        <div className="err">{err}</div>
        <button>Log in</button>
      </form>
    </div>
  );
}

function Products() {
  const [list, setList] = useState([]);
  const [form, setForm] = useState(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => fetch("/api/products").then((r) => r.json()).then((d) => setList(d.products)), []);
  useEffect(() => { load(); }, [load]);

  async function save(e) {
    e.preventDefault(); setErr("");
    const body = JSON.stringify({ sku: form.sku, name: form.name, app: form.app, cat: form.cat, mat: form.mat, specs: textToSpecs(form.specsText) });
    const r = await fetch(form.id ? `/api/products/${form.id}` : "/api/products", { method: form.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body });
    if (r.ok) { setForm(null); load(); } else setErr((await r.json().catch(() => ({}))).error || "Save failed");
  }
  async function del(p) {
    if (!confirm(`Delete ${p.sku}?`)) return;
    await fetch(`/api/products/${p.id}`, { method: "DELETE" }); load();
  }
  const f = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });

  return (
    <div className="panel">
      <button onClick={() => { setErr(""); setForm({ ...EMPTY }); }}>+ Add product</button>
      <table className="list" style={{ marginTop: 12 }}><thead><tr><th>SKU</th><th>Name</th><th>Application</th><th>Category</th><th>Material</th><th></th></tr></thead>
        <tbody>{list.map((p) => (
          <tr key={p.id}><td>{p.sku}</td><td>{p.name}</td><td>{p.app}</td><td>{p.cat}</td><td>{p.mat}</td>
            <td style={{ whiteSpace: "nowrap" }}>
              <button className="ghost" onClick={() => { setErr(""); setForm({ ...p, specsText: specsToText(p.specs) }); }}>Edit</button>{" "}
              <button className="danger" onClick={() => del(p)}>Delete</button></td></tr>))}
        </tbody></table>
      {form && (
        <div className="modal" onClick={(e) => e.target === e.currentTarget && setForm(null)}>
          <div className="box"><h2>{form.id ? "Edit product" : "Add product"}</h2>
            <form onSubmit={save}>
              <input placeholder="SKU" {...f("sku")} required />
              <input placeholder="Name" {...f("name")} required />
              <input placeholder="Application (e.g. Hydraulics)" {...f("app")} required />
              <input placeholder="Category (e.g. Valves)" {...f("cat")} required />
              <input placeholder="Material" {...f("mat")} required />
              <textarea rows="6" placeholder={"Specs, one per line:\nBore: 20 mm\nPressure: PN40"} {...f("specsText")} />
              <div className="err">{err}</div>
              <div className="row"><button>Save</button><button type="button" className="ghost" onClick={() => setForm(null)}>Cancel</button></div>
            </form></div>
        </div>)}
    </div>
  );
}

function Quotes() {
  const [list, setList] = useState([]);
  const load = useCallback(() => fetch("/api/quotes").then((r) => r.json()).then((d) => setList(d.quotes || [])), []);
  useEffect(() => { load(); }, [load]);
  async function setStatus(id, status) {
    await fetch(`/api/quotes/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
    load();
  }
  return (
    <div className="panel">
      <table className="list"><thead><tr><th>#</th><th>Received</th><th>Product</th><th>Qty</th><th>Customer</th><th>Notes</th><th>Status</th></tr></thead>
        <tbody>{list.map((q) => (
          <tr key={q.id}><td>{q.id}</td><td>{q.created_at}</td><td>{q.product_name}<br /><small>{q.sku}</small></td><td>{q.qty}<br /><small>{q.lead}</small></td>
            <td>{q.name}<br />{q.company}<br /><a href={`mailto:${q.email}`}>{q.email}</a></td><td>{q.notes}</td>
            <td><select value={q.status} onChange={(e) => setStatus(q.id, e.target.value)}>{["New", "Quoted", "Won", "Lost"].map((s) => <option key={s}>{s}</option>)}</select></td></tr>))}
          {!list.length && <tr><td colSpan="7">No quote requests yet.</td></tr>}
        </tbody></table>
    </div>
  );
}

// Local SEO audit: location data checklist, branch page checks, business profile review.
// usage: node audit.js            (exit 1 if any ERROR)
const fs = require("fs");
const path = require("path");

const DIR = __dirname;
const S = JSON.parse(fs.readFileSync(path.join(DIR, "data", "locations.json"), "utf8"));
const P = JSON.parse(fs.readFileSync(path.join(DIR, "data", "profiles.json"), "utf8")).profiles;
const DIST = path.join(DIR, "dist");
const out = { "1 · Location data checklist": [], "2 · Branch page review": [], "3 · Business profile review": [] };
const add = (sec, level, where, msg) => out[sec].push([level, where, msg]);
const A = "1 · Location data checklist", B = "2 · Branch page review", C = "3 · Business profile review";

// ---------- 1. Location data checklist (the source of truth itself) ----------
const REQUIRED = ["slug", "name", "street", "city", "postcode", "phone", "email", "category", "hours", "services", "access", "about"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const CLAIMS = /\b(cures?|cured|guarantee[ds]?|best|#1|number one|100%|painless|miracle|risk-free|permanent(ly)?|no side effects|proven to|world-class|leading)\b/i;

const slugs = new Set(), phones = new Set();
for (const l of S.locations) {
  const w = l.slug || "(no slug)";
  for (const k of REQUIRED) if (l[k] === undefined || l[k] === "" || (Array.isArray(l[k]) && !l[k].length)) add(A, "ERROR", w, `Missing "${k}"`);
  if (slugs.has(l.slug)) add(A, "ERROR", w, "Duplicate slug"); slugs.add(l.slug);
  if (!/^\+\d[\d\s]{8,16}$/.test(l.phone || "")) add(A, "ERROR", w, `Phone "${l.phone}" is not in international format (+44 …)`);
  if (phones.has(l.phone)) add(A, "WARN", w, "Phone shared with another branch"); phones.add(l.phone);
  if (!S.allowedCategories.includes(l.category)) add(A, "ERROR", w, `Category "${l.category}" not in the approved list`);
  if (typeof l.lat !== "number" || typeof l.lng !== "number") add(A, "WARN", w, "Missing coordinates");
  for (const h of l.hours || []) {
    if (!h.days.every((d) => DAYS.includes(d))) add(A, "ERROR", w, "Invalid day name in hours");
    if (!(h.opens < h.closes)) add(A, "ERROR", w, `Opening time ${h.opens} is not before closing ${h.closes}`);
  }
  const covered = new Set((l.hours || []).flatMap((h) => h.days));
  const dupDays = (l.hours || []).flatMap((h) => h.days).length !== covered.size;
  if (dupDays) add(A, "ERROR", w, "A day appears in more than one hours block");
  // claims linter over every public text field
  const text = [l.about, ...(l.services || []).flatMap((s) => [s.name, s.description]), ...(l.access || [])].join(" . ");
  const m = text.match(CLAIMS);
  if (m) add(A, "ERROR", w, `Possible treatment/outcome claim: "${m[0]}" – avoid promises and superlatives`);
}

// ---------- 2. Branch pages ----------
const read = (rel) => { const f = path.join(DIST, rel); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };
const norm = (s) => String(s).toLowerCase().replace(/\broad\b/g, "rd").replace(/[^a-z0-9]+/g, " ").trim();
const digits = (s) => String(s).replace(/\D/g, "");
const titles = new Map(), descs = new Map();
if (!fs.existsSync(DIST)) add(B, "ERROR", "dist/", "Run node build.js first");
else {
  for (const l of S.locations) {
    const rel = `locations/${l.slug}/index.html`, html = read(rel), w = `/locations/${l.slug}/`;
    if (!html) { add(B, "ERROR", w, "Branch page missing"); continue; }
    const title = (html.match(/<title>([^<]*)/) || [])[1], desc = (html.match(/name="description" content="([^"]*)"/) || [])[1];
    for (const [map, v, label] of [[titles, title, "title"], [descs, desc, "meta description"]]) {
      if (!v) add(B, "ERROR", w, `Missing ${label}`);
      else { if (map.has(v)) add(B, "ERROR", w, `Duplicate ${label} (also ${map.get(v)})`); map.set(v, w); }
    }
    if (!html.includes(`href="https://www.example-clinic.org${w}"`) && !html.includes(`rel="canonical" href="${S.domain}${w}"`)) add(B, "ERROR", w, "Canonical missing or wrong");
    // schema NAP must equal the source of truth
    const ldm = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    let j = null; try { j = ldm && JSON.parse(ldm[1]); } catch { add(B, "ERROR", w, "Invalid JSON-LD"); }
    if (!j) add(B, "ERROR", w, "No MedicalClinic structured data");
    else {
      if (j["@type"] !== "MedicalClinic") add(B, "ERROR", w, "Primary schema is not MedicalClinic");
      if (j.name !== l.name) add(B, "ERROR", w, "Schema name differs from source of truth");
      if (digits(j.telephone) !== digits(l.phone)) add(B, "ERROR", w, "Schema phone differs from source of truth");
      if (j.address.streetAddress !== l.street || j.address.postalCode !== l.postcode) add(B, "ERROR", w, "Schema address differs from source of truth");
    }
    // visible page must show the same phone and address
    const text = html.replace(/<[^>]+>/g, " ");
    if (!text.includes(l.phone)) add(B, "ERROR", w, "Visible phone number missing or different");
    if (!text.includes(l.street) || !text.includes(l.postcode)) add(B, "ERROR", w, "Visible address missing or different");
    if (!/not medical advice/i.test(text)) add(B, "ERROR", w, "Missing medical disclaimer");
    if (!/emergency/i.test(text)) add(B, "ERROR", w, "Missing emergency notice");
    if (CLAIMS.test(text.replace(/Riverside Community Clinic/g, ""))) add(B, "ERROR", w, `Claim wording on page: "${text.match(CLAIMS)[0]}"`);
  }
  // branch pages should not be near-duplicates
  const L = S.locations;
  for (let i = 0; i < L.length; i++) for (let k = i + 1; k < L.length; k++) {
    const a = new Set(L[i].services.map((s) => s.description)), b = L[k].services.map((s) => s.description);
    const same = b.filter((d) => a.has(d)).length;
    if (same) add(B, "WARN", `${L[i].slug} / ${L[k].slug}`, `${same} identical service description(s) – write branch-specific text`);
    if (L[i].about === L[k].about) add(B, "ERROR", `${L[i].slug} / ${L[k].slug}`, "Identical 'about' text (doorway-page risk)");
  }
  if (!read("sitemap.xml")) add(B, "ERROR", "sitemap.xml", "Missing"); if (!read("robots.txt")) add(B, "ERROR", "robots.txt", "Missing");
}

// ---------- 3. Business profile review ----------
const byLoc = Object.fromEntries(S.locations.map((l) => [l.slug, l]));
const hoursKey = (h) => JSON.stringify([...h].map((x) => [[...x.days].sort().join("+"), x.opens, x.closes]).sort());
const seen = new Set();
for (const p of P) {
  const l = byLoc[p.location], w = `${p.location} · ${p.platform}`;
  if (!l) { add(C, "ERROR", w, "Profile points at an unknown location"); continue; }
  seen.add(p.location + "|" + p.platform);
  if (p.name !== l.name) add(C, "ERROR", w, `Name "${p.name}" ≠ "${l.name}"`);
  if (norm(p.address) !== norm(`${l.street}, ${l.city} ${l.postcode}`)) add(C, "WARN", w, `Address "${p.address}" is written differently from "${l.street}, ${l.city} ${l.postcode}"`);
  if (digits(p.phone) !== digits(l.phone)) add(C, "ERROR", w, `Phone ${p.phone} ≠ ${l.phone}`);
  if (p.category !== l.category) add(C, "ERROR", w, `Category "${p.category}" ≠ "${l.category}"` + (S.allowedCategories.includes(p.category) ? "" : " (not a healthcare category)"));
  if (hoursKey(p.hours) !== hoursKey(l.hours)) add(C, "ERROR", w, "Opening hours differ from the source of truth");
  if (p.website !== `${S.domain}/locations/${l.slug}/`) add(C, "WARN", w, `Website link ${p.website} should point at the branch page`);
}
for (const l of S.locations) for (const plat of ["Google Business Profile", "Apple Business Connect", "Bing Places"])
  if (!seen.has(l.slug + "|" + plat)) add(C, "WARN", l.slug, `No ${plat} entry reviewed yet`);

// ---------- report ----------
let errors = 0, warns = 0;
console.log("\nClinic local SEO audit");
for (const [sec, items] of Object.entries(out)) {
  console.log(`\n== ${sec} ==`);
  if (!items.length) { console.log("   ✓ no issues"); continue; }
  for (const [lv, w, m] of items.sort((a, b) => (a[0] < b[0] ? -1 : 1))) { console.log(`${lv.padEnd(5)} ${w}\n      ${m}`); lv === "ERROR" ? errors++ : warns++; }
}
console.log(`\n${errors} errors, ${warns} warnings`);
process.exit(errors ? 1 : 0);

// Audits every built site in ./dist  (node audit.js [id])   exit 1 on errors
const fs = require("fs");
const path = require("path");

const DIST = path.join(__dirname, "dist");
if (!fs.existsSync(DIST)) { console.error("Run node build.js first"); process.exit(2); }
const only = process.argv[2];
const issues = [];
const log = (site, level, where, msg) => issues.push([site, level, where, msg]);
const walk = (d, rel = "") => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name), rel + "/" + e.name) : [rel + "/" + e.name]));
const stripTags = (h) => h.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ");
const BAD = /\b(lorem ipsum|mosaic ?webs|nookline|contact@mosaicwebs|wa\.me)\b/i;
const CLAIMS = /\b(guaranteed?|best in|number one|#1|100% (safe|secure)|award[- ]winning|certified by)\b/i;

for (const id of fs.readdirSync(DIST).filter((x) => fs.statSync(path.join(DIST, x)).isDirectory()).sort()) {
  if (only && id !== only) continue;
  const root = path.join(DIST, id);
  const files = walk(root);
  const pages = files.filter((f) => f.endsWith(".html"));
  const exists = (u) => fs.existsSync(path.join(root, u.replace(/^\//, ""))) && fs.statSync(path.join(root, u.replace(/^\//, ""))).isFile() || fs.existsSync(path.join(root, u.replace(/^\//, ""), "index.html"));
  const sm = fs.existsSync(path.join(root, "sitemap.xml")) ? fs.readFileSync(path.join(root, "sitemap.xml"), "utf8") : "";
  const smLocs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const robots = fs.existsSync(path.join(root, "robots.txt")) ? fs.readFileSync(path.join(root, "robots.txt"), "utf8") : "";
  if (!sm) log(id, "ERROR", "sitemap.xml", "Missing");
  if (!/^Sitemap:/mi.test(robots) || /^Disallow:\s*\/\s*$/mi.test(robots)) log(id, "ERROR", "robots.txt", "Missing the Sitemap line or blocks everything");
  const titles = new Map(), descs = new Map();
  let anyContactForm = false;

  for (const f of pages) {
    const h = fs.readFileSync(path.join(root, f), "utf8");
    const url = f.replace(/index\.html$/, "");
    const where = `${id}${url}`;
    const noindex = /name="robots" content="noindex/.test(h) || f.endsWith("404.html");
    const text = stripTags((h.match(/<main[\s\S]*<\/main>/) || [h])[0]);

    if (!/<html lang="/.test(h)) log(id, "ERROR", where, "Missing html lang");
    if (!/name="viewport"/.test(h)) log(id, "ERROR", where, "Missing viewport");
    if (!/class="skip"/.test(h) || !/<main id="main"/.test(h)) log(id, "ERROR", where, "Missing skip link or main landmark");
    const title = (h.match(/<title>([^<]*)/) || [])[1], desc = (h.match(/name="description" content="([^"]*)"/) || [])[1];
    if (!title) log(id, "ERROR", where, "Missing title"); else { if (titles.has(title)) log(id, "ERROR", where, `Duplicate title (also ${titles.get(title)})`); titles.set(title, url); if (title.length > 70) log(id, "WARN", where, `Long title (${title.length})`); }
    if (!desc) log(id, "ERROR", where, "Missing description"); else { if (descs.has(desc) && !noindex) log(id, "ERROR", where, "Duplicate description"); descs.set(desc, url); if (desc.length > 170) log(id, "WARN", where, `Long description (${desc.length})`); }
    if ((h.match(/<h1[\s>]/g) || []).length !== 1) log(id, "ERROR", where, "Needs exactly one H1");
    if (!noindex) {
      const canon = (h.match(/rel="canonical" href="([^"]+)"/) || [])[1];
      if (!canon) log(id, "ERROR", where, "Missing canonical");
      else if (!smLocs.includes(canon)) log(id, "ERROR", where, `Canonical ${canon} is not in the sitemap`);
    } else if (smLocs.some((l) => l.endsWith(url) && url !== "/")) log(id, "ERROR", where, "noindex page is in the sitemap");
    if (!/Fictional|sample content|placeholder/i.test(h)) log(id, "ERROR", where, "No fictional/sample disclosure");
    if (BAD.test(h)) log(id, "ERROR", where, `Agency or placeholder text found: ${h.match(BAD)[0]}`);
    if (CLAIMS.test(text)) log(id, "ERROR", where, `Unverifiable claim wording "${text.match(CLAIMS)[0]}"`);
    if (/<script[^>]+src="https?:/.test(h) || /<link[^>]+href="https?:/.test(h.replace(/rel="canonical"[^>]*/g, ""))) log(id, "ERROR", where, "External script or stylesheet");
    for (const m of h.matchAll(/<img\b[^>]*>/g)) if (!/\balt="/.test(m[0])) log(id, "ERROR", where, "Image without alt");
    for (const m of h.matchAll(/<svg\b[^>]*>/g)) { /* decorative svgs sit inside role=img wrappers */ }
    // forms: labelled, demo, honest
    for (const m of h.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
      const a = m[2]; if (/type="(hidden|submit|checkbox)"/.test(a)) { if (/type="checkbox"/.test(a) && !/aria-label|id="/.test(a)) log(id, "ERROR", where, "Checkbox without a label"); continue; }
      const idm = a.match(/\bid="([^"]+)"/);
      if (!idm || !new RegExp(`for="${idm[1]}"`).test(h)) log(id, "ERROR", where, `Form field ${idm ? "#" + idm[1] : ""} has no <label for>`);
    }
    if (/<form\b/.test(h)) { anyContactForm = true; if (!/does not send|sends nothing|nothing was sent|Nothing was sent/i.test(h)) log(id, "ERROR", where, "Form page does not say the form is a front-end demo"); if (!/class="demo"|class="[^"]*\bdemo\b/.test(h)) log(id, "ERROR", where, "Form is not marked as a demo form"); }
    // JSON-LD parses; FAQ schema equals visible Q&A
    for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      let j; try { j = JSON.parse(m[1]); } catch { log(id, "ERROR", where, "Invalid JSON-LD"); continue; }
      if (j["@type"] === "FAQPage") for (const q of j.mainEntity) { if (!text.includes(q.name) || !text.includes(q.acceptedAnswer.text)) log(id, "ERROR", where, `FAQ schema not visible on the page: ${q.name}`); }
      if (j["@type"] === "CafeOrCoffeeShop" && j.openingHoursSpecification) for (const o of j.openingHoursSpecification) if (!text.includes(o.dayOfWeek) || !text.includes(`${o.opens} – ${o.closes}`)) log(id, "WARN", where, `Opening hours for ${o.dayOfWeek} are not shown on this page`);
    }
    // links resolve (relative and root-relative); in-page anchors exist
    for (const m of h.matchAll(/<a\b[^>]*href="([^"]*)"/g)) {
      const href = m[1]; if (!href || /^(https?:|mailto:|tel:|javascript:)/.test(href)) continue;
      if (href.startsWith("#")) { if (href.length > 1 && !h.includes(`id="${href.slice(1)}"`)) log(id, "ERROR", where, `Missing anchor ${href}`); continue; }
      const [pth, hash] = href.split("#");
      const target = pth.startsWith("/") ? pth : path.posix.normalize(path.posix.join(url, pth));
      if (!exists(target.split("?")[0])) log(id, "ERROR", where, `Broken link ${href}`);
      else if (hash) { const tf = target.endsWith("/") ? target + "index.html" : target; const th = fs.readFileSync(path.join(root, tf.replace(/^\//, "")), "utf8"); if (!th.includes(`id="${hash}"`)) log(id, "ERROR", where, `Missing anchor #${hash} on ${target}`); }
    }
    for (const m of h.matchAll(/<form\b[^>]*action="([^"]*)"/g)) { const a = m[1]; if (!a.startsWith("/") && !a.startsWith("http")) { const t = path.posix.normalize(path.posix.join(url, a)); if (!exists(t)) log(id, "ERROR", where, `Form action does not exist: ${a}`); } else if (a.startsWith("/")) log(id, "WARN", where, `Root-relative form action ${a} will break on a sub-path host`); }
  }
  for (const loc of smLocs) { const p = loc.replace(/^https?:\/\/[^/]+/, ""); if (!exists(p)) log(id, "ERROR", "sitemap.xml", `Lists a missing page ${p}`); }
  if (!anyContactForm) log(id, "WARN", id, "No enquiry form on this site");
  const css = fs.existsSync(path.join(root, "assets/style.css")) ? fs.readFileSync(path.join(root, "assets/style.css"), "utf8") : "";
  if (!/prefers-reduced-motion/.test(css)) log(id, "WARN", "assets/style.css", "No reduced-motion rule");
  if (!/:focus-visible/.test(css)) log(id, "ERROR", "assets/style.css", "No visible focus style");
  const sizeKb = files.reduce((s, f) => s + fs.statSync(path.join(root, f)).size, 0) / 1024;
  console.log(`  ${id}: ${pages.length} pages, ${files.length} files, ${sizeKb.toFixed(0)} KB total`);
}
const errors = issues.filter((i) => i[1] === "ERROR").length;
console.log("");
for (const [s, l, w, m] of issues.sort((a, b) => (a[1] < b[1] ? -1 : 1))) console.log(`${l.padEnd(5)} ${w}\n      ${m}`);
console.log(`\n${errors} errors, ${issues.length - errors} warnings${issues.length ? "" : " – all checks passed"}`);
process.exit(errors ? 1 : 0);

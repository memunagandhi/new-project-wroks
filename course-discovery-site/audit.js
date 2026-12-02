// Audit of the course discovery site in ./dist  (node audit.js)  exit 1 on ERROR
const fs = require("fs");
const path = require("path");

const D = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "courses.json"), "utf8"));
const DIST = path.join(__dirname, "dist");
if (!fs.existsSync(DIST)) { console.error("Run node build.js first"); process.exit(2); }
const issues = [], log = (l, w, m) => issues.push([l, w, m]);
const read = (p) => { const f = path.join(DIST, p.replace(/^\//, ""), "index.html"); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };
const today = new Date().toISOString().slice(0, 10);

// ---- 1. Course data checklist
const REQ = ["slug", "title", "subject", "level", "format", "schedule", "duration", "commitment", "price", "location", "summary", "audience", "learn", "prerequisites", "intakes"];
const FORMATS = ["Online live", "In person", "Self-paced online", "Blended"], SCHEDULES = ["Weekday evenings", "Weekday daytime", "Weekends", "Flexible"];
const slugs = new Set();
for (const c of D.courses) {
  for (const k of REQ) if (c[k] === undefined || c[k] === "" || (Array.isArray(c[k]) && !c[k].length)) log("ERROR", c.slug || "?", `Missing "${k}"`);
  if (slugs.has(c.slug)) log("ERROR", c.slug, "Duplicate slug"); slugs.add(c.slug);
  if (!FORMATS.includes(c.format)) log("ERROR", c.slug, `Unknown format "${c.format}"`);
  if (!SCHEDULES.includes(c.schedule)) log("ERROR", c.slug, `Unknown schedule "${c.schedule}"`);
  if (typeof c.price !== "number" || c.price < 0) log("ERROR", c.slug, "Price must be a number");
}
// no unverifiable claims in the copy
const CLAIM = /\b(guaranteed?|accredited|best|#1|100%|award[- ]winning|job[- ]ready|certified by)\b/i;
for (const c of D.courses) { const t = [c.summary, c.audience, ...c.learn].join(" . "); const m = t.match(CLAIM); if (m) log("ERROR", c.slug, `Unverified claim wording: "${m[0]}"`); }

// ---- 2. Course pages: same template, same facts
const ROWLABELS = ["Format", "Schedule", "Duration", "Next start", "Price", "Time commitment", "Level", "Prerequisites", "Location"];
const H2 = ["Course details", "Who it is for", "What you will learn", "Prerequisites", "Upcoming start dates", "How enrolment works"];
const listing = read("/courses/") || "";
if (!listing) log("ERROR", "/courses/", "Listing page missing");
const cards = [...listing.matchAll(/<li class="card"[\s\S]*?<\/li>/g)].map((m) => m[0]);
if (cards.length !== D.courses.length) log("ERROR", "/courses/", `Listing shows ${cards.length} cards for ${D.courses.length} courses`);
const cardLabels = cards.map((c) => JSON.stringify([...c.matchAll(/<dt>([^<]+)<\/dt>/g)].map((m) => m[1])));
if (new Set(cardLabels).size > 1) log("ERROR", "/courses/", "Cards do not all show the same summary rows in the same order");
if (cardLabels[0] && JSON.parse(cardLabels[0]).join() !== ROWLABELS.slice(0, 5).join()) log("ERROR", "/courses/", "Card rows differ from the shared summary rows");
for (const id of ["f-q", "f-format", "f-schedule", "f-level", "f-subject", "f-sort"]) if (!new RegExp(`<label for="${id}"`).test(listing)) log("ERROR", "/courses/", `Filter #${id} has no label`);

const titles = new Map(), descs = new Map();
for (const c of D.courses) {
  const p = `/courses/${c.slug}/`, h = read(p);
  if (!h) { log("ERROR", p, "Detail page missing"); continue; }
  const th = [...h.matchAll(/<th scope="row">([^<]+)<\/th>/g)].map((m) => m[1]);
  if (th.join() !== ROWLABELS.join()) log("ERROR", p, "Details table rows differ from the shared template");
  const h2 = [...h.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
  if (h2.join() !== H2.join()) log("ERROR", p, "Section headings differ from the shared template");
  if (!h.includes(`enquire/?course=${c.slug}`)) log("ERROR", p, "No enquiry link carrying this course");
  if (!listing.includes(`href="${c.slug}/"`)) log("ERROR", "/courses/", `Listing does not link to ${c.slug}`);
  if (!new RegExp(`/enquire/\\?course=${c.slug}`).test(listing) && !listing.includes(`enquire/?course=${c.slug}`)) log("ERROR", "/courses/", `Card for ${c.slug} has no enquiry link`);
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) log("ERROR", p, "Needs exactly one H1");
  const title = (h.match(/<title>([^<]*)/) || [])[1], desc = (h.match(/name="description" content="([^"]*)"/) || [])[1];
  if (titles.has(title)) log("ERROR", p, "Duplicate title"); titles.set(title, p);
  if (descs.has(desc)) log("ERROR", p, "Duplicate description"); descs.set(desc, p);
  if (!h.includes(`rel="canonical" href="${D.domain}${p}"`)) log("ERROR", p, "Canonical missing or wrong");
  // JSON-LD Course must match the visible facts
  const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch { log("ERROR", p, "Invalid JSON-LD"); return null; } }).filter(Boolean);
  const course = ld.find((x) => x["@type"] === "Course");
  if (!course) log("ERROR", p, "No Course structured data");
  else {
    if (course.offers.price !== c.price) log("ERROR", p, "Schema price differs from data");
    const dates = course.hasCourseInstance.map((i) => i.startDate);
    for (const d of dates) { if (d < today) log("ERROR", p, `Start date ${d} is in the past`); if (!h.includes(d)) log("ERROR", p, `Start date ${d} in schema is not shown on the page`); }
    for (const d of dates) { const day = new Date(d + "T00:00:00Z").getUTCDay(); if (c.schedule === "Weekends" && day !== 6) log("ERROR", p, `${d} is not a Saturday for a weekend course`); if (c.schedule !== "Weekends" && day !== 1) log("ERROR", p, `${d} is not a Monday for a weekday/flexible course`); }
  }
  if (!/Prerequisites<\/h2>/.test(h)) log("ERROR", p, "No prerequisites section");
}

// ---- 3. Enquiry flow
const enq = read("/enquire/") || "";
if (!enq) log("ERROR", "/enquire/", "Page missing");
else {
  const legends = (enq.match(/<legend>/g) || []).length;
  if (legends !== 3) log("ERROR", "/enquire/", `Expected 3 steps, found ${legends}`);
  for (const c of D.courses) if (!enq.includes(`value="${c.slug}"`)) log("ERROR", "/enquire/", `Course select lacks ${c.slug}`);
  for (const id of [...enq.matchAll(/<(?:input|select|textarea)\b[^>]*\bid="([^"]+)"/g)].map((m) => m[1])) if (!enq.includes(`for="${id}"`)) log("ERROR", "/enquire/", `Field #${id} has no label`);
  if (!/name="consent"[^>]*required/.test(enq)) log("ERROR", "/enquire/", "Consent checkbox is not required");
  if (!/<form[^>]*action="[^"]*thank-you/.test(enq)) log("ERROR", "/enquire/", "Form does not lead to the thank-you page");
  if (!/id="course-data"/.test(enq)) log("ERROR", "/enquire/", "Embedded course data missing");
}
const ty = read("/thank-you/") || "";
if (!/name="robots" content="noindex/.test(ty)) log("ERROR", "/thank-you/", "Should be noindex");

// ---- 4. Site-wide
const js = path.join(DIST, "assets/site.js");
try { new Function(fs.readFileSync(js, "utf8")); } catch (e) { log("ERROR", "assets/site.js", "Syntax error: " + e.message); }
const sm = fs.existsSync(path.join(DIST, "sitemap.xml")) ? fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8") : "";
const expected = ["/", "/courses/", "/enquire/", ...D.courses.map((c) => `/courses/${c.slug}/`)];
for (const p of expected) if (!sm.includes(`${D.domain}${p}</loc>`)) log("ERROR", "sitemap.xml", `Missing ${p}`);
if (sm.includes("thank-you")) log("ERROR", "sitemap.xml", "Lists the thank-you page");
const robots = fs.existsSync(path.join(DIST, "robots.txt")) ? fs.readFileSync(path.join(DIST, "robots.txt"), "utf8") : "";
if (!/Sitemap:/.test(robots)) log("ERROR", "robots.txt", "No Sitemap line");
// broken links and orphans
const inbound = new Map();
const pages = ["/", "/courses/", "/enquire/", "/thank-you/", ...D.courses.map((c) => `/courses/${c.slug}/`)];
for (const p of pages) {
  const h = read(p); if (!h) continue;
  if (!/<html lang=/.test(h) || !/class="skip"/.test(h) || !/<main id="main"/.test(h)) log("ERROR", p, "Missing lang / skip link / main landmark");
  for (const m of h.matchAll(/<a\b[^>]*href="([^"#?]*)/g)) {
    const href = m[1]; if (!href || /^(https?:|mailto:|tel:)/.test(href)) continue;
    const t = path.posix.normalize(path.posix.join(p, href)).replace(/\/+$/, "") || "/";
    if (!fs.existsSync(path.join(DIST, t, "index.html"))) log("ERROR", p, `Broken link ${href}`);
    else inbound.set(t, (inbound.get(t) || 0) + 1);
  }
}
for (const p of pages) if (p !== "/" && p !== "/thank-you/" /* reached by form submit, not a link */ && !inbound.get(p.replace(/\/$/, "") || "/")) log("ERROR", p, "Orphan page");

const e = issues.filter((i) => i[0] === "ERROR").length;
console.log(`\nCourse site audit – ${D.courses.length} courses, ${pages.length} pages\n`);
for (const [l, w, m] of issues.sort((a, b) => (a[0] < b[0] ? -1 : 1))) console.log(`${l.padEnd(5)} ${w}\n      ${m}`);
console.log(`\n${e} errors, ${issues.length - e} warnings${issues.length ? "" : " – all checks passed"}`);
process.exit(e ? 1 : 0);

// Audit: prints all findings; exit 1 if any ERROR.  (node audit.js)
const fs = require("fs");
const path = require("path");
const { D, findings, briefs, claimState, prod } = require("./analyze");

const extra = [];
const add = (level, area, where, msg) => extra.push({ level, area, where, msg });
const REP = path.join(__dirname, "output"), DIST = path.join(__dirname, "dist");
if (!fs.existsSync(DIST)) { console.error("Run node build.js first"); process.exit(2); }

// generated schema must use only canonical, verified facts
try {
  const s = JSON.parse(fs.readFileSync(path.join(DIST, "schema/software-application.jsonld"), "utf8"));
  const app = s.find((x) => x["@type"] === "SoftwareApplication");
  if (app.name !== prod.name) add("ERROR", "schema", "SoftwareApplication", "Name differs from the entity map");
  for (const bad of ["aggregateRating", "review", "offers"]) if (bad in app) add("ERROR", "schema", "SoftwareApplication", `Contains "${bad}" without a verified source`);
  for (const f of app.featureList) { const c = Object.entries(D.claims).find(([, x]) => x.text === f); if (!c || !claimState[c[0]].ok) add("ERROR", "schema", "featureList", `Feature not backed by a verified claim: ${f}`); }
} catch (e) { add("ERROR", "schema", "software-application.jsonld", "Missing or invalid: " + e.message); }
// briefs must exist, name the product exactly, and warn about held claims
const dir = path.join(REP, "priority-page-briefs");
const files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
if (files.length !== briefs.length) add("ERROR", "briefs", "priority-page-briefs", `Expected ${briefs.length} briefs, found ${files.length}`);
for (const f of files) {
  const t = fs.readFileSync(path.join(dir, f), "utf8");
  if (!t.includes(prod.name)) add("ERROR", "briefs", f, "Does not use the canonical product name");
  if (!/Do NOT state/.test(t)) add("ERROR", "briefs", f, "Missing the 'do not state' list");
  const stated = t.split("## Facts you may state (verified)")[1].split("## Do NOT state")[0];
  for (const [id, c] of Object.entries(D.claims)) if (!claimState[id].ok && stated.includes(c.text)) add("ERROR", "briefs", f, `Brief tells writers to state an unverified claim: ${id}`);
}
for (const n of ["entity-map.md", "source-inventory.md", "consistency-report.md", "priority-queue.md"]) if (!fs.existsSync(path.join(REP, n))) add("ERROR", "reports", n, "Missing report");

const all = [...findings, ...extra];
const errors = all.filter((f) => f.level === "ERROR").length;
console.log(`\nEntity map audit – ${D.surfaces.length} surfaces, ${Object.keys(D.claims).length} claims, ${D.sources.length} sources, ${D.buyerQuestions.length} buyer questions\n`);
for (const area of ["entity", "consistency", "claims", "sources", "questions", "schema", "briefs", "reports"]) {
  const f = all.filter((x) => x.area === area).sort((a, b) => (a.level < b.level ? -1 : 1));
  if (!f.length) continue;
  console.log(`== ${area} ==`);
  for (const x of f) console.log(`${x.level.padEnd(5)} ${x.where}\n      ${x.msg}`);
}
console.log(`\n${errors} errors, ${all.length - errors} warnings`);
process.exit(errors ? 1 : 0);

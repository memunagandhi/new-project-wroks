// Shared analysis for the entity map: used by build.js (reports) and audit.js (findings)
const fs = require("fs");
const path = require("path");

const D = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "entities.json"), "utf8"));
const TODAY = new Date().toISOString().slice(0, 10);
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const STAGE_WEIGHT = { compare: 3, decide: 2, understand: 1, onboard: 0 };
const srcBy = Object.fromEntries(D.sources.map((s) => [s.id, s]));
const prod = D.products[0];
const approvedLines = new Set([D.brand.oneLiner, prod.oneLiner, ...(prod.approvedShortVariants || [])]);

const findings = []; // {level, area, where, msg}
const add = (level, area, where, msg) => findings.push({ level, area, where, msg });

// ---- claims: verified, sourced with the right kind of source, fresh
const claimState = {};
for (const [id, c] of Object.entries(D.claims)) {
  let ok = false, why = "";
  const src = c.source ? srcBy[c.source] : null;
  if (c.status !== "verified") why = `not verified (${c.status})`;
  else if (!src) why = "no valid source";
  else if (!c.verifiedOn) why = "no verification date";
  else if (!(D.claimSourceRules[c.type] || []).includes(src.type)) why = `a ${c.type} claim needs a ${(D.claimSourceRules[c.type] || ["?"]).join(" or ")} source, not "${src.type}"`;
  else if (days(c.verifiedOn, TODAY) > D.staleAfterDays * 2) why = `verified ${days(c.verifiedOn, TODAY)} days ago`;
  else ok = true;
  claimState[id] = { ok, why };
  if (c.status === "verified") {
    if (!src) add("ERROR", "claims", id, "Verified claim has no valid source");
    else if (!(D.claimSourceRules[c.type] || []).includes(src.type)) add("ERROR", "claims", id, why);
    if (c.verifiedOn && days(c.verifiedOn, TODAY) > D.staleAfterDays && claimState[id].ok) add("WARN", "claims", id, `Stale: verified ${days(c.verifiedOn, TODAY)} days ago`);
    if (c.verifiedOn && c.verifiedOn > TODAY) add("ERROR", "claims", id, "Verification date in the future");
  } else add("WARN", "claims", id, `Held back: ${why}`);
}

// ---- 01 canonical entities complete
for (const k of ["name", "legalName", "url", "category", "oneLiner"]) if (!D.brand[k]) add("ERROR", "entity", "brand", `Missing "${k}"`);
if (!D.brand.audiences.length) add("ERROR", "entity", "brand", "No audiences");
for (const k of ["name", "category", "oneLiner"]) if (!prod[k]) add("ERROR", "entity", prod.id, `Missing "${k}"`);
if (!prod.useCases.length) add("ERROR", "entity", prod.id, "No use cases");
if (prod.name.indexOf(D.brand.name.split(" ")[0]) !== 0) add("WARN", "entity", prod.id, "Product name does not start with the brand name");
for (const i of prod.integrations) { if (!D.claims[i.claim]) add("ERROR", "entity", prod.id, `Integration ${i.name} references unknown claim`); else if (!claimState[i.claim].ok) add("WARN", "entity", prod.id, `Integration "${i.name}" is not verified: do not publish it`); }
for (const id of prod.claims) if (!claimState[id] || !claimState[id].ok) add("ERROR", "entity", prod.id, `Product lists claim ${id} that is not publishable`);

// ---- 02 source inventory
const used = new Set(Object.values(D.claims).map((c) => c.source).filter(Boolean));
for (const s of D.sources) {
  if (!s.owner) add("ERROR", "sources", s.id, "No owner");
  if (!s.reviewedOn) add("ERROR", "sources", s.id, "No review date");
  else if (days(s.reviewedOn, TODAY) > D.staleAfterDays) add("WARN", "sources", s.id, `Source last reviewed ${days(s.reviewedOn, TODAY)} days ago`);
  if (!used.has(s.id)) add("WARN", "sources", s.id, "No claim uses this source");
}
const typesPresent = new Set(D.sources.map((s) => s.type));
for (const [t, need] of Object.entries(D.claimSourceRules)) if (Object.values(D.claims).some((c) => c.type === t) && !need.some((n) => typesPresent.has(n))) add("WARN", "sources", t, `No ${need.join(" or ")} source in the inventory, so ${t} claims cannot be published yet`);

// ---- 01/03 consistency of every surface against the canonical entity
for (const s of D.surfaces) {
  const d = s.describes, w = `${s.name} (${s.kind})`;
  if (d.brandName !== D.brand.name) add("ERROR", "consistency", w, `Brand name "${d.brandName}" should be "${D.brand.name}"`);
  if (d.productName !== prod.name) add("ERROR", "consistency", w, `Product name "${d.productName}" should be "${prod.name}"`);
  if (d.category !== prod.category) add("ERROR", "consistency", w, `Category "${d.category}" should be "${prod.category}"`);
  if (!approvedLines.has(d.oneLiner)) add("WARN", "consistency", w, `Description "${d.oneLiner}" is not an approved line`);
  for (const a of d.audiences) if (!prod.audiences.includes(a)) add("ERROR", "consistency", w, `Audience "${a}" is not in the entity map (${prod.audiences.join(", ")})`);
  for (const id of s.claimsUsed) { if (!claimState[id]) add("ERROR", "consistency", w, `Uses unknown claim ${id}`); else if (!claimState[id].ok) add("ERROR", "consistency", w, `Uses claim "${D.claims[id].text}" which is not publishable (${claimState[id].why})`); }
}

// ---- 03 buyer questions → priority
const surfBy = Object.fromEntries(D.surfaces.map((s) => [s.id, s]));
const questions = D.buyerQuestions.map((q) => {
  for (const id of q.answeredBy) if (!surfBy[id]) add("ERROR", "questions", q.id, `Unknown page/surface ${id}`);
  const coverage = q.answeredBy.filter((id) => surfBy[id] && surfBy[id].kind === "own").length;
  const gap = coverage === 0 ? 3 : coverage === 1 ? 1 : 0;
  return { ...q, coverage, score: q.importance * gap, tie: STAGE_WEIGHT[q.stage] ?? 0 };
}).sort((a, b) => b.score - a.score || b.tie - a.tie || b.importance - a.importance);
const briefs = questions.filter((q) => q.score > 0).slice(0, D.briefCount);
for (const q of D.buyerQuestions) if (!(q.stage in STAGE_WEIGHT)) add("ERROR", "questions", q.id, `Unknown stage ${q.stage}`);
if (briefs.length < Math.min(D.briefCount, D.buyerQuestions.length)) add("WARN", "questions", "briefs", "Fewer prioritised gaps than requested briefs");

module.exports = { D, TODAY, days, claimState, findings, questions, briefs, prod, srcBy, surfBy };

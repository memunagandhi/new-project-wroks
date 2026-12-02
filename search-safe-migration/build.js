// Builds the migration deliverables from data/*.csv  (node build.js)
// output/url-mapping-sheet.csv, redirect-review-checklist.md, launch-validation-plan.md, redirects.nginx.conf, _redirects
const fs = require("fs");
const path = require("path");
const { analyze } = require("./analyze");

const REP = path.join(__dirname, "output");
fs.rmSync(REP, { recursive: true, force: true }); fs.mkdirSync(REP, { recursive: true });
const a = analyze();
const { rows, findings, map, site, old, neu } = a;
const TODAY = new Date().toISOString().slice(0, 10);
const w = (n, d) => fs.writeFileSync(path.join(REP, n), d);
const errs = findings.filter((f) => f.level === "ERROR"), warns = findings.filter((f) => f.level === "WARN");

// a rule is usable (safe to deploy) if no blocking problem is attached to it
const BLOCKING = ["target", "chain", "loop", "status", "duplicate rule", "case variant"];
const usable = (r) => !findings.some((f) => f.level === "ERROR" && BLOCKING.includes(f.check) && f.where === r.old_url);
const good = map.filter(usable);

/* ---- 01 URL mapping sheet ---- */
const head = "old_url,type,clicks_90d,backlinks,high_value,action,new_url,status,result";
w("url-mapping-sheet.csv", [head, ...rows.map((r) => [r.old_url, r.type, r.clicks_90d, r.backlinks, r.high_value, r.action, r.new_url, r.status, r.result.replace(/,/g, ";")].join(","))].join("\n") + "\n");

/* ---- 02 Redirect review checklist (generated results + manual items) ---- */
const byCheck = {};
for (const f of findings) (byCheck[f.check] ||= []).push(f);
const CHECKS = [
  ["missing mapping", "Every old URL either keeps its address or has a redirect. High-value pages must never 404."],
  ["status", "Permanent moves use 301 (or 308); intentional removals use 410 with a reason. No 302/307 for permanent moves."],
  ["target", "Every target exists in the new site, is indexable and canonicalises to itself."],
  ["chain", "No redirect chains: each rule points straight at the final URL."],
  ["loop", "No rule redirects to itself."],
  ["homepage dump", "Not many old URLs sent to the homepage. Use the closest page or 410."],
  ["case variant", "Case or trailing-slash variants resolve to the same target."],
  ["relevance", "Old and new pages cover the same topic (hint only: needs a human check)."],
  ["duplicate rule", "One rule per old URL."],
];
w("redirect-review-checklist.md", `# Redirect review checklist (generated ${TODAY})

${old.length} old URLs, ${map.length} rules, ${neu.length} new URLs · **${errs.length} errors, ${warns.length} warnings** · ${good.length} of ${map.length} rules are safe to deploy now.

| Check | Rule | Result |
|---|---|---|
${CHECKS.map(([c, d]) => { const f = byCheck[c] || []; const e = f.filter((x) => x.level === "ERROR").length; return `| ${c} | ${d} | ${f.length ? (e ? `**${e} error(s)**` : `${f.length} warning(s)`) : "✓ pass"} |`; }).join("\n")}

## Problems to fix before launch
${errs.map((f) => `- **${f.check}** · \`${f.where}\`: ${f.msg}`).join("\n") || "None."}

## Warnings to review by hand
${warns.map((f) => `- **${f.check}** · \`${f.where}\`: ${f.msg}`).join("\n") || "None."}

## Manual checks no script can do
- [ ] Open the 20 highest-value old URLs and confirm the new page really answers the same need.
- [ ] Check redirects keep useful query strings (campaign tags) only where intended.
- [ ] Confirm old image, PDF and feed URLs that earn links are covered.
- [ ] Confirm the old site's sitemap and robots.txt will be replaced by the new ones.
`);

/* ---- 03 Launch validation plan ---- */
w("launch-validation-plan.md", `# Launch validation plan

Rules: a redesign changes paths and templates, so verify before, during and after launch. No ranking or traffic outcome is promised by this plan; it only checks that the technical set-up is correct.

## Before launch (staging)
- [ ] \`node audit.js\` reports **0 errors** for the mapping.
- [ ] Staging is **blocked from search** (noindex or password) and that block is on the launch checklist for removal.
- [ ] Every new indexable page has a self-referencing canonical, a unique title and is in the new sitemap.
- [ ] Redirects deployed to staging from \`output/redirects.nginx.conf\` or \`output/_redirects\`.
- [ ] \`node validate-live.js https://staging.example.com\` reports **0 errors**.
- [ ] Baseline saved: Search Console performance export, top landing pages, crawl of the old site.

## Launch day
- [ ] Remove the staging block: no \`noindex\`, \`robots.txt\` does not contain \`Disallow: /\`.
- [ ] Deploy redirects and switch DNS or the release.
- [ ] Run \`node validate-live.js https://${site.domain.replace(/^https?:\/\//, "")}\` against production: 0 errors.
- [ ] Spot-check 20 old URLs by hand in a browser (status 301, lands on the right page).
- [ ] Submit the new sitemap in Search Console. Use the address-change tool only if the domain changed.
- [ ] Check analytics and tag manager fire on the new site.

## After launch
| When | Check |
|---|---|
| Day 1 | Re-run the validator. Check server logs for 404s from old URLs. |
| Day 3 | Review Search Console crawl errors and the Page indexing report. |
| Week 1 | Compare impressions and clicks for top pages against the saved baseline, with the comparison period stated. |
| Week 2 | Fix any 404 with a new rule. Remove temporary redirects (302/307). |
| Week 4 | Review indexing of new URLs and any pages still shown with old URLs. |

Keep redirects in place long-term (at least a year is a common practice), and do not judge results on a single day.
`);

/* ---- implementation files from usable rules only ---- */
const q = (s) => `"${s.replace(/"/g, '\\"')}"`;
w("redirects.nginx.conf", `# Generated ${TODAY}. Only rules that passed all blocking checks (${good.length} of ${map.length}).
# Put the map block in the http {} context and the 'if' in the server {} block.
map $request_uri $migration_target {
    default "";
${good.map((r) => (r.status === 410 ? `    ${q(r.old_url)} "GONE";` : `    ${q(r.old_url)} ${q(r.new_url)};`)).join("\n")}
}
# in server { ... }
#   if ($migration_target = "GONE") { return 410; }
#   if ($migration_target)          { return 301 $migration_target; }
`);
w("_redirects", `# Generated ${TODAY}. Netlify/Cloudflare Pages format, ${good.length} rules.\n${good.map((r) => { const [p, qs] = r.old_url.split("?"); return `${p}${qs ? " " + qs : ""} ${r.status === 410 ? "/410.html 410" : r.new_url + " " + r.status}`; }).join("\n")}\n`);
console.log(`Mapping: ${old.length} old URLs → ${map.length} rules (${good.length} safe to deploy), ${errs.length} errors, ${warns.length} warnings. Files in output/.`);

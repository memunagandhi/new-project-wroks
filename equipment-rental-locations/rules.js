// Shared page-decision rules: used by the build and by the audit.
const fs = require("fs");
const path = require("path");

const data = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "coverage.json"), "utf8"));

const facts = (c) => [c.localNote, c.localJobs && c.localJobs.length, c.accessNote].filter(Boolean).length;

function decide(c, rules = data.rules) {
  const f = facts(c);
  if (c.depot) return { type: "depot", why: "Has a depot, so it always gets a full page." };
  if (c.enquiries >= rules.minMonthlyEnquiries && f >= rules.minUniqueFacts)
    return { type: "service-area", why: `No depot, but ${c.enquiries} enquiries/month (min ${rules.minMonthlyEnquiries}) and ${f} unique local facts (min ${rules.minUniqueFacts}).` };
  const reasons = [];
  if (c.enquiries < rules.minMonthlyEnquiries) reasons.push(`only ${c.enquiries} enquiries/month (needs ${rules.minMonthlyEnquiries})`);
  if (f < rules.minUniqueFacts) reasons.push(`only ${f} unique local fact(s) (needs ${rules.minUniqueFacts})`);
  return { type: "none", why: `No own page: ${reasons.join(" and ")}. Listed on its region page.` };
}

module.exports = { data, facts, decide };

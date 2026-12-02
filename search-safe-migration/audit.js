// Audit of the redirect map. Exit 1 if any ERROR.  (node audit.js [--data dir])
const path = require("path");
const { analyze } = require("./analyze");

const i = process.argv.indexOf("--data");
const { findings, old, map, neu } = analyze({ dataDir: i > -1 ? path.resolve(process.argv[i + 1]) : undefined });
const errors = findings.filter((f) => f.level === "ERROR").length;
console.log(`\nMigration audit: ${old.length} old URLs, ${map.length} rules, ${neu.length} new URLs\n`);
for (const f of [...findings].sort((a, b) => (a.level < b.level ? -1 : 1))) console.log(`${f.level.padEnd(5)} [${f.check}] ${f.where}\n      ${f.msg}`);
console.log(`\n${errors} errors, ${findings.length - errors} warnings${findings.length ? "" : " – all checks passed"}`);
process.exit(errors ? 1 : 0);

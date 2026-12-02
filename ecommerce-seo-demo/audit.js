// Checks a running store.   node audit.js [base-url]   (default: starts the demo server and checks it)
const { runChecks } = require("./lib/checks");
const { createServer, S } = require("./server");

(async () => {
  let base = process.argv[2], srv;
  if (!base) { srv = createServer(); await new Promise((r) => srv.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${srv.address().port}`; }
  const { results, measured, crawled } = await runChecks(base, { products: S.products });
  if (srv) srv.close();
  const errors = results.filter((r) => r.level === "ERROR").length;
  console.log(`\nChecked ${base}: crawled ${crawled} URLs\n`);
  for (const r of results) console.log(`${r.level.padEnd(5)} ${r.where}\n      [${r.check}] ${r.msg}`);
  console.log(`\nMeasured: ${measured.canonicalPages} indexable pages, each with 1 canonical · ${measured.variantsRedirected}/${measured.variantsTested} URL variants 301 to the main address · ${measured.filterUrlsCreated} URLs created by filter or sort · ${measured.areasBlocked} areas blocked in robots.txt`);
  console.log(`${errors} errors, ${results.length - errors} warnings${results.length ? "" : " – all checks passed"}`);
  process.exit(errors ? 1 : 0);
})();

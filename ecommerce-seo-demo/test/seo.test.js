// Proves the checker works: a healthy store passes and each switched-off protection is caught.  (node test/seo.test.js)
const { createServer, S } = require("../server");
const { runChecks } = require("../lib/checks");

let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const start = async (opts) => { const s = createServer(opts); await new Promise((r) => s.listen(0, "127.0.0.1", r)); return { s, base: `http://127.0.0.1:${s.address().port}` }; };

(async () => {
  // healthy
  let { s, base } = await start();
  let { results, measured } = await runChecks(base, { products: S.products });
  ok(results.filter((r) => r.level === "ERROR").length === 0, "healthy store: 0 errors" + (results.length ? " – " + results.map((r) => r.msg).slice(0, 3).join("; ") : ""));
  ok(measured.variantsTested > 40 && measured.variantsRedirected === measured.variantsTested, `all ${measured.variantsTested} URL variants 301 to the one address`);
  ok(measured.filterUrlsCreated === 0, "0 URLs created by filter or sort");
  ok(measured.areasBlocked === 2, "2 areas blocked in robots.txt (admin, API)");
  ok(S.products.filter((p) => p.name === "Cotton Kurta").map((p) => p.slug).join() === "cotton-kurta-101,cotton-kurta-102", "repeated product names get the product number: cotton-kurta-101, cotton-kurta-102");
  s.close();

  // each protection switched off must be detected
  const cases = [
    ["no-trailing-redirect", "variant", "trailing-slash URLs no longer redirect"],
    ["no-lowercase", "variant", "upper-case URLs no longer redirect"],
    ["filter-urls", "variant", "sort and filter parameters no longer redirect"],
    ["filter-links", "filter-url", "category page links to sort/filter URLs"],
    ["sitemap-variants", "sitemap", "sitemap lists variants and parameter URLs"],
    ["seller-indexable", "noindex", "seller dashboard is indexable"],
    ["api-indexable", "noindex", "API responses are indexable"],
  ];
  for (const [bug, check, label] of cases) {
    ({ s, base } = await start({ bugs: [bug] }));
    ({ results } = await runChecks(base, { products: S.products }));
    ok(results.some((r) => r.level === "ERROR" && r.check === check), `detects: ${label}`);
    s.close();
  }
  console.log(fails ? `\n${fails} FAILED` : "\nAll tests passed");
  process.exit(fails ? 1 : 0);
})();

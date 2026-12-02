// Self-test: runs the live validator against local servers (one correct, one with deliberate faults).  (node test/live.test.js)
const http = require("http");
const { analyze } = require("../analyze");
const { validate } = require("../validate-live");

const a = analyze();
const BLOCKING = ["target", "chain", "loop", "status", "duplicate rule", "case variant"];
const rows = a.map.filter((r) => !a.findings.some((f) => f.level === "ERROR" && BLOCKING.includes(f.check) && f.where === r.old_url));
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

function server(faults = {}) {
  const page = (u, canon = u, extra = "") => `<!doctype html><html><head><title>${u}</title><link rel="canonical" href="${canon}">${extra}</head><body>${u}</body></html>`;
  const newSet = new Set(a.neu.map((n) => n.url));
  const sitemap = `<urlset>${a.neu.filter((n) => n.indexable === "yes").map((n) => `<url><loc>http://HOST${n.url}</loc></url>`).join("")}</urlset>`;
  return http.createServer((req, res) => {
    const url = req.url;
    if (url === "/robots.txt") { res.end("User-agent: *\nAllow: /\n"); return; }
    if (url === "/sitemap.xml") { res.end(sitemap.replace(/HOST/g, req.headers.host)); return; }
    if (faults.redirects && faults.redirects[url]) { const [code, loc] = faults.redirects[url]; res.writeHead(code, { Location: loc }); res.end(); return; }
    const rule = rows.find((r) => r.old_url === url);
    if (rule && !(faults.noRule || []).includes(url)) {
      if (rule.status === 410) { res.writeHead(410); res.end("gone"); return; }
      res.writeHead(rule.status, { Location: rule.new_url }); res.end(); return;
    }
    if (faults.status && faults.status[url]) { res.writeHead(faults.status[url]); res.end("x"); return; }
    if (newSet.has(url)) {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(page(url, (faults.canonical && faults.canonical[url]) || url, faults.noindex && faults.noindex.includes(url) ? '<meta name="robots" content="noindex">' : ""));
      return;
    }
    if (url === "/privacy-policy/") { res.writeHead(200, { "content-type": "text/html" }); res.end(page(url)); return; }
    res.writeHead(404); res.end("not found");
  });
}
const listen = (s) => new Promise((r) => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${s.address().port}`)));

(async () => {
  console.log(`Testing with ${rows.length} usable rules`);
  // 1. healthy server
  let s = server(); let base = await listen(s);
  let res = await validate({ base, rows, newUrls: a.newBy });
  ok(res.filter((r) => r.level === "ERROR").length === 0, "healthy server: 0 errors" + (res.length ? " (" + res.map((r) => r.msg).join("; ") + ")" : ""));
  s.close();

  // 2. faulty server: pick real rules to break
  const by = (old) => rows.find((r) => r.old_url === old);
  const wrongTo = by("/services.html"), temp = by("/about-us.html"), missing = by("/index.php");
  const noindexTarget = by("/gallery.php?cat=bathrooms").new_url, badCanon = by("/blog/2023/kitchen-planning-tips/").new_url, deadTarget = by("/contact-us.html").new_url, chainTarget = by("/privacy.html").new_url;
  s = server({
    redirects: { [wrongTo.old_url]: [301, "/about/"], [temp.old_url]: [302, temp.new_url], [chainTarget]: [301, "/privacy-policy/"] },
    noRule: [missing.old_url],
    noindex: [noindexTarget], canonical: { [badCanon]: "/somewhere-else/" }, status: { [deadTarget]: 404 },
  });
  base = await listen(s);
  res = await validate({ base, rows, newUrls: a.newBy });
  const has = (where, check) => res.some((r) => r.level === "ERROR" && r.where === where && r.check === check);
  ok(has(wrongTo.old_url, "location"), `wrong Location detected (${wrongTo.old_url})`);
  ok(has(temp.old_url, "status"), `302 instead of 301 detected (${temp.old_url})`);
  ok(has(missing.old_url, "status"), `missing redirect (404) detected (${missing.old_url})`);
  ok(has("/privacy.html", "chain") || res.some((r) => r.check === "chain"), "redirect chain detected");
  ok(has(noindexTarget, "noindex"), `noindex target detected (${noindexTarget})`);
  ok(has(badCanon, "canonical"), `wrong canonical detected (${badCanon})`);
  ok(has(deadTarget, "target status"), `404 target detected (${deadTarget})`);
  const brokenOld = new Set([wrongTo.old_url, temp.old_url, missing.old_url, "/privacy.html", by("/gallery.php?cat=bathrooms").old_url, by("/blog/2023/kitchen-planning-tips/").old_url, by("/contact-us.html").old_url]);
  const healthyRule = rows.find((r) => !brokenOld.has(r.old_url) && ![noindexTarget, badCanon, deadTarget, chainTarget].includes(r.new_url));
  ok(!res.some((r) => r.level === "ERROR" && r.where === healthyRule.old_url), `unrelated rule still passes (${healthyRule.old_url})`);
  s.close();

  // 3. robots.txt that blocks the site
  s = http.createServer((req, res) => { if (req.url === "/robots.txt") res.end("User-agent: *\nDisallow: /\n"); else { res.writeHead(404); res.end(); } });
  base = await listen(s);
  res = await validate({ base, rows: [], newUrls: a.newBy });
  ok(res.some((r) => r.level === "ERROR" && r.check === "robots"), "robots.txt 'Disallow: /' detected");
  s.close();

  console.log(fails ? `\n${fails} FAILED` : "\nAll tests passed");
  process.exit(fails ? 1 : 0);
})();

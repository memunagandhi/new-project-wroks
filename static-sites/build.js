// Builds every site in ./sites into ./dist/<id>/   (node build.js [id])
const fs = require("fs");
const path = require("path");

const only = process.argv[2];
const dir = path.join(__dirname, "sites");
let total = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".js")).sort()) {
  const site = require(path.join(dir, f)).build();
  if (only && site.id !== only) continue;
  const n = site.build(path.join(__dirname, "dist", site.id));
  total++;
  console.log(`${site.id.padEnd(12)} ${site.pages.length} pages (${n} in the sitemap) -> dist/${site.id}/`);
}
console.log(`Built ${total} sites.`);

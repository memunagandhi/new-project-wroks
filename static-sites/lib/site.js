// Tiny static-site toolkit: relative links, a shared accessible layout, sitemap/robots, SVG placeholder art.
const fs = require("fs");
const path = require("path");

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
const TODAY = new Date().toISOString().slice(0, 10);

// relative URL from one page path to another ("/a/b/" -> "/c/" gives "../../c/"); files keep their name
const rel = (from, to) => {
  if (to.includes(".")) return path.posix.relative(from.replace(/\/$/, "") || "/", to);
  const r = path.posix.relative(from.replace(/\/$/, "") || "/", to.replace(/\/$/, "") || "/");
  return r ? r + "/" : "./";
};

/** Gradient placeholder art (replace with real photography; keep width/height and alt text). */
function art(w, h, [a, b], label, motif = "none") {
  const shapes = {
    none: "",
    dress: `<path d="M${w * 0.5} ${h * 0.12}c${w * 0.06} 0 ${w * 0.09} ${h * 0.05} ${w * 0.07} ${h * 0.1}l${w * 0.14} ${h * 0.66}h-${w * 0.42}l${w * 0.14}-${h * 0.66}c-${w * 0.02}-${h * 0.05} ${w * 0.01}-${h * 0.1} ${w * 0.07}-${h * 0.1}z" fill="#fff" fill-opacity=".16"/>`,
    cup: `<path d="M${w * 0.3} ${h * 0.35}h${w * 0.34}v${h * 0.22}a${w * 0.17} ${w * 0.17} 0 0 1-${w * 0.34} 0z" fill="#fff" fill-opacity=".18"/><circle cx="${w * 0.7}" cy="${h * 0.45}" r="${w * 0.07}" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="${w * 0.02}"/>`,
    house: `<path d="M${w * 0.2} ${h * 0.55}L${w * 0.5} ${h * 0.25}L${w * 0.8} ${h * 0.55}V${h * 0.8}H${w * 0.2}z" fill="#fff" fill-opacity=".16"/><rect x="${w * 0.44}" y="${h * 0.6}" width="${w * 0.12}" height="${h * 0.2}" fill="#fff" fill-opacity=".14"/>`,
    bar: `<rect x="${w * 0.2}" y="${h * 0.47}" width="${w * 0.6}" height="${h * 0.06}" rx="${h * 0.03}" fill="#fff" fill-opacity=".2"/><rect x="${w * 0.15}" y="${h * 0.38}" width="${w * 0.06}" height="${h * 0.24}" rx="${h * 0.02}" fill="#fff" fill-opacity=".2"/><rect x="${w * 0.79}" y="${h * 0.38}" width="${w * 0.06}" height="${h * 0.24}" rx="${h * 0.02}" fill="#fff" fill-opacity=".2"/>`,
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/>${shapes[motif]}<title>${esc(label)}</title></svg>`;
}

class Site {
  constructor({ id, name, domain, lang = "en", nav, footer, css, js, themeColor = "#ffffff", bodyAttrs = "", notice = "Fictional brand with sample content. Nothing on this site is a real business listing.", home = "/" }) {
    Object.assign(this, { id, name, domain, lang, nav, footer, css, js, themeColor, bodyAttrs, notice, home });
    this.pages = [];
    this.files = {};
  }
  abs(p) { return this.domain + p; }
  /** Add a page. opts: path, title, description, body, schema[], noindex, crumbs[[name,path]], head, bodyClass */
  add(opts) { this.pages.push(opts); }
  file(rel_, data) { this.files[rel_] = data; }
  render(o) {
    const p = o.path, L = (to) => rel(p, to);
    const bc = o.crumbs && o.crumbs.length ? [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: o.crumbs.map(([n, to], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: this.abs(to) })) }] : [];
    const crumbs = o.crumbs && o.crumbs.length ? `<nav class="crumbs" aria-label="Breadcrumb">${o.crumbs.map(([n, to], i) => (i < o.crumbs.length - 1 ? `<a href="${L(to)}">${esc(n)}</a> › ` : esc(n))).join("")}</nav>` : "";
    return `<!doctype html>
<html lang="${this.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.description)}">
<meta name="theme-color" content="${this.themeColor}">
${o.noindex ? '<meta name="robots" content="noindex, follow">' : `<link rel="canonical" href="${this.abs(p)}">`}
<meta property="og:title" content="${esc(o.title)}">
<meta property="og:description" content="${esc(o.description)}">
${o.noindex ? "" : `<meta property="og:url" content="${this.abs(p)}">`}
<link rel="stylesheet" href="${L("/assets/style.css")}">
${o.head || ""}${[...(o.schema || []), ...bc].map(ld).join("\n")}
</head>
<body class="${o.bodyClass || ""}" ${this.bodyAttrs}>
<a class="skip" href="#main">Skip to content</a>
${this.header(p, L)}
<main id="main">
${crumbs}
${o.body}
</main>
${this.footerHtml(p, L)}
${this.js ? `<script src="${L("/assets/site.js")}" defer></script>` : ""}
</body>
</html>
`;
  }
  header(p, L) {
    return `<header class="site"><a class="brand" href="${L(this.home)}">${esc(this.name)}</a>
<button class="menu-btn" id="menuBtn" type="button" aria-expanded="false" aria-controls="nav">Menu</button>
<nav id="nav" aria-label="Main">${this.nav.map(([n, to, cls]) => `<a href="${to.startsWith("#") ? (p === this.home ? to : L(this.home) + to) : /^https?:/.test(to) ? to : L(to)}"${to === p ? ' aria-current="page"' : ""}${cls ? ` class="${cls}"` : ""}>${esc(n)}</a>`).join("")}</nav></header>`;
  }
  footerHtml(p, L) {
    return `<footer class="site">${this.footer(L)}<p class="notice">${esc(this.notice)}</p></footer>`;
  }
  build(outDir) {
    fs.rmSync(outDir, { recursive: true, force: true });
    const w = (r, d) => { const f = path.join(outDir, r); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); };
    const indexable = [];
    for (const o of this.pages) {
      const target = o.path.endsWith(".html") ? o.path.slice(1) : o.path.slice(1) + "index.html";
      w(target, this.render(o));
      if (!o.noindex && !o.path.endsWith("404.html")) indexable.push(o.path);
    }
    w("assets/style.css", this.css);
    if (this.js) w("assets/site.js", this.js);
    for (const [r, d] of Object.entries(this.files)) w(r, d);
    w("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${indexable.map((p) => `  <url><loc>${this.abs(p)}</loc><lastmod>${TODAY}</lastmod></url>`).join("\n")}\n</urlset>\n`);
    w("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${this.abs("/sitemap.xml")}\n`);
    return indexable.length;
  }
}

/** Shared menu button script (aria-expanded, Esc closes, focus returns). Sites may include it. */
const MENU_JS = `(function(){var b=document.getElementById('menuBtn'),n=document.getElementById('nav');if(!b||!n)return;
function set(o){n.classList.toggle('open',o);b.setAttribute('aria-expanded',o?'true':'false');}
b.addEventListener('click',function(){set(b.getAttribute('aria-expanded')!=='true');});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&b.getAttribute('aria-expanded')==='true'){set(false);b.focus();}});})();`;

/** Common CSS reset + utilities every site starts from. */
const BASE_CSS = `*{box-sizing:border-box}html{scroll-behavior:smooth}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}*{animation:none!important;transition:none!important}}
body{margin:0}img,svg{max-width:100%;height:auto;display:block}a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,summary:focus-visible{outline:3px solid var(--focus,#2563eb);outline-offset:3px}
.skip{position:absolute;left:-999px;top:8px;background:#000;color:#fff;padding:8px 12px;z-index:100}.skip:focus{left:8px}
.menu-btn{display:none}.wrap{max-width:1100px;margin:0 auto;padding:0 20px}.crumbs{font-size:14px;padding:12px 20px;max-width:1100px;margin:0 auto}
.notice{font-size:13px;opacity:.75;margin:10px 0 0}form.demo .demo-note{font-size:13px;opacity:.8}.err{color:#b42318;font-size:13px}
@media(max-width:720px){.menu-btn{display:block}#nav{display:none;width:100%;flex-direction:column}#nav.open{display:flex}}`;

module.exports = { Site, esc, cut, ld, rel, art, MENU_JS, BASE_CSS, TODAY };

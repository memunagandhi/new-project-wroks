// Saffron & Crumb Cafe, Surat: a warm, menu-first information site (fictional). No online ordering.
const { Site, esc, art, rel, MENU_JS, BASE_CSS } = require("../lib/site");
const FORMS_JS = require("../lib/forms");

const NAME = "Saffron & Crumb Café";
const HOURS = [["Monday", "08:00", "22:00"], ["Tuesday", "08:00", "22:00"], ["Wednesday", "08:00", "22:00"], ["Thursday", "08:00", "22:00"], ["Friday", "08:00", "23:00"], ["Saturday", "08:00", "23:00"], ["Sunday", "09:00", "22:00"]];
const ADDRESS = { street: "12 Example Road, Adajan", city: "Surat", region: "Gujarat", postcode: "395009" };
const MENU = [
  { cat: "Coffee", items: [["Filter coffee", 120, ["Vegetarian"], "Slow-brewed and served hot."], ["Cappuccino", 160, ["Vegetarian"], "Espresso with steamed milk and foam."], ["Cold brew", 190, ["Vegetarian"], "Steeped for many hours and served over ice."]] },
  { cat: "Tea", items: [["Masala chai", 90, ["Vegetarian"], "Tea simmered with spices and milk."], ["Green tea", 100, ["Vegetarian"], "Light and clean, served plain."]] },
  { cat: "Bakery", items: [["Butter croissant", 130, ["Vegetarian"], "Flaky and baked every morning."], ["Almond cake slice", 170, ["Vegetarian", "Contains nuts"], "Moist almond sponge with a light glaze."], ["Cardamom bun", 110, ["Vegetarian"], "A soft sweet bun with cardamom sugar."], ["Sourdough loaf", 240, ["Vegetarian"], "Naturally leavened, baked in small batches."]] },
  { cat: "Breakfast", items: [["Avocado toast", 280, ["Vegetarian"], "Sourdough, avocado, lime and chilli flakes."], ["Egg and cheese sandwich", 220, [], "Soft egg and cheese in a toasted bun."], ["Poha bowl", 150, ["Vegetarian"], "A light Gujarati-style breakfast bowl."]] },
  { cat: "Cold drinks", items: [["Iced lemon tea", 130, ["Vegetarian"], "Black tea, lemon and mint over ice."], ["Mango lassi", 150, ["Vegetarian"], "Thick, chilled and lightly sweet."]] },
];
const SPECIALS = [["Almond cake slice", "A slice with a cup of filter coffee.", 260, true], ["Avocado toast", "Our all-day favourite, served with a side salad.", 280, false], ["Cardamom bun", "Warm from the oven until they run out.", 110, false]];
const css = `:root{--bg:#fff8ee;--ink:#2e2118;--mute:#75604f;--line:#ecd9c3;--accent:#9a4a1c;--accent-d:#7a3812;--card:#fffdf8;--focus:#9a4a1c}
@media(prefers-color-scheme:dark){:root{--bg:#1a120c;--ink:#f6e9d9;--mute:#c4ab92;--line:#3b2a1d;--accent:#e9a46a;--accent-d:#f3bb8a;--card:#231810}}
${BASE_CSS}
body{font:17px/1.65 system-ui,Segoe UI,Arial,sans-serif;color:var(--ink);background:var(--bg)}h1,h2,h3{font-family:Georgia,'Times New Roman',serif;line-height:1.2}a{color:var(--accent-d)}
header.site{display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:14px 20px;max-width:1100px;margin:0 auto}.brand{font:700 1.3rem Georgia,serif;text-decoration:none;color:var(--ink)}
#nav{display:flex;gap:20px}#nav a{text-decoration:none;color:var(--ink)}#nav a[aria-current=page]{border-bottom:2px solid var(--accent)}.menu-btn{border:1px solid var(--line);background:var(--card);color:var(--ink);padding:8px 14px;border-radius:8px}
.hero{background:linear-gradient(135deg,#5a2d12,#b4683a);color:#fff;padding:70px 20px}.hero .in{max-width:1100px;margin:0 auto}.hero h1{font-size:clamp(2.2rem,6vw,4rem);margin:.2em 0}.hero p{max-width:560px;font-size:1.15rem}
.btn{display:inline-block;background:var(--accent);color:#fff;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:700;border:0;cursor:pointer;font-size:1rem}.hero .btn{background:#fff;color:#5a2d12}.hero .btn.ghost{background:transparent;color:#fff;border:2px solid #fff}.btn.ghost{background:transparent;color:var(--accent-d);border:2px solid var(--accent)}
main>section,.page{max-width:1100px;margin:0 auto;padding:36px 20px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:18px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px}.price{font-weight:800}.tag{font-size:12px;background:var(--line);padding:2px 8px;border-radius:99px;margin-right:4px}.tag.best{background:var(--accent);color:#fff}
table{border-collapse:collapse;width:100%;max-width:420px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line)}
.filters{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0}.filters button{border:1px solid var(--accent);background:transparent;color:var(--accent-d);padding:7px 14px;border-radius:99px;cursor:pointer;font:inherit}.filters button[aria-pressed=true]{background:var(--accent);color:#fff}
.menu-list{list-style:none;padding:0;display:grid;gap:12px}.menu-list li{display:flex;justify-content:space-between;gap:14px;border-bottom:1px dashed var(--line);padding-bottom:10px}.menu-list li[hidden]{display:none}
form.demo{display:grid;gap:10px;max-width:420px}label{display:block;font-size:14px;color:var(--mute);margin-bottom:3px}input,select,textarea{width:100%;padding:10px 12px;font:inherit;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:8px}
footer.site{border-top:1px solid var(--line);padding:24px 20px;max-width:1100px;margin:0 auto;font-size:14px;color:var(--mute)}.gal{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}.gal figure{margin:0;border-radius:12px;overflow:hidden}.sr{position:absolute;left:-9999px}.gal figcaption{font-size:13px;color:var(--mute);padding:6px 2px}`;
const MENU_FILTER_JS = `(function(){var f=document.getElementById('menuFilters');if(!f)return;var btns=[].slice.call(f.querySelectorAll('button[data-cat]')),veg=document.getElementById('vegOnly'),items=[].slice.call(document.querySelectorAll('.menu-list li')),secs=[].slice.call(document.querySelectorAll('section[data-cat]')),cur='all';
function apply(){items.forEach(function(li){var ok=(cur==='all'||li.dataset.cat===cur)&&(!veg.checked||li.dataset.tags.indexOf('Vegetarian')>-1);li.hidden=!ok;});
secs.forEach(function(s){var any=[].some.call(s.querySelectorAll('li'),function(li){return !li.hidden;});s.hidden=!any;});
document.getElementById('menuCount').textContent=items.filter(function(li){return !li.hidden;}).length+' items';}
btns.forEach(function(b){b.addEventListener('click',function(){cur=b.dataset.cat;btns.forEach(function(x){x.setAttribute('aria-pressed',x===b?'true':'false');});apply();});});
veg.addEventListener('change',apply);apply();})();`;

function build() {
  const site = new Site({
    id: "cafe", name: NAME, domain: "https://www.example-saffroncrumb.in", lang: "en-IN", themeColor: "#fff8ee", css, js: MENU_JS + "\n" + FORMS_JS + "\n" + MENU_FILTER_JS,
    nav: [["Home", "/"], ["Menu", "/menu/"], ["About", "/about/"], ["Gallery", "/gallery/"], ["Contact", "/contact/"]],
    footer: (L) => `<p><b>${esc(NAME)}</b> · ${esc(ADDRESS.street)}, ${esc(ADDRESS.city)} · Open daily</p><p><a href="${L("/menu/")}">Menu</a> · <a href="${L("/contact/")}">Find us</a> · Social links are placeholders.</p>`,
  });
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${ADDRESS.street}, ${ADDRESS.city} ${ADDRESS.postcode}`)}`;
  const hoursTable = `<table><caption class="sr">Opening hours</caption><thead><tr><th>Day</th><th>Open</th></tr></thead><tbody>${HOURS.map(([d, o, c]) => `<tr><th scope="row">${d}</th><td>${o} – ${c}</td></tr>`).join("")}</tbody></table>`;
  const newsletter = (p) => `<form class="demo" action="${rel(p, "/thank-you/")}" method="get"><h3>Our newsletter</h3><div><label for="nl">Email</label><input id="nl" name="email" type="email" required autocomplete="email"></div><button class="btn" type="submit">Subscribe</button><p class="demo-note">Front-end demo: it shows a confirmation page and sends nothing.</p></form>`;
  const schema = { "@context": "https://schema.org", "@type": "CafeOrCoffeeShop", name: NAME, url: site.abs("/"), servesCuisine: ["Coffee", "Bakery", "Breakfast"], priceRange: "₹₹",
    address: { "@type": "PostalAddress", streetAddress: ADDRESS.street, addressLocality: ADDRESS.city, addressRegion: ADDRESS.region, postalCode: ADDRESS.postcode, addressCountry: "IN" }, hasMenu: site.abs("/menu/"),
    openingHoursSpecification: HOURS.map(([d, o, c]) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: d, opens: o, closes: c })) };

  site.add({ path: "/", title: `${NAME} | Coffee, bakery and breakfast in Surat`, description: "Slow coffee, fresh bakes and an easy breakfast in Surat. See the menu, today's specials, opening hours and how to find us.", schema: [schema],
    body: `<div class="hero"><div class="in"><h1>Coffee, bakes and a slow morning.</h1><p>A neighbourhood café in Surat with small-batch bakes, filter coffee and a table waiting for you.</p><p><a class="btn" href="menu/">View Menu</a> <a class="btn ghost" href="#find">Find Us</a></p></div></div>
<section><h2>Our story</h2><p>${esc(NAME)} began as a corner oven and a good coffee grinder. We bake each morning, brew slowly and keep the menu short so everything is made with care.</p>
<ul><li>Baked fresh every morning</li><li>Filter coffee and chai made to order</li><li>Open daily, from breakfast to late evening</li></ul></section>
<section><h2>Chef's specials</h2><div class="grid">${SPECIALS.map(([n, d, p, best]) => `<article class="card"><h3>${esc(n)} ${best ? '<span class="tag best">Best seller</span>' : ""}</h3><p>${esc(d)}</p><p class="price">₹${p}</p></article>`).join("")}</div><p class="demo-note">Prices are sample prices for this fictional café.</p></section>
<section id="find"><h2>Find us</h2><div class="grid"><div><p>${esc(ADDRESS.street)}<br>${esc(ADDRESS.city)}, ${esc(ADDRESS.region)} ${esc(ADDRESS.postcode)}</p><p><a class="btn ghost" href="${maps}">Open in maps</a></p><p class="demo-note">The address is a placeholder.</p></div><div><h3>Opening hours</h3>${hoursTable}</div></div></section>
<section>${newsletter("/")}</section>` });
  site.add({ path: "/menu/", title: `Menu | ${NAME}`, description: "Coffee, tea, bakery, breakfast and cold drinks with sample prices. Filter by category or show vegetarian items only.", crumbs: [["Home", "/"], ["Menu", "/menu/"]],
    schema: [{ "@context": "https://schema.org", "@type": "Menu", name: `${NAME} menu`, hasMenuSection: MENU.map((m) => ({ "@type": "MenuSection", name: m.cat, hasMenuItem: m.items.map(([n, p, , d]) => ({ "@type": "MenuItem", name: n, description: d, offers: { "@type": "Offer", price: String(p), priceCurrency: "INR" } })) })) }],
    body: `<div class="page"><h1>Menu</h1><p>No online ordering: this is an information site. Please ask our team about allergens before you order; the tags below are sample information.</p>
<div class="filters" id="menuFilters" role="group" aria-label="Filter the menu"><button type="button" data-cat="all" aria-pressed="true">All</button>${MENU.map((m) => `<button type="button" data-cat="${esc(m.cat)}" aria-pressed="false">${esc(m.cat)}</button>`).join("")}</div>
<p><label><input type="checkbox" id="vegOnly" style="width:auto"> Vegetarian only</label> <span id="menuCount" aria-live="polite"></span></p>
${MENU.map((m) => `<section data-cat="${esc(m.cat)}"><h2>${esc(m.cat)}</h2><ul class="menu-list">${m.items.map(([n, p, tags, d]) => `<li data-cat="${esc(m.cat)}" data-tags="${esc(tags.join(","))}"><div><b>${esc(n)}</b> ${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}<br><span>${esc(d)}</span></div><span class="price">₹${p}</span></li>`).join("")}</ul></section>`).join("")}</div>` });
  site.add({ path: "/about/", title: `About | ${NAME}`, description: `The story of ${NAME}, a small Surat café built around fresh bakes and slow coffee.`, crumbs: [["Home", "/"], ["About", "/about/"]],
    body: `<div class="page"><h1>About us</h1><p>We started with one oven and a simple idea: make a few things well and serve them warm. The bakers arrive before sunrise, the coffee is brewed slowly, and the menu stays small enough that we can keep our standards.</p><p>Come for breakfast, stay for a long conversation, or take a loaf home.</p><p><a class="btn" href="../menu/">See the menu</a></p></div>` });
  const tiles = [["The front counter", ["#7a3812", "#d99560"], "cup"], ["Morning bakes", ["#b4683a", "#f3d3a8"], "none"], ["The reading corner", ["#4a2a18", "#a56a3f"], "none"], ["Cold brew bar", ["#2e1d12", "#8a5a36"], "cup"], ["Weekend brunch", ["#c98650", "#f7e1c2"], "none"], ["The terrace", ["#6b4226", "#c79a6b"], "none"]];
  site.add({ path: "/gallery/", title: `Gallery | ${NAME}`, description: "A few glimpses of the café. Placeholder artwork stands in for real photographs.", crumbs: [["Home", "/"], ["Gallery", "/gallery/"]],
    body: `<div class="page"><h1>Gallery</h1><p class="demo-note">Illustrated placeholders. Replace them with real photographs of the café.</p><div class="gal">${tiles.map(([c, col, m]) => `<figure><div role="img" aria-label="${esc(c)} (placeholder artwork)">${art(480, 360, col, c, m)}</div><figcaption>${esc(c)}</figcaption></figure>`).join("")}</div></div>` });
  site.add({ path: "/contact/", title: `Contact and opening hours | ${NAME}`, description: `Address, opening hours and a way to reach ${NAME} in Surat.`, crumbs: [["Home", "/"], ["Contact", "/contact/"]], schema: [schema],
    body: `<div class="page"><h1>Contact</h1><div class="grid"><div><p>${esc(ADDRESS.street)}<br>${esc(ADDRESS.city)}, ${esc(ADDRESS.region)} ${esc(ADDRESS.postcode)}</p><p>Phone: +91 00000 00000 (placeholder)<br>Email: hello@example-saffroncrumb.in (placeholder)</p><p><a class="btn ghost" href="${maps}">Open in maps</a></p></div><div><h2>Opening hours</h2>${hoursTable}</div></div>${newsletter("/contact/")}</div>` });
  site.add({ path: "/thank-you/", noindex: true, title: `Thank you | ${NAME}`, description: "Confirmation for the newsletter demo.", body: `<div class="page"><h1>Thank you</h1><p>This is the confirmation page of a demo form. Nothing was sent.</p><p><a class="btn" href="../">Back home</a></p></div>` });
  site.add({ path: "/404.html", noindex: true, title: `Page not found | ${NAME}`, description: "That page does not exist.", body: `<div class="page"><h1>Page not found</h1><p><a href="/">Back home</a></p></div>` });
  return site;
}
module.exports = { build, HOURS, MENU };

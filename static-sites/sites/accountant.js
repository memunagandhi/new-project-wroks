// Mehta & Associates, Chartered Accountants: a trust-first single-page website (fictional firm, sample content).
const { Site, esc, MENU_JS, BASE_CSS } = require("../lib/site");
const FORMS_JS = require("../lib/forms");

const NAME = "Mehta & Associates";
const SERVICES = [
  ["Tax planning and filing", "Help preparing and filing returns for individuals, partnerships and companies, with a clear explanation of what is filed and why."],
  ["Statutory audits", "Independent audits carried out to the standards that apply to your organisation."],
  ["Business advisory", "A second opinion on pricing, cash flow, budgeting and growth decisions."],
  ["GST compliance", "Registration, return filing and reconciliations, so your records and returns match."],
  ["Company formation", "Choosing a structure, registering the entity and setting up the first filings."],
  ["Wealth management", "Planning for savings and investments, explained in plain language and based on your goals."],
];
const STATS = [["Assets managed", "₹00 crore"], ["Clients served", "000+"], ["Years in practice", "00"], ["Filings completed on time", "00%"]];
const TESTIMONIALS = [["The explanations were clear and unhurried. We always knew what was being filed and why.", "Sample client, retail business"], ["Our monthly accounts became something we could actually read.", "Sample client, services company"], ["They answered the questions we did not know to ask.", "Sample client, family partnership"]];
const css = `:root{--bg:#f6f8fb;--ink:#14213d;--mute:#5a6780;--line:#dbe2ee;--accent:#1d4e89;--accent-d:#163c6b;--gold:#b8892b;--card:#fff;--focus:#1d4e89}
@media(prefers-color-scheme:dark){:root{--bg:#0c1220;--ink:#e8edf6;--mute:#9fb0cc;--line:#25324d;--accent:#7fb0f0;--accent-d:#a7c8f6;--gold:#e0b85a;--card:#121b30}}
${BASE_CSS}
body{font:17px/1.65 system-ui,Segoe UI,Arial,sans-serif;color:var(--ink);background:var(--bg)}h1,h2,h3{font-family:Georgia,serif;line-height:1.2}a{color:var(--accent-d)}
header.site{position:sticky;top:0;z-index:20;background:var(--card);border-bottom:1px solid var(--line);display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:12px 20px}.brand{font:700 1.2rem Georgia,serif;text-decoration:none;color:var(--ink)}
#nav{display:flex;gap:18px;flex-wrap:wrap}#nav a{text-decoration:none;color:var(--ink);font-size:15px}#nav a.cta{background:var(--accent);color:#fff;padding:8px 14px;border-radius:6px}.menu-btn{border:1px solid var(--line);background:var(--card);color:var(--ink);padding:8px 14px;border-radius:8px}
.hero{background:linear-gradient(135deg,#0f2a4d,#1d4e89);color:#fff;padding:80px 20px}.hero .in{max-width:1100px;margin:0 auto}.hero h1{font-size:clamp(2.1rem,5vw,3.4rem);max-width:760px;margin:.2em 0}.hero p{max-width:620px;font-size:1.15rem}
.btn{display:inline-block;background:var(--gold);color:#16130a;padding:12px 22px;border-radius:6px;text-decoration:none;font-weight:700;border:0;cursor:pointer;font-size:1rem}.btn.alt{background:transparent;color:#fff;border:2px solid #fff}
main>section{max-width:1100px;margin:0 auto;padding:44px 20px;scroll-margin-top:70px}.stats{background:var(--card);border-block:1px solid var(--line)}.stats .in{max-width:1100px;margin:0 auto;padding:28px 20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:18px;text-align:center}.stats b{display:block;font:700 2rem Georgia,serif;color:var(--accent-d)}.stats span{color:var(--mute);font-size:14px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:18px}.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:18px}blockquote{margin:0;background:var(--card);border-left:4px solid var(--gold);padding:14px 18px;border-radius:6px}cite{display:block;margin-top:8px;font-size:14px;color:var(--mute);font-style:normal}
form.demo{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:20px;max-width:620px;display:grid;gap:12px}label{display:block;font-size:14px;color:var(--mute);margin-bottom:3px}input,select,textarea{width:100%;padding:10px 12px;font:inherit;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:6px}
.sample{background:#fff7e0;color:#4a3b00;border:1px solid #ecd48a;padding:8px 12px;border-radius:6px;font-size:14px}@media(prefers-color-scheme:dark){.sample{background:#2c2410;color:#f3dc9a;border-color:#5a4a1c}}
footer.site{border-top:1px solid var(--line);padding:24px 20px;max-width:1100px;margin:0 auto;font-size:14px;color:var(--mute)}`;

function build() {
  const site = new Site({
    id: "accountant", name: NAME, domain: "https://www.example-mehtaca.in", lang: "en-IN", themeColor: "#1d4e89", css, js: MENU_JS + "\n" + FORMS_JS,
    nav: [["Services", "#services"], ["Experience", "#experience"], ["About", "#about"], ["Clients", "#clients"], ["Book a consultation", "#contact", "cta"]],
    footer: () => `<p><b>${esc(NAME)}</b>, Chartered Accountants · Surat (sample address and details)</p><p>General information only. Nothing on this page is tax, audit or legal advice.</p>`,
    notice: "Fictional firm. The figures, client feedback and contact details on this page are sample content, and this is not a real business listing.",
  });
  site.add({
    path: "/", title: `${NAME} | Chartered accountants, Surat`, description: "A one-page website for a chartered accountancy firm: clear services, sample proof of experience and a simple enquiry form.",
    schema: [{ "@context": "https://schema.org", "@type": "AccountingService", name: NAME, url: site.abs("/"), description: "Tax, audit, GST and business advisory services.", areaServed: "IN", hasOfferCatalog: { "@type": "OfferCatalog", name: "Services", itemListElement: SERVICES.map(([n]) => ({ "@type": "Offer", itemOffered: { "@type": "Service", name: n } })) } }],
    body: `<div class="hero"><div class="in"><h1>Accounts, tax and audit explained in plain language.</h1><p>We help owners and families keep their finances in order and their filings on time, with advice you can understand.</p><p><a class="btn" href="#contact">Book a Consultation</a> <a class="btn alt" href="#services">View services</a></p></div></div>
<div class="stats" id="experience" style="scroll-margin-top:70px"><div class="in" role="group" aria-label="Firm facts (sample figures)">${STATS.map(([l, v]) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join("")}</div><p class="sample" style="max-width:1060px;margin:0 auto 20px">Sample figures: the numbers above are placeholders and must be replaced with facts the firm can prove.</p></div>
<section id="services"><h2>Services</h2><div class="grid">${SERVICES.map(([n, d]) => `<article class="card"><h3>${esc(n)}</h3><p>${esc(d)}</p></article>`).join("")}</div></section>
<section id="about"><h2>About the firm</h2><p>${esc(NAME)} is a fictional chartered accountancy practice used to show how a trust-first page can work. The story would normally cover when the firm started, who leads it, the kinds of clients it serves and how it works with them.</p><p>Credentials, membership numbers and registrations belong here once they are real and verifiable.</p></section>
<section id="clients"><h2>Client feedback</h2><p class="sample">These three quotes are sample content, not real testimonials.</p><div class="grid">${TESTIMONIALS.map(([q, who]) => `<blockquote><p>“${esc(q)}”</p><cite>${esc(who)}</cite></blockquote>`).join("")}</div></section>
<section id="contact"><h2>Book a consultation</h2><form class="demo" action="thank-you/" method="get"><div><label for="n">Name</label><input id="n" name="name" required autocomplete="name"></div>
<div><label for="e">Email</label><input id="e" name="email" type="email" required autocomplete="email"></div><div><label for="p">Phone</label><input id="p" name="phone" type="tel" data-kind="phone" autocomplete="tel"></div>
<div><label for="s">Service needed</label><select id="s" name="service" required><option value="">Choose a service</option>${SERVICES.map(([n]) => `<option>${esc(n)}</option>`).join("")}</select></div>
<div><label for="m">Message</label><textarea id="m" name="message" rows="4"></textarea></div><button class="btn" type="submit">Request a consultation</button><p class="demo-note">Front-end demo: it shows a confirmation page and sends nothing.</p></form></section>`,
  });
  site.add({ path: "/thank-you/", noindex: true, title: `Thank you | ${NAME}`, description: "Confirmation for the consultation demo.", body: `<section><h1>Thank you</h1><p>This is the confirmation page of a demo form. Nothing was sent.</p><p><a class="btn" href="../">Back to the page</a></p></section>` });
  site.add({ path: "/404.html", noindex: true, title: `Page not found | ${NAME}`, description: "That page does not exist.", body: `<section><h1>Page not found</h1><p><a href="/">Back to the home page</a></p></section>` });
  return site;
}
module.exports = { build, SERVICES };

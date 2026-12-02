// Hearthline Renovations: a quote-first single-page website (fictional brand).
const { Site, esc, art, MENU_JS, BASE_CSS } = require("../lib/site");
const FORMS_JS = require("../lib/forms");

const NAME = "Hearthline Renovations";
const css = `:root{--bg:#fbf7f2;--ink:#2a2420;--mute:#6f655c;--line:#e7ddd2;--accent:#b4532a;--accent-d:#8f3f1d;--card:#fff;--focus:#b4532a}
@media(prefers-color-scheme:dark){:root{--bg:#171310;--ink:#f4ece4;--mute:#b3a699;--line:#352d26;--accent:#e08a5f;--accent-d:#f0a077;--card:#201a16}}
${BASE_CSS}
body{font:17px/1.65 system-ui,Segoe UI,Arial,sans-serif;color:var(--ink);background:var(--bg)}h1,h2,h3{font-family:Georgia,'Times New Roman',serif;line-height:1.2}a{color:var(--accent-d)}
header.site{display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:14px 20px;max-width:1100px;margin:0 auto}.brand{font:700 1.2rem Georgia,serif;text-decoration:none;color:var(--ink)}
#nav{display:flex;gap:20px;align-items:center}#nav a{text-decoration:none;color:var(--ink)}#nav a.cta,.btn{background:var(--accent);color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:600;border:0;cursor:pointer;font-size:1rem}.btn.ghost{background:transparent;color:var(--accent-d);border:2px solid var(--accent)}
.menu-btn{border:1px solid var(--line);background:var(--card);color:var(--ink);padding:8px 14px;border-radius:8px}
.hero{max-width:1100px;margin:0 auto;padding:40px 20px;display:grid;grid-template-columns:1.1fr .9fr;gap:32px;align-items:center}.hero h1{font-size:clamp(2.2rem,5vw,3.6rem);margin:.2em 0}.eyebrow{font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:var(--accent-d);font-weight:700}
.hero .art{border-radius:20px;overflow:hidden;aspect-ratio:4/3}.hero .art svg{width:100%;height:100%;object-fit:cover}.tags{color:var(--mute)}
section{max-width:1100px;margin:0 auto;padding:36px 20px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:18px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px}.card .n{color:var(--accent-d);font-weight:800}
.steps{counter-reset:s;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:18px;padding:0;list-style:none}.steps li{counter-increment:s;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px}
.steps li::before{content:counter(s);display:inline-grid;place-items:center;width:34px;height:34px;border-radius:50%;background:var(--accent);color:#fff;font-weight:700;margin-bottom:8px}
details{border-bottom:1px solid var(--line);padding:12px 0}summary{cursor:pointer;font-weight:700}
form.demo{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px;max-width:560px;display:grid;gap:12px}label{display:block;font-size:14px;color:var(--mute);margin-bottom:3px}
input,select,textarea{width:100%;padding:10px 12px;font:inherit;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:10px}
footer.site{border-top:1px solid var(--line);padding:24px 20px;max-width:1100px;margin:0 auto;font-size:14px;color:var(--mute)}
@media(max-width:820px){.hero{grid-template-columns:1fr}#nav{padding:8px 0;gap:10px}}`;

const FAQ = [
  ["What should I prepare before asking for a quote?", "A few photos of the space, a rough idea of the room and a short list of what you would like to improve. Exact measurements can wait until later."],
  ["Can I begin with just one room?", "Yes. Many projects start with a single kitchen or bathroom, and the plan can grow from there if you want it to."],
  ["Will every renovation follow the same process?", "No. The steps stay the same, but the detail depends on the space, the scope and the decisions you still need to make."],
];

function build() {
  const site = new Site({
    id: "renovation", name: NAME, domain: "https://www.example-hearthline.com", lang: "en-IN", themeColor: "#fbf7f2", css, js: MENU_JS + "\n" + FORMS_JS,
    nav: [["What we do", "#services"], ["Our approach", "#approach"], ["Questions", "#questions"], ["Plan your renovation", "#contact", "cta"]],
    footer: () => `<p><b>${esc(NAME)}</b> · Kitchens, bathrooms and whole-home updates.</p><p>Phone: +91 00000 00000 (placeholder) · hello@example-hearthline.com (placeholder)</p>`,
  });
  site.add({
    path: "/", title: `${NAME} | Kitchen, bathroom and home renovation`, description: "Plan a kitchen, bathroom or whole-home renovation in plain steps, and ask for a first conversation with a short quote request.",
    schema: [{ "@context": "https://schema.org", "@type": "HomeAndConstructionBusiness", name: NAME, url: site.abs("/"), description: "Kitchen, bathroom and whole-home renovations." },
      { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }],
    body: `<div class="hero"><div><p class="eyebrow">Homes, made more yours</p><h1>Make room for the way you live.</h1>
<p>Thoughtful home renovations, shaped around your routines, your space and the details that make it feel like yours.</p>
<p><a class="btn" href="#contact">Plan a first conversation</a> <a class="btn ghost" href="#services">Explore what we do</a></p><p class="tags">Kitchens · Bathrooms · Whole-home updates</p></div>
<div class="art" role="img" aria-label="Illustration of a house in warm tones">${art(640, 480, ["#c96a3d", "#f0c9a8"], "House illustration", "house")}</div></div>
<section id="services"><p class="eyebrow">Room to exhale</p><h2>Spaces that feel like home.</h2><div class="cards">
<article class="card"><span class="n">01</span><h3>Kitchens with room to gather</h3><p>Layouts that make cooking and sitting together easier, with storage planned from the start.</p><p><a href="#contact">Ask about a kitchen</a></p></article>
<article class="card"><span class="n">02</span><h3>Bathrooms made for a slower start</h3><p>Calm, practical bathrooms with good light, ventilation and fittings you can maintain.</p><p><a href="#contact">Ask about a bathroom</a></p></article>
<article class="card"><span class="n">03</span><h3>Whole-home updates, thoughtfully joined</h3><p>Rooms updated as one plan, so floors, walls and lighting feel connected.</p><p><a href="#contact">Ask about a home update</a></p></article></div></section>
<section id="approach"><p class="eyebrow">Our approach</p><h2>A clearer process, from day one</h2><ol class="steps">
<li><h3>Tell us what is not working</h3><p>Share a few photos and what you would like to change. No need to have the answers yet.</p></li>
<li><h3>Make a considered plan</h3><p>We talk through options, order of work and what each choice affects, in plain language.</p></li>
<li><h3>Move forward with clarity</h3><p>You decide when you are ready, with the scope written down before work begins.</p></li></ol></section>
<section id="questions"><h2>Questions</h2>${FAQ.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</section>
<section id="contact"><p class="eyebrow">Plan your renovation</p><h2>Ready to make more room for living?</h2>
<form class="demo" action="thank-you/" method="get"><div><label for="n">Your name</label><input id="n" name="name" required autocomplete="name"></div>
<div><label for="p">Phone</label><input id="p" name="phone" type="tel" data-kind="phone" required autocomplete="tel"></div>
<div><label for="t">What would you like to renovate?</label><select id="t" name="project" required><option value="">Choose one</option><option>Kitchen</option><option>Bathroom</option><option>Whole home</option><option>Not sure yet</option></select></div>
<div><label for="m">Anything we should know? (optional)</label><textarea id="m" name="message" rows="3"></textarea></div>
<button class="btn" type="submit">Request a conversation</button><p class="demo-note">This form is a front-end demo: it moves to a confirmation page and does not send your details anywhere.</p></form></section>`,
  });
  site.add({ path: "/thank-you/", noindex: true, title: `Thank you | ${NAME}`, description: "Confirmation page for the quote request demo.",
    body: `<section><h1>Thank you</h1><p>This is the confirmation page of a demo form. In a live site your request would reach the renovation team, who would reply to arrange a first conversation.</p><p><a class="btn" href="../">Back to the home page</a></p></section>` });
  site.add({ path: "/404.html", noindex: true, title: `Page not found | ${NAME}`, description: "That page does not exist.", body: `<section><h1>Page not found</h1><p><a href="/">Back to the home page</a></p></section>` });
  return site;
}
module.exports = { build, FAQ };

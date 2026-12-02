// Studio Ardra: an editorial lookbook website with an archive, slide selector, full-screen menu and a private-exhibition pop-up (fictional).
const { Site, esc, art, BASE_CSS } = require("../lib/site");
const FORMS_JS = require("../lib/forms");

const NAME = "Studio Ardra";
const DROPS = [
  ["Drop 01", "Edition of 12", "2024", "Heavy cotton twill", ["#1d1d22", "#6b6f85"]], ["Drop 02", "Edition of 8", "2024", "Washed silk habotai", ["#5b3a4a", "#d9b8c4"]],
  ["Drop 03", "Edition of 10", "2025", "Boiled wool", ["#2b3a34", "#97ad9f"]], ["Drop 04", "Edition of 6", "2025", "Raw linen", ["#7a6a55", "#e8dcc6"]], ["Drop 05", "Edition of 9", "2026", "Cotton sateen", ["#22304a", "#8fa3c8"]],
];
const METHOD = [["Draping", "Fabric is draped on a form and pinned in space before any pattern is drawn, so the shape comes from the cloth."], ["Material selection", "We test fibres for weight, fall and how they hold a fold, and choose the one that suits the form."], ["Finishing", "Seams, edges and linings are finished by hand, then pressed into their final shape."]];
const css = `:root{--bg:#0f0f12;--ink:#f2f0ec;--mute:#a7a39a;--line:#2a2a30;--accent:#e9e4d8;--focus:#fff}
@media(prefers-color-scheme:light){:root{--bg:#f3f1ec;--ink:#14141a;--mute:#5c5a54;--line:#d8d4ca;--accent:#14141a;--focus:#14141a}}
${BASE_CSS}
body{font:18px/1.7 system-ui,Segoe UI,Arial,sans-serif;color:var(--ink);background:var(--bg)}h1,h2,h3{font-family:Georgia,serif;font-weight:400;line-height:1.15}a{color:var(--ink)}
header.site{position:fixed;top:0;left:0;right:0;z-index:30;display:flex;justify-content:space-between;align-items:center;padding:16px 26px;mix-blend-mode:normal;background:linear-gradient(var(--bg),transparent)}.brand{font:700 1rem system-ui;letter-spacing:.3em;text-transform:uppercase;text-decoration:none;color:var(--ink)}
.menu-btn{display:block!important;border:1px solid var(--ink);background:transparent;color:var(--ink);padding:8px 16px;font:13px system-ui;letter-spacing:.14em;text-transform:uppercase;cursor:pointer}
#nav{display:none;position:fixed;inset:0;z-index:25;background:var(--bg);flex-direction:column;justify-content:center;align-items:center;gap:22px}#nav.open{display:flex!important}#nav a{font:clamp(2rem,6vw,3.4rem) Georgia,serif;text-decoration:none;color:var(--ink)}#nav a[aria-current=page]{border-bottom:2px solid var(--ink)}
.hero{min-height:100vh;display:grid;align-items:end;position:relative;overflow:hidden}.hero .bg{position:absolute;inset:0}.hero .bg svg{width:100%;height:100%;object-fit:cover}.hero .in{position:relative;padding:120px 26px 60px;max-width:1200px;margin:0 auto;width:100%;background:linear-gradient(transparent,rgba(0,0,0,.65));color:#fff}
.hero h1{font-size:clamp(2.6rem,8vw,6rem);max-width:900px;margin:.1em 0}.btn{display:inline-block;border:1px solid currentColor;padding:13px 26px;text-decoration:none;font:13px system-ui;letter-spacing:.16em;text-transform:uppercase;background:transparent;color:inherit;cursor:pointer;margin:4px 8px 4px 0}.btn.solid{background:var(--accent);color:var(--bg);border-color:var(--accent)}
main>section,.page{max-width:1200px;margin:0 auto;padding:90px 26px}.page{padding-top:130px}.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:30px}.stage{border-top:1px solid var(--line);padding-top:14px}.stage .n{color:var(--mute);font:13px system-ui;letter-spacing:.2em}
.slider{position:relative}.slides{display:grid}.slide{grid-area:1/1;opacity:0;visibility:hidden;transition:opacity .4s}.slide.on{opacity:1;visibility:visible}.slide .art{aspect-ratio:16/9;overflow:hidden}.slide .art svg{width:100%;height:100%;object-fit:cover}.slide .cap{padding:12px 0;color:var(--mute)}
.ctl{display:flex;gap:10px;align-items:center;margin-top:10px}.ctl button{border:1px solid var(--ink);background:transparent;color:var(--ink);padding:8px 14px;cursor:pointer;font:inherit}.dots{display:flex;gap:8px}.dots button{width:14px;height:14px;padding:0;border-radius:50%}.dots button[aria-current=true]{background:var(--ink)}
.filters{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0}.filters button{border:1px solid var(--ink);background:transparent;color:var(--ink);padding:7px 14px;cursor:pointer;font:inherit}.filters button[aria-pressed=true]{background:var(--ink);color:var(--bg)}
.drops{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:26px;padding:0;list-style:none}.drops li[hidden]{display:none}.drops .art{aspect-ratio:3/4;overflow:hidden;margin-bottom:10px}.drops .art svg{width:100%;height:100%;object-fit:cover}.meta{color:var(--mute);font-size:15px}
dialog{background:var(--bg);color:var(--ink);border:1px solid var(--ink);padding:28px;max-width:460px;width:calc(100% - 32px)}dialog::backdrop{background:#000a}
form.demo{display:grid;gap:16px;max-width:560px}label{display:block;font:13px system-ui;letter-spacing:.1em;text-transform:uppercase;color:var(--mute);margin-bottom:4px}input,select,textarea{width:100%;padding:12px;font:inherit;background:transparent;color:var(--ink);border:1px solid var(--line)}
footer.site{border-top:1px solid var(--line);padding:40px 26px;max-width:1200px;margin:0 auto;font-size:14px;color:var(--mute)}`;

const JS = `(function(){
  var b=document.getElementById('menuBtn'),n=document.getElementById('nav'),last=null;
  function set(o){n.classList.toggle('open',o);b.setAttribute('aria-expanded',o?'true':'false');b.textContent=o?'Close':'Menu';document.body.style.overflow=o?'hidden':'';if(o){var f=n.querySelector('a');if(f)f.focus();}else if(last){b.focus();}}
  if(b&&n){b.addEventListener('click',function(){last=b;set(b.getAttribute('aria-expanded')!=='true');});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&b.getAttribute('aria-expanded')==='true'){set(false);}
      if(e.key==='Tab'&&b.getAttribute('aria-expanded')==='true'){var f=[b].concat([].slice.call(n.querySelectorAll('a'))),i=f.indexOf(document.activeElement);if(e.shiftKey&&i<=0){e.preventDefault();f[f.length-1].focus();}else if(!e.shiftKey&&i===f.length-1){e.preventDefault();f[0].focus();}}});
    [].forEach.call(n.querySelectorAll('a'),function(a){a.addEventListener('click',function(){set(false);});});}
  // slide selector
  [].forEach.call(document.querySelectorAll('[data-slider]'),function(s){
    var sl=[].slice.call(s.querySelectorAll('.slide')),dots=s.querySelector('.dots'),i=0,live=s.querySelector('.live');
    sl.forEach(function(x,k){var d=document.createElement('button');d.type='button';d.setAttribute('aria-label','Show slide '+(k+1));d.addEventListener('click',function(){go(k);});dots.appendChild(d);});
    function go(k){i=(k+sl.length)%sl.length;sl.forEach(function(x,j){x.classList.toggle('on',j===i);x.setAttribute('aria-hidden',j===i?'false':'true');});[].forEach.call(dots.children,function(d,j){d.setAttribute('aria-current',j===i?'true':'false');});live.textContent='Slide '+(i+1)+' of '+sl.length;}
    s.querySelector('[data-prev]').addEventListener('click',function(){go(i-1);});s.querySelector('[data-next]').addEventListener('click',function(){go(i+1);});
    s.addEventListener('keydown',function(e){if(e.key==='ArrowLeft')go(i-1);if(e.key==='ArrowRight')go(i+1);});go(0);});
  // archive filter by year
  var fb=document.getElementById('yearFilters');
  if(fb){var bt=[].slice.call(fb.querySelectorAll('button')),its=[].slice.call(document.querySelectorAll('.drops li')),out=document.getElementById('dropCount');
    bt.forEach(function(x){x.addEventListener('click',function(){bt.forEach(function(y){y.setAttribute('aria-pressed',y===x?'true':'false');});var yr=x.dataset.year,c=0;its.forEach(function(li){var ok=yr==='all'||li.dataset.year===yr;li.hidden=!ok;if(ok)c++;});out.textContent=c+' drops';});});}
  // private exhibition pop-up: opens only when asked for, never automatically
  var dlg=document.getElementById('privateDlg');
  if(dlg){[].forEach.call(document.querySelectorAll('[data-open-private]'),function(x){x.addEventListener('click',function(e){e.preventDefault();if(dlg.showModal)dlg.showModal();else dlg.setAttribute('open','');});});
    [].forEach.call(dlg.querySelectorAll('[data-close]'),function(x){x.addEventListener('click',function(){if(dlg.close)dlg.close();else dlg.removeAttribute('open');});});}
})();`;

function build() {
  const site = new Site({
    id: "lookbook", name: NAME, domain: "https://www.example-studio-ardra.com", lang: "en", themeColor: "#0f0f12", css, js: JS + "\n" + FORMS_JS,
    nav: [["Home", "/"], ["Lookbook Archive", "/archive/"], ["Atelier", "/atelier/"], ["Inquiries", "/inquiries/"]],
    footer: (L) => `<p>${esc(NAME)} · Garments as an exhibition · <a href="${L("/inquiries/")}">Start a commission</a></p><p>Photographs on this demo are placeholder artwork. Contact and social links are placeholders.</p>`,
    notice: "Fictional studio with sample content. The commission form is a front-end demo and sends nothing.",
  });
  const dialog = `<dialog id="privateDlg" aria-labelledby="pdT"><h2 id="pdT">Private exhibition</h2><p>A small viewing of the newest drop, by invitation. Ask for access and we will reply with dates.</p><p><a class="btn solid" href="REL_INQ?topic=private-access">Request Private Access</a> <button class="btn" type="button" data-close>Close</button></p></dialog>`;
  const slider = `<div class="slider" data-slider tabindex="0" role="group" aria-roledescription="carousel" aria-label="Selected looks"><div class="slides">${DROPS.slice(0, 4).map(([t, e, y, f, c], i) => `<figure class="slide" style="margin:0" aria-label="Slide ${i + 1}"><div class="art" role="img" aria-label="${esc(t)}, ${esc(f)} (placeholder artwork)">${art(1200, 675, c, t, "dress")}</div><figcaption class="cap">${esc(t)} · ${esc(f)} · ${y}</figcaption></figure>`).join("")}</div><div class="ctl"><button type="button" data-prev>Previous</button><div class="dots" role="group" aria-label="Choose a slide"></div><button type="button" data-next>Next</button><span class="live" aria-live="polite"></span></div></div>`;
  const dropList = `<ul class="drops">${DROPS.map(([t, e, y, f, c]) => `<li data-year="${y}"><div class="art" role="img" aria-label="${esc(t)}, ${esc(f)} (placeholder artwork)">${art(600, 800, c, t, "dress")}</div><h3>${esc(t)}</h3><p class="meta">${esc(e)} · ${y}<br>${esc(f)}</p></li>`).join("")}</ul>`;
  site.add({ path: "/", title: `${NAME} | Architectural silhouettes and form`, description: "A design studio shown as a body of work: a curated exhibition, the atelier method and archive drops. Start a commission conversation.",
    schema: [{ "@context": "https://schema.org", "@type": "Organization", name: NAME, url: site.abs("/"), description: "Design studio making garments as an exhibition." }],
    body: `<div class="hero"><div class="bg" role="img" aria-label="Hero, placeholder artwork">${art(1800, 1100, ["#14141a", "#5a5f7a"], "Hero", "dress")}</div><div class="in"><p>Studio Ardra</p><h1>Architectural Silhouettes &amp; Form</h1><p>Garments presented like an exhibition, made through a patient atelier method.</p><p><a class="btn" href="archive/">Request Lookbook</a> <a class="btn" href="inquiries/?topic=discussion">Initiate Discussion</a></p></div></div>
<section><h2>Curated exhibition</h2><p style="max-width:640px">A case study in form: five looks from a recent exhibition, each built around a single structural idea. Use the buttons or the arrow keys to move between them.</p>${slider}</section>
<section><h2>Atelier method</h2><div class="cols">${METHOD.map(([t, d], i) => `<div class="stage"><span class="n">0${i + 1}</span><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join("")}</div></section>
<section><h2>Selected archive drops</h2>${dropList.replace(/<li data-year="(\d+)">/g, '<li data-year="$1">')}<p><a class="btn" href="archive/">Open the archive</a> <a class="btn solid" href="#" data-open-private>Request Private Access</a></p></section>${dialog.replace("REL_INQ", "inquiries/")}` });
  site.add({ path: "/archive/", title: `Lookbook Archive | ${NAME}`, description: "Every archive drop with its edition size, year and fabric. Filter by year.", crumbs: [["Home", "/"], ["Lookbook Archive", "/archive/"]],
    body: `<div class="page"><h1>Lookbook Archive</h1><p>Each drop is a limited edition. Filter by year.</p><div class="filters" id="yearFilters" role="group" aria-label="Filter by year"><button type="button" data-year="all" aria-pressed="true">All</button>${[...new Set(DROPS.map((d) => d[2]))].map((y) => `<button type="button" data-year="${y}" aria-pressed="false">${y}</button>`).join("")}</div><p id="dropCount" aria-live="polite">${DROPS.length} drops</p>${dropList}<p><a class="btn solid" href="#" data-open-private>Request Private Access</a></p></div>${dialog.replace("REL_INQ", "../inquiries/")}` });
  site.add({ path: "/atelier/", title: `Atelier | ${NAME}`, description: "The atelier method: draping, material selection and finishing.", crumbs: [["Home", "/"], ["Atelier", "/atelier/"]],
    body: `<div class="page"><h1>Atelier</h1><div class="cols">${METHOD.map(([t, d], i) => `<div class="stage"><span class="n">0${i + 1}</span><h2 style="font-size:1.6rem">${esc(t)}</h2><p>${esc(d)}</p></div>`).join("")}</div><p><a class="btn solid" href="../inquiries/?topic=discussion">Initiate Discussion</a></p></div>` });
  site.add({ path: "/inquiries/", title: `Inquiries and commissions | ${NAME}`, description: "Start a commission conversation. The form is a front-end demo and sends nothing.", crumbs: [["Home", "/"], ["Inquiries", "/inquiries/"]],
    body: `<div class="page"><h1>Inquiries</h1><p>Request the lookbook, begin a commission or ask for private access.</p><form class="demo" action="../thank-you/" method="get"><div><label for="n">Name</label><input id="n" name="name" required autocomplete="name"></div><div><label for="e">Email</label><input id="e" name="email" type="email" required autocomplete="email"></div><div><label for="t">I would like to</label><select id="t" name="topic"><option value="lookbook">Request the lookbook</option><option value="discussion">Begin a commission discussion</option><option value="private-access">Request private access</option></select></div><div><label for="m">Message</label><textarea id="m" name="message" rows="4"></textarea></div><button class="btn solid" type="submit">Send</button><p class="demo-note">Front-end demo: it shows a confirmation page and sends nothing.</p></form></div>` });
  site.add({ path: "/thank-you/", noindex: true, title: `Thank you | ${NAME}`, description: "Confirmation for the commission demo.", body: `<div class="page"><h1>Thank you</h1><p>This is the confirmation page of a demo form. Nothing was sent.</p><p><a class="btn" href="../">Back home</a></p></div>` });
  site.add({ path: "/404.html", noindex: true, title: `Page not found | ${NAME}`, description: "That page does not exist.", body: `<div class="page"><h1>Page not found</h1><p><a href="/">Back home</a></p></div>` });
  return site;
}
module.exports = { build, DROPS };

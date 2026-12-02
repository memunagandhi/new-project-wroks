// Builds the course discovery site into ./dist from data/courses.json  (node build.js)
// Pages: home, course listing (filters + compare), one detail page per course (same template), enrolment enquiry flow, thank-you, 404.
const fs = require("fs");
const path = require("path");

const D = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "courses.json"), "utf8"));
const OUT = path.join(__dirname, "dist");
const P = D.provider, NAME = P.name;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const abs = (p) => D.domain + p;
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
const gbp = (n) => "£" + n.toLocaleString("en-GB");

/* ---- intake dates: build date + offset, snapped to a sensible weekday for the schedule ---- */
const TODAY = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
function snap(d, schedule) {
  const x = new Date(d), want = schedule === "Weekends" ? [6] : [1];
  while (!want.includes(x.getUTCDay())) x.setUTCDate(x.getUTCDate() + 1);
  return x;
}
const iso = (d) => d.toISOString().slice(0, 10);
const nice = (isoStr) => new Date(isoStr + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const courses = D.courses.map((c) => {
  const intakes = c.intakes.map((i) => { const d = new Date(TODAY); d.setUTCDate(d.getUTCDate() + i.startInDays); return iso(snap(d, c.schedule)); }).sort();
  return { ...c, intakes, steps: c.steps || D.defaultEnrolmentSteps, nextStart: intakes[0] };
});
const bySlug = Object.fromEntries(courses.map((c) => [c.slug, c]));

/* ---- consistent summary rows (listing card = first 5, detail/compare = all) ---- */
const ROWS = [
  ["Format", (c) => c.format], ["Schedule", (c) => c.schedule], ["Duration", (c) => c.duration],
  ["Next start", (c) => nice(c.nextStart)], ["Price", (c) => gbp(c.price)],
  ["Time commitment", (c) => c.commitment], ["Level", (c) => c.level], ["Prerequisites", (c) => c.prerequisites.join(" ")], ["Location", (c) => c.location],
];
const CARD_ROWS = ROWS.slice(0, 5);

const rel = (from, to) => { if (to.includes(".")) return path.posix.relative(from.replace(/\/$/, "") || "/", to); const r = path.posix.relative(from.replace(/\/$/, "") || "/", to.replace(/\/$/, "") || "/"); return r ? r + "/" : "./"; };
const NAV = [["Home", "/"], ["Courses", "/courses/"], ["Enquire", "/enquire/"]];

const CSS = `:root{--bg:#f6f8fb;--card:#fff;--ink:#17202b;--mute:#5c6877;--line:#dce3ec;--accent:#1d5fd1;--accent-d:#164aa6;--ok:#1f7a3d}
@media(prefers-color-scheme:dark){:root{--bg:#0f141b;--card:#171e27;--ink:#e8edf3;--mute:#9aa7b6;--line:#2a3441;--accent:#7aa7ff;--accent-d:#a8c4ff;--ok:#6fd08c}}
*{box-sizing:border-box}body{margin:0;font:16px/1.6 system-ui,Segoe UI,Arial,sans-serif;color:var(--ink);background:var(--bg)}
a{color:var(--accent)}a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,summary:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.skip{position:absolute;left:-999px;top:8px;background:var(--ink);color:var(--bg);padding:8px 12px;z-index:20}.skip:focus{left:8px}
header.site{background:var(--card);border-bottom:1px solid var(--line);padding:12px 20px;display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.brand{font-weight:800;font-size:18px;text-decoration:none;color:var(--ink)}nav{display:flex;gap:18px}nav a{text-decoration:none;color:var(--ink)}nav a[aria-current=page]{border-bottom:2px solid var(--accent)}
main{max-width:1060px;margin:0 auto;padding:8px 20px 56px}h1{font-size:clamp(1.8rem,4vw,2.5rem);line-height:1.2;margin:.7em 0 .3em}h2{font-size:1.3rem;margin:1.8em 0 .4em}
.lead{font-size:1.15rem;color:var(--mute);max-width:720px}.crumbs{font-size:14px;color:var(--mute)}
.btn{display:inline-block;background:var(--accent);color:#fff;border:0;padding:11px 20px;border-radius:8px;font:600 15px system-ui,sans-serif;text-decoration:none;cursor:pointer}.btn:hover{background:var(--accent-d)}
.btn.ghost{background:transparent;color:var(--accent);border:1px solid var(--accent)}
.filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;margin:16px 0}
label{display:block;font-size:13px;color:var(--mute);margin-bottom:3px}input,select,textarea{width:100%;padding:9px 10px;font:inherit;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:8px}
.bar{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin:8px 0;color:var(--mute)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:16px;padding:0;list-style:none}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px;display:flex;flex-direction:column;gap:8px}.card[hidden]{display:none}
.card h2,.card h3{margin:0;font-size:1.1rem}.tag{font-size:12px;font-weight:700;color:var(--accent);text-transform:uppercase;letter-spacing:.05em}
dl.facts{margin:0;display:grid;grid-template-columns:auto 1fr;gap:3px 12px;font-size:14px}dl.facts dt{color:var(--mute)}dl.facts dd{margin:0;font-weight:600}
.card .row{display:flex;gap:10px;align-items:center;justify-content:space-between;margin-top:auto;flex-wrap:wrap}.cmp{font-size:14px;display:flex;gap:6px;align-items:center}.cmp input{width:auto}
table.t{border-collapse:collapse;width:100%;font-size:14px}.t th,.t td{border:1px solid var(--line);padding:8px;text-align:left;vertical-align:top}.t th{background:var(--bg);width:150px}
dialog{border:1px solid var(--line);border-radius:14px;max-width:900px;width:calc(100% - 24px);background:var(--card);color:var(--ink);padding:18px}dialog::backdrop{background:#0008}
.steps{counter-reset:s;padding:0;list-style:none}.steps li{counter-increment:s;padding:8px 0 8px 40px;position:relative}.steps li::before{content:counter(s);position:absolute;left:0;top:7px;width:26px;height:26px;border-radius:50%;background:var(--accent);color:#fff;font-weight:700;text-align:center;line-height:26px;font-size:13px}
details{border-bottom:1px solid var(--line);padding:8px 0}summary{cursor:pointer;font-weight:600}
form.enq{max-width:620px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px}fieldset{border:0;margin:0 0 14px;padding:0;display:grid;gap:12px}legend{font-weight:700;font-size:1.1rem;margin-bottom:8px}
.progress{display:flex;gap:6px;margin-bottom:14px;list-style:none;padding:0}.progress li{flex:1;text-align:center;font-size:13px;padding:6px;border-bottom:3px solid var(--line);color:var(--mute)}.progress li.on{border-color:var(--accent);color:var(--ink);font-weight:700}
.err{color:#c0392b;font-size:13px;min-height:16px}.summary{background:var(--bg);border-radius:8px;padding:10px 12px;font-size:14px}
footer.site{border-top:1px solid var(--line);padding:22px;text-align:center;font-size:14px;color:var(--mute)}`;

/* ---- one plain JS file: listing filters + compare, enquiry flow, thank-you summary ---- */
const JS = `(function(){
var $=function(s,r){return (r||document).querySelector(s)},$$=function(s,r){return [].slice.call((r||document).querySelectorAll(s))};
var dataEl=$('#course-data'),COURSES=dataEl?JSON.parse(dataEl.textContent):[];
var params=new URLSearchParams(location.search);

/* ---------- listing: filter, sort, compare ---------- */
var list=$('#list');
if(list){
  var cards=$$('.card',list),ctrl={q:$('#f-q'),format:$('#f-format'),schedule:$('#f-schedule'),level:$('#f-level'),subject:$('#f-subject'),sort:$('#f-sort')};
  ['q','format','schedule','level','subject'].forEach(function(k){if(params.get(k)&&ctrl[k])ctrl[k].value=params.get(k)});
  function apply(){
    var q=ctrl.q.value.trim().toLowerCase(),shown=0;
    cards.forEach(function(c){
      var ok=(!ctrl.format.value||c.dataset.format===ctrl.format.value)&&(!ctrl.schedule.value||c.dataset.schedule===ctrl.schedule.value)
        &&(!ctrl.level.value||c.dataset.level===ctrl.level.value)&&(!ctrl.subject.value||c.dataset.subject===ctrl.subject.value)
        &&(!q||c.dataset.search.indexOf(q)>-1);
      c.hidden=!ok;if(ok)shown++;
    });
    var by=ctrl.sort.value,sorted=cards.slice().sort(function(a,b){
      if(by==='price')return a.dataset.price-b.dataset.price;
      if(by==='title')return a.dataset.title.localeCompare(b.dataset.title);
      return a.dataset.start.localeCompare(b.dataset.start);
    });
    sorted.forEach(function(c){list.appendChild(c)});
    $('#count').textContent=shown+' of '+cards.length+' courses';
    $('#none').hidden=shown>0;
  }
  Object.keys(ctrl).forEach(function(k){ctrl[k].addEventListener('input',apply)});
  $('#reset').addEventListener('click',function(){Object.keys(ctrl).forEach(function(k){if(k!=='sort')ctrl[k].value=''});apply()});
  apply();

  var picked=[],dlg=$('#cmp-dialog'),cmpBtn=$('#cmp-open');
  function upd(){cmpBtn.textContent='Compare ('+picked.length+')';cmpBtn.disabled=picked.length<2}
  $$('.cmp input',list).forEach(function(cb){cb.addEventListener('change',function(){
    var s=cb.value,i=picked.indexOf(s);
    if(cb.checked){if(picked.length>=3){cb.checked=false;alert('You can compare up to 3 courses.');return}picked.push(s)}else if(i>-1)picked.splice(i,1);
    upd();
  })});
  cmpBtn.addEventListener('click',function(){
    var items=picked.map(function(s){return COURSES.filter(function(c){return c.slug===s})[0]});
    var rows=[['Format','format'],['Schedule','schedule'],['Duration','duration'],['Time commitment','commitment'],['Level','level'],['Prerequisites','prereq'],['Price','priceText'],['Next start','nextText'],['Location','location']];
    var h='<table class="t"><thead><tr><th></th>'+items.map(function(c){return '<th scope="col"><a href="'+c.slug+'/">'+c.title+'</a></th>'}).join('')+'</tr></thead><tbody>';
    rows.forEach(function(r){h+='<tr><th scope="row">'+r[0]+'</th>'+items.map(function(c){return '<td>'+c[r[1]]+'</td>'}).join('')+'</tr>'});
    $('#cmp-body').innerHTML=h+'</tbody></table>';
    dlg.showModal();
  });
  $('#cmp-close').addEventListener('click',function(){dlg.close()});
  upd();
}

/* ---------- enquiry flow ---------- */
var f=$('#enq');
if(f){
  var steps=$$('.step',f),idx=0,prog=$('#progress'),course=$('#course'),intake=$('#intake');
  var allGroups=$$('optgroup',intake).map(function(g){return {course:g.dataset.course,html:g.innerHTML}});
  function groups(){var g=allGroups.filter(function(x){return x.course===course.value})[0];intake.innerHTML=g?g.html:''}
  if(params.get('course'))course.value=params.get('course');
  groups();if(params.get('intake'))intake.value=params.get('intake');
  course.addEventListener('change',groups);
  f.classList.add('js');
  function show(i){
    idx=i;steps.forEach(function(s,n){s.hidden=n!==i});
    $$('li',prog).forEach(function(li,n){li.classList.toggle('on',n===i)});
    $('#back').hidden=i===0;$('#next').hidden=i===steps.length-1;$('#send').hidden=i!==steps.length-1;
    if(i===steps.length-1){
      var c=COURSES.filter(function(x){return x.slug===course.value})[0];
      $('#review').textContent=$('#name').value+' <'+$('#email').value+'>  ·  '+(c?c.title:'')+'  ·  start '+(intake.selectedOptions[0]?intake.selectedOptions[0].textContent:'');
    }
    var h=$('legend',steps[i]);if(h){h.setAttribute('tabindex','-1');h.focus()}
  }
  function valid(i){var ok=true;$$('input,select,textarea',steps[i]).forEach(function(el){if(!el.disabled&&!el.checkValidity()){if(ok)el.reportValidity();ok=false}});return ok}
  $('#next').addEventListener('click',function(){if(valid(idx))show(idx+1)});
  $('#back').addEventListener('click',function(){show(idx-1)});
  prog.hidden=false;show(0);
}

/* ---------- thank-you ---------- */
var ty=$('#ty');
if(ty&&params.get('email')){
  var c=params.get('course'),t=document.createElement('p');
  t.textContent='Inquiry for "'+(c||'a course')+'" from '+(params.get('name')||'you')+' ('+params.get('email')+'), preferred start '+(params.get('intake')||'to be agreed')+'.';
  ty.appendChild(t);
}
})();`;

/* ---- layout ---- */
function layout({ p, title, description, body, schema = [], noindex = false, rootRel = false, crumbs = [], data = false }) {
  const L = (to) => (rootRel ? to : rel(p, to));
  const bc = crumbs.length ? [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map(([n, to], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: abs(to) })) }] : [];
  const cd = data ? `<script type="application/json" id="course-data">${JSON.stringify(courses.map((c) => ({ slug: c.slug, title: c.title, format: c.format, schedule: c.schedule, duration: c.duration, commitment: c.commitment, level: c.level, prereq: c.prerequisites.join(" "), priceText: gbp(c.price), nextText: nice(c.nextStart), location: c.location }))).replace(/</g, "\\u003c")}</script>` : "";
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex, follow">' : `<link rel="canonical" href="${abs(p)}">`}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<link rel="stylesheet" href="${L("/assets/style.css")}">
${[...schema, ...bc].map(ld).join("\n")}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site"><a class="brand" href="${L("/")}">${esc(NAME)}</a><nav aria-label="Main">${NAV.map(([n, to]) => `<a href="${L(to)}"${to === p ? ' aria-current="page"' : ""}>${n}</a>`).join("")}</nav></header>
<main id="main">
${crumbs.length ? `<nav class="crumbs" aria-label="Breadcrumb">${crumbs.map(([n, to], i) => (i < crumbs.length - 1 ? `<a href="${L(to)}">${esc(n)}</a> › ` : esc(n))).join("")}</nav>` : ""}
${body}
</main>
<footer class="site">${esc(NAME)} · ${esc(P.city)} · <a href="mailto:${P.email}">${esc(P.email)}</a> · ${esc(P.phone)}</footer>
${cd}
<script src="${L("/assets/site.js")}" defer></script>
</body>
</html>
`;
}

fs.rmSync(OUT, { recursive: true, force: true });
const write = (r, d) => { const f = path.join(OUT, r); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); };
write("assets/style.css", CSS); write("assets/site.js", JS);
const sitemap = [];
const page = (p, o) => { write(p.replace(/^\//, "") + "index.html", layout({ p, ...o })); if (!o.noindex) sitemap.push(p); };
const A = (p, to, t, cls) => `<a${cls ? ` class="${cls}"` : ""} href="${rel(p, to)}">${esc(t)}</a>`;
const facts = (c, rows) => `<dl class="facts">${rows.map(([l, f]) => `<dt>${l}</dt><dd>${esc(f(c))}</dd>`).join("")}</dl>`;
const uniq = (k) => [...new Set(courses.map((c) => c[k]))].sort();

/* ---- Home ---- */
page("/", {
  title: `${NAME} | Short courses in ${P.city}, online and in person`,
  description: cut(`Find a short course that fits your schedule: compare format, dates, prerequisites and price, then send an enquiry. ${courses.length} courses from ${NAME}.`, 158),
  schema: [{ "@context": "https://schema.org", "@type": "EducationalOrganization", name: NAME, url: abs("/"), email: P.email, telephone: P.phone, address: { "@type": "PostalAddress", addressLocality: P.city, addressCountry: "GB" } }],
  body: `<h1>Find a course that fits your schedule</h1>
<p class="lead">${esc(NAME)} runs short practical courses online, in person and at your own pace. Compare the details side by side, then send an enquiry for the one you want.</p>
<p>${A("/", "/courses/", "Browse all courses", "btn")}</p>
<h2>How it works</h2>
<ol class="steps"><li><b>Browse and filter.</b> Narrow by format, schedule, level or subject.</li><li><b>Compare.</b> Put up to 3 courses side by side.</li><li><b>Enquire.</b> Choose a start date and send a short enquiry. We reply within 2 working days.</li></ol>
<h2>Browse by subject</h2>
<p>${uniq("subject").map((s) => `<a href="${rel("/", "/courses/")}?subject=${encodeURIComponent(s)}">${esc(s)}</a>`).join(" · ")}</p>
<h2>Browse by format</h2>
<p>${uniq("format").map((s) => `<a href="${rel("/", "/courses/")}?format=${encodeURIComponent(s)}">${esc(s)}</a>`).join(" · ")}</p>`,
});

/* ---- Course listing ---- */
const opts = (k) => uniq(k).map((v) => `<option>${esc(v)}</option>`).join("");
page("/courses/", {
  title: `All courses | ${NAME}`, description: cut(`Browse ${courses.length} short courses by format, schedule, level and subject. Compare start dates, prerequisites and prices.`, 158),
  crumbs: [["Home", "/"], ["Courses", "/courses/"]], data: true,
  schema: [{ "@context": "https://schema.org", "@type": "ItemList", itemListElement: courses.map((c, i) => ({ "@type": "ListItem", position: i + 1, url: abs(`/courses/${c.slug}/`), name: c.title })) }],
  body: `<h1>Courses</h1>
<p class="lead">Every course shows the same details so you can compare them quickly.</p>
<div class="filters" role="search" aria-label="Filter courses">
  <div><label for="f-q">Search</label><input id="f-q" type="search" placeholder="e.g. Excel, first aid"></div>
  <div><label for="f-format">Format</label><select id="f-format"><option value="">All</option>${opts("format")}</select></div>
  <div><label for="f-schedule">Schedule</label><select id="f-schedule"><option value="">All</option>${opts("schedule")}</select></div>
  <div><label for="f-level">Level</label><select id="f-level"><option value="">All</option>${opts("level")}</select></div>
  <div><label for="f-subject">Subject</label><select id="f-subject"><option value="">All</option>${opts("subject")}</select></div>
  <div><label for="f-sort">Sort by</label><select id="f-sort"><option value="start">Next start date</option><option value="price">Price, low to high</option><option value="title">Title A to Z</option></select></div>
</div>
<div class="bar"><span id="count" aria-live="polite">${courses.length} courses</span><span><button class="btn ghost" id="reset" type="button">Reset</button> <button class="btn" id="cmp-open" type="button" disabled>Compare (0)</button></span></div>
<ul class="cards" id="list">${courses.map((c) => `<li class="card" data-format="${esc(c.format)}" data-schedule="${esc(c.schedule)}" data-level="${esc(c.level)}" data-subject="${esc(c.subject)}" data-price="${c.price}" data-start="${c.nextStart}" data-title="${esc(c.title)}" data-search="${esc((c.title + " " + c.summary + " " + c.subject).toLowerCase())}">
<span class="tag">${esc(c.subject)}</span><h2><a href="${c.slug}/">${esc(c.title)}</a></h2><p>${esc(c.summary)}</p>${facts(c, CARD_ROWS)}
<div class="row"><a class="btn" href="${rel("/courses/", "/enquire/")}?course=${c.slug}">Enquire</a><label class="cmp"><input type="checkbox" value="${c.slug}"> Compare</label></div></li>`).join("")}</ul>
<p id="none" hidden>No courses match these filters. Try resetting them.</p>
<dialog id="cmp-dialog" aria-label="Compare courses"><div id="cmp-body"></div><p><button class="btn ghost" id="cmp-close" type="button">Close</button></p></dialog>`,
});

/* ---- Course detail template ---- */
for (const c of courses) {
  const p = `/courses/${c.slug}/`;
  const mode = /online/i.test(c.format) && !/blended/i.test(c.format) ? "online" : /blended/i.test(c.format) ? "blended" : "onsite";
  page(p, {
    title: cut(`${c.title} | ${c.format} course | ${NAME}`, 62), description: cut(`${c.summary} ${c.duration}, ${c.format.toLowerCase()}, ${gbp(c.price)}. Next start ${nice(c.nextStart)}.`, 158),
    crumbs: [["Home", "/"], ["Courses", "/courses/"], [c.title, p]],
    schema: [{ "@context": "https://schema.org", "@type": "Course", name: c.title, description: c.summary, url: abs(p), provider: { "@type": "Organization", name: NAME, url: abs("/") },
      educationalLevel: c.level, offers: { "@type": "Offer", price: c.price, priceCurrency: "GBP", category: "Paid" },
      hasCourseInstance: c.intakes.map((d) => ({ "@type": "CourseInstance", courseMode: mode, startDate: d, courseWorkload: c.commitment })) }],
    body: `<span class="tag">${esc(c.subject)}</span><h1>${esc(c.title)}</h1>
<p class="lead">${esc(c.summary)}</p>
<p><a class="btn" href="${rel(p, "/enquire/")}?course=${c.slug}">Enquire about this course</a></p>
<h2>Course details</h2>
<table class="t"><tbody>${ROWS.map(([l, f]) => `<tr><th scope="row">${l}</th><td>${esc(f(c))}</td></tr>`).join("")}</tbody></table>
<h2>Who it is for</h2><p>${esc(c.audience)}</p>
<h2>What you will learn</h2><ul>${c.learn.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
<h2>Prerequisites</h2><ul>${c.prerequisites.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
<h2>Upcoming start dates</h2><ul>${c.intakes.map((d) => `<li><a href="${rel(p, "/enquire/")}?course=${c.slug}&amp;intake=${d}">${nice(d)}</a></li>`).join("")}</ul>
<h2>How enrolment works</h2><ol class="steps">${c.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
<p>${A(p, "/courses/", "← Back to all courses")}</p>`,
  });
}

/* ---- Enrolment enquiry flow ---- */
page("/enquire/", {
  title: `Course enquiry | ${NAME}`, description: cut(`Send an enquiry for a ${NAME} course in three short steps: your details, the course and start date, then review.`, 158),
  crumbs: [["Home", "/"], ["Enquire", "/enquire/"]], data: true,
  body: `<h1>Course enquiry</h1>
<p class="lead">Three short steps. We reply within 2 working days to confirm your place and next steps.</p>
<ol class="progress" id="progress" hidden><li>1. Your details</li><li>2. Course and start date</li><li>3. Review and send</li></ol>
<form class="enq" id="enq" action="${rel("/enquire/", "/thank-you/")}" method="get">
<fieldset class="step"><legend>Your details</legend>
  <div><label for="name">Full name</label><input id="name" name="name" required autocomplete="name" maxlength="80"></div>
  <div><label for="email">Email</label><input id="email" name="email" type="email" required autocomplete="email" maxlength="120"></div>
  <div><label for="phone">Phone (optional)</label><input id="phone" name="phone" type="tel" autocomplete="tel" maxlength="30"></div>
</fieldset>
<fieldset class="step"><legend>Course and start date</legend>
  <div><label for="course">Course</label><select id="course" name="course" required>${courses.map((c) => `<option value="${c.slug}">${esc(c.title)} (${esc(c.format)})</option>`).join("")}</select></div>
  <div><label for="intake">Preferred start date</label><select id="intake" name="intake" required>${courses.map((c) => `<optgroup label="${esc(c.title)}" data-course="${c.slug}">${c.intakes.map((d) => `<option value="${d}">${nice(d)}</option>`).join("")}</optgroup>`).join("")}</select></div>
</fieldset>
<fieldset class="step"><legend>Review and send</legend>
  <p class="summary" id="review">Check your details above, then send.</p>
  <div><label for="notes">Questions or access needs (optional)</label><textarea id="notes" name="notes" rows="3" maxlength="500"></textarea></div>
  <label style="display:flex;gap:8px;align-items:flex-start;color:var(--ink)"><input type="checkbox" name="consent" value="yes" required style="width:auto;margin-top:4px"> I agree that ${esc(NAME)} may contact me about this enquiry.</label>
</fieldset>
<div style="display:flex;gap:10px"><button class="btn ghost" id="back" type="button" hidden>Back</button><button class="btn" id="next" type="button" hidden>Next</button><button class="btn" id="send" type="submit">Send enquiry</button></div>
</form>
<p>Not sure which course? ${A("/enquire/", "/courses/", "Compare courses first")}.</p>`,
});

/* ---- Thank-you (noindex) ---- */
page("/thank-you/", {
  title: `Enquiry received | ${NAME}`, description: `Thank you for your enquiry to ${NAME}. We will reply within 2 working days.`, noindex: true,
  body: `<h1>Thank you</h1><div id="ty"><p class="lead">We will reply within 2 working days to confirm your start date.</p></div><p>${A("/thank-you/", "/courses/", "Browse more courses")} · ${A("/thank-you/", "/", "Home")}</p>`,
});
write("404.html", layout({ p: "/404.html", rootRel: true, noindex: true, title: `Page not found | ${NAME}`, description: `That page does not exist on the ${NAME} website. Browse our courses instead.`,
  body: `<h1>Page not found</h1><p class="lead">Try the <a href="/courses/">course list</a> or go <a href="/">home</a>.</p>` }));

write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.map((p) => `  <url><loc>${abs(p)}</loc><lastmod>${iso(TODAY)}</lastmod></url>`).join("\n")}\n</urlset>\n`);
write("robots.txt", `User-agent: *\nAllow: /\nDisallow: /thank-you/\n\nSitemap: ${abs("/sitemap.xml")}\n`);
console.log(`Built ${courses.length} course pages + home, listing, enquiry (${sitemap.length} indexable), thank-you, 404 -> dist/`);

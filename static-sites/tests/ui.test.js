// Browser-side behaviour of the built sites in jsdom.  node tests/ui.test.js   (needs: npm i jsdom, or NODE_PATH pointing at it)
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const DIST = path.join(__dirname, "..", "dist");
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

function load(site, page, query = "") {
  const dir = path.join(DIST, site);
  const html = fs.readFileSync(path.join(dir, page, "index.html"), "utf8").replace(/<script src="[^"]*site\.js"[^>]*><\/script>/, "");
  const dom = new JSDOM(html, { url: `https://t.test/${page}${query}`, runScripts: "outside-only", pretendToBeVisual: true });
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  dom.window.HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  dom.window.eval(fs.readFileSync(path.join(dir, "assets/site.js"), "utf8"));
  return dom.window;
}
const click = (w, el) => el.dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true }));
const key = (w, k, opts = {}) => w.document.dispatchEvent(new w.KeyboardEvent("keydown", { key: k, bubbles: true, ...opts }));
const submit = (w, form) => { const e = new w.Event("submit", { bubbles: true, cancelable: true }); form.dispatchEvent(e); return e.defaultPrevented; };

// ---------- every site: mobile menu
for (const site of ["renovation", "cafe", "accountant", "atelier", "fitness"]) {
  const w = load(site, "");
  const b = w.document.getElementById("menuBtn"), n = w.document.getElementById("nav");
  ok(b.getAttribute("aria-expanded") === "false", `${site}: menu starts closed`);
  click(w, b); ok(b.getAttribute("aria-expanded") === "true" && n.classList.contains("open"), `${site}: menu button opens the menu`);
  key(w, "Escape"); ok(b.getAttribute("aria-expanded") === "false" && !n.classList.contains("open") && w.document.activeElement === b, `${site}: Esc closes the menu and returns focus`);
}

// ---------- demo forms: validate, then go to the confirmation page
for (const [site, page, ids] of [["renovation", "", ["n", "p", "t"]], ["accountant", "", ["n", "e", "s"]], ["fitness", "join/", ["n", "p"]], ["atelier", "inquire/", ["n", "e"]], ["lookbook", "inquiries/", ["n", "e"]]]) {
  const w = load(site, page), f = w.document.querySelector("form.demo"), $ = (id) => w.document.getElementById(id);
  ok(submit(w, f) === true, `${site}: empty required fields block the submit`);
  ok(!!f.querySelector(".err") && f.querySelector(".err").textContent.length > 0, `${site}: an inline error message is shown`);
  ok(w.document.activeElement === $(ids[0]), `${site}: focus moves to the first invalid field`);
  const fill = { n: "Asha Rao", p: "+91 98765 43210", e: "asha@example.com", t: "Kitchen", s: "GST compliance" };
  ids.forEach((id) => { $(id).value = fill[id]; });
  if ($("e") && !ids.includes("e")) $("e").value = "";
  ok(submit(w, f) === false, `${site}: a valid form is allowed to continue to the confirmation page`);
}
{
  const w = load("accountant", ""), f = w.document.querySelector("form.demo"), $ = (id) => w.document.getElementById(id);
  $("n").value = "Asha"; $("e").value = "not-an-email"; $("s").value = "Statutory audits";
  ok(submit(w, f) === true && /valid email/.test(f.textContent), "accountant: an invalid email is rejected with a message");
  $("e").value = "asha@example.com"; $("p").value = "abc";
  ok(submit(w, f) === true && /valid phone/.test(f.textContent), "accountant: an invalid phone number is rejected with a message");
}

// ---------- cafe menu filters
{
  const w = load("cafe", "menu/"), d = w.document, items = () => [...d.querySelectorAll(".menu-list li")].filter((l) => !l.hidden);
  const all = items().length;
  ok(all === 14 && d.getElementById("menuCount").textContent === "14 items", "cafe: the menu lists all 14 items");
  click(w, d.querySelector('button[data-cat="Bakery"]'));
  ok(items().length === 4 && items().every((l) => l.dataset.cat === "Bakery"), "cafe: the Bakery filter shows only bakery items");
  ok(d.querySelector('section[data-cat="Coffee"]').hidden === true && d.querySelector('button[data-cat="Bakery"]').getAttribute("aria-pressed") === "true", "cafe: empty sections are hidden and the pressed state is set");
  const veg = d.getElementById("vegOnly"); veg.checked = true; veg.dispatchEvent(new w.Event("change", { bubbles: true }));
  ok(items().length === 4 && items().every((l) => l.dataset.tags.includes("Vegetarian")), "cafe: 'Vegetarian only' keeps vegetarian bakery items");
  click(w, d.querySelector('button[data-cat="Breakfast"]'));
  ok(items().length === 2 && !items().some((l) => l.textContent.includes("Egg and cheese")), "cafe: vegetarian filter removes the non-vegetarian breakfast item");
}

// ---------- fitness schedule filter and plan preselection
{
  const w = load("fitness", "classes/"), d = w.document, rows = () => [...d.querySelectorAll("#scheduleBody tr")].filter((r) => !r.hidden);
  ok(rows().length === 12 && d.getElementById("classCount").textContent === "12 classes", "fitness: the timetable shows all 12 classes");
  click(w, d.querySelector('button[data-program="Elite Recovery"]'));
  ok(rows().length === 4 && rows().every((r) => r.dataset.program === "Elite Recovery"), "fitness: filtering by program shows only that program");
  const j = load("fitness", "join/", "?plan=elite");
  ok(j.document.getElementById("plan").value === "elite", "fitness: ?plan=elite preselects the membership on the join form");
}

// ---------- lookbook: full-screen menu with focus trap, slider, archive filter, pop-up
{
  const w = load("lookbook", ""), d = w.document, b = d.getElementById("menuBtn"), n = d.getElementById("nav");
  click(w, b);
  ok(n.classList.contains("open") && b.textContent === "Close" && d.body.style.overflow === "hidden", "lookbook: the menu opens full screen and locks page scroll");
  ok(d.activeElement === n.querySelector("a"), "lookbook: focus moves into the menu");
  const links = [...n.querySelectorAll("a")]; links[links.length - 1].focus(); key(w, "Tab");
  ok(d.activeElement === b, "lookbook: Tab from the last link wraps to the close button (focus trap)");
  key(w, "Escape"); ok(!n.classList.contains("open") && d.body.style.overflow === "" && d.activeElement === b, "lookbook: Esc closes the menu, restores scroll and focus");

  const s = d.querySelector("[data-slider]"), slides = [...s.querySelectorAll(".slide")], on = () => slides.findIndex((x) => x.classList.contains("on"));
  ok(slides.length === 4 && on() === 0 && s.querySelector(".live").textContent === "Slide 1 of 4", "lookbook: the slider starts on slide 1 of 4");
  click(w, s.querySelector("[data-next]")); ok(on() === 1 && s.querySelector(".live").textContent === "Slide 2 of 4", "lookbook: Next moves to slide 2 and announces it");
  click(w, s.querySelector("[data-prev]")); click(w, s.querySelector("[data-prev]")); ok(on() === 3, "lookbook: Previous wraps from the first slide to the last");
  s.dispatchEvent(new w.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); ok(on() === 0, "lookbook: the right arrow key advances (and wraps)");
  ok(s.querySelectorAll(".dots button").length === 4 && s.querySelector('.dots button[aria-current="true"]'), "lookbook: one dot per slide with the current one marked");
  ok(slides.filter((x) => x.getAttribute("aria-hidden") === "false").length === 1, "lookbook: only the visible slide is exposed to screen readers");

  const dlg = d.getElementById("privateDlg");
  ok(!dlg.hasAttribute("open"), "lookbook: the private-exhibition pop-up does NOT open by itself");
  click(w, d.querySelector("[data-open-private]")); ok(dlg.hasAttribute("open"), "lookbook: it opens only when 'Request Private Access' is clicked");
  click(w, dlg.querySelector("[data-close]")); ok(!dlg.hasAttribute("open"), "lookbook: and it can be closed");

  const a = load("lookbook", "archive/"), ad = a.document, shown = () => [...ad.querySelectorAll(".drops li")].filter((l) => !l.hidden);
  ok(shown().length === 5 && ad.getElementById("dropCount").textContent === "5 drops", "lookbook archive: shows all 5 drops");
  click(a, ad.querySelector('#yearFilters button[data-year="2024"]'));
  ok(shown().length === 2 && shown().every((l) => l.dataset.year === "2024") && ad.getElementById("dropCount").textContent === "2 drops", "lookbook archive: the 2024 filter shows 2 drops and updates the count");
}
console.log(fails ? `\n${fails} FAILED` : "\nAll UI tests passed");
process.exit(fails ? 1 : 0);

// jsdom checks for static/store.js. Run: NODE_PATH=<folder with jsdom>/node_modules node tests/ui.test.js
const { JSDOM } = require("jsdom"); const fs = require("fs"); const path = require("path");
const src = fs.readFileSync(path.join(__dirname, "..", "static", "store.js"), "utf8");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const PAGE = `<body data-csrf="tok" data-free="999"><span id="bag-count"></span><span id="wish-count"></span>
<div class="pdp" data-id="5"><input type="radio" name="size" value="M"><button id="add-bag"></button><p id="pdp-msg"></p><button data-wish="5" aria-pressed="false"></button></div>
<div id="bag-lines"></div><p id="bag-empty" hidden></p><div id="bag-totals" hidden><span id="ship-bar"></span><p id="ship-note"></p><b id="t-sub"></b><b id="t-ship"></b><b id="t-total"></b></div><ul id="bag-problems"></ul>
<form id="co-form"><input name="name"><input name="email"><input name="phone"><input name="address"><input name="city"><input name="state"><input name="pincode"><input type="radio" name="method" value="cod" checked><span class="fe" data-for="phone"></span><p id="co-msg"></p><button id="place"></button></form></body>`;
function boot(fetchImpl) {
  const dom = new JSDOM(PAGE, { runScripts: "outside-only", url: "http://localhost/" });
  dom.window.fetch = fetchImpl; dom.window.eval(src); return dom;
}
const tick = () => new Promise(r => setTimeout(r, 20));
(async () => {
  const calls = [];
  const priced = { lines: [{ id: 5, name: "<img src=x onerror=alert(1)>", slug: "s", size: "M", qty: 2, unit: 400, line: 800, image: "/i.svg" }], subtotal: 800, shipping: 79, total: 879, free_ship_left: 199, problems: ["<b>only 1 left</b>"] };
  const d = boot((url, o) => { calls.push([url, o]); return Promise.resolve({ status: url.includes("checkout") ? 400 : 200, json: () => Promise.resolve(url.includes("checkout") ? { error: "<i>bad</i>", fields: { phone: "Enter a valid number." } } : priced) }); });
  const w = d.window, doc = w.document;
  doc.getElementById("add-bag").click(); ok(doc.getElementById("pdp-msg").textContent === "Please choose a size.", "add without size asks for a size");
  doc.querySelector("input[name=size]").checked = true; doc.getElementById("add-bag").click(); doc.getElementById("add-bag").click();
  ok(doc.getElementById("bag-count").textContent === "2", "bag count shows 2 after two adds");
  doc.querySelector("[data-wish]").click(); ok(doc.getElementById("wish-count").textContent === "1" && doc.querySelector("[data-wish]").getAttribute("aria-pressed") === "true", "wishlist toggles on");
  doc.querySelector("[data-wish]").click(); ok(doc.getElementById("wish-count").textContent === "0", "wishlist toggles off");
  for (let i = 0; i < 15; i++) doc.getElementById("add-bag").click(); ok(JSON.parse(w.localStorage.getItem("ll_cart"))[0].qty === 10, "quantity capped at 10");
  w.localStorage.setItem("ll_cart", "not json"); ok(true, "corrupt storage does not throw");
  w.localStorage.setItem("ll_cart", JSON.stringify([{ id: 5, size: "M", qty: 2 }])); d.window.eval(src); await tick();
  ok(doc.getElementById("bag-lines").querySelector("img[alt='']") !== null && !doc.querySelector("img[onerror]"), "hostile product name is not turned into HTML");
  ok(doc.getElementById("bag-lines").textContent.includes("<img src=x onerror=alert(1)>"), "hostile name shown as plain text");
  ok(doc.getElementById("bag-problems").querySelector("b") === null, "server messages rendered as text");
  ok(doc.getElementById("t-total").textContent === "₹879" && doc.getElementById("ship-note").textContent.includes("₹199"), "totals and free-shipping note come from the server");
  ok(doc.getElementById("ship-bar").style.width === "80%", "progress bar width");
  const post = calls.find(c => c[0] === "/api/cart/price")[1]; ok(post.headers["X-CSRF-Token"] === "tok" && !("price" in JSON.parse(post.body).items[0]), "csrf header sent, no prices sent");
  doc.getElementById("co-form").dispatchEvent(new w.Event("submit", { cancelable: true })); await tick();
  ok(doc.getElementById("co-msg").textContent === "<i>bad</i>" && doc.querySelector(".fe").textContent === "Enter a valid number.", "checkout errors shown as text per field");
  ok(doc.getElementById("place").disabled === false, "place-order button re-enabled after an error");
  process.exit(fails ? 1 : 0);
})();

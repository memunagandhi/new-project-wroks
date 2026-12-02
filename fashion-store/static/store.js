/* Cart and wishlist live in this browser (localStorage). Prices shown here come from the server (/api/cart/price); the server recalculates everything again at checkout. All text is written with textContent, never innerHTML. */
(function () {
  "use strict";
  var CART = "ll_cart", WISH = "ll_wish", MAXQ = 10;
  var csrf = (document.body && document.body.dataset.csrf) || "";
  function load(k) { try { var v = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked: the page still works for this visit */ } }
  function el(tag, text, cls) { var n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; }
  function $(id) { return document.getElementById(id); }
  function rupees(n) { return "₹" + n; }
  function post(url, body) { return fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(body) }).then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); }); }

  function cart() { return load(CART).filter(function (i) { return i && Number.isInteger(i.id) && typeof i.size === "string" && Number.isInteger(i.qty) && i.qty >= 1; }); }
  function counts() {
    var n = cart().reduce(function (a, i) { return a + i.qty; }, 0);
    if ($("bag-count")) $("bag-count").textContent = String(n);
    if ($("wish-count")) $("wish-count").textContent = String(load(WISH).length);
  }
  function addToCart(id, size, qty) {
    var c = cart(), hit = c.filter(function (i) { return i.id === id && i.size === size; })[0];
    if (hit) hit.qty = Math.min(MAXQ, hit.qty + qty); else c.push({ id: id, size: size, qty: Math.min(MAXQ, qty) });
    save(CART, c); counts();
  }
  function setQty(id, size, qty) {
    var c = cart().map(function (i) { if (i.id === id && i.size === size) i.qty = qty; return i; }).filter(function (i) { return i.qty >= 1; });
    save(CART, c); counts(); renderBag();
  }

  function toggleWish(id) {
    var w = load(WISH), at = w.indexOf(id);
    if (at >= 0) w.splice(at, 1); else w.push(id);
    save(WISH, w); counts(); paintHearts();
  }
  function paintHearts() {
    var w = load(WISH);
    Array.prototype.forEach.call(document.querySelectorAll("[data-wish]"), function (b) {
      var on = w.indexOf(Number(b.dataset.wish)) >= 0; b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function renderBag() {
    var box = $("bag-lines"); if (!box) return;
    var c = cart();
    $("bag-empty").hidden = c.length > 0; $("bag-totals").hidden = c.length === 0; $("place").disabled = c.length === 0;
    box.textContent = "";
    if (!c.length) return;
    post("/api/cart/price", { items: c }).then(function (res) {
      var d = res.body; box.textContent = "";
      d.lines.forEach(function (l) {
        var row = el("div", undefined, "line"), img = el("img"); img.src = l.image; img.alt = ""; img.width = 60; img.height = 75;
        var mid = el("div"); mid.appendChild(el("strong", l.name)); mid.appendChild(el("div", "Size " + l.size + " · " + rupees(l.unit) + " each", "meta"));
        var q = el("div"), minus = el("button", "−"), plus = el("button", "+"), n = el("span", " " + l.qty + " ");
        minus.type = plus.type = "button"; minus.setAttribute("aria-label", "One less " + l.name); plus.setAttribute("aria-label", "One more " + l.name);
        minus.addEventListener("click", function () { setQty(l.id, l.size, l.qty - 1); });
        plus.addEventListener("click", function () { setQty(l.id, l.size, Math.min(MAXQ, l.qty + 1)); });
        q.appendChild(minus); q.appendChild(n); q.appendChild(plus); q.appendChild(el("div", rupees(l.line)));
        row.appendChild(img); row.appendChild(mid); row.appendChild(q); box.appendChild(row);
      });
      $("t-sub").textContent = rupees(d.subtotal); $("t-ship").textContent = d.shipping === 0 ? "Free" : rupees(d.shipping); $("t-total").textContent = rupees(d.total);
      var free = Number(document.body.dataset.free || 999), pct = Math.min(100, Math.round(d.subtotal * 100 / free));
      $("ship-bar").style.width = pct + "%";
      $("ship-note").textContent = d.free_ship_left > 0 ? "Add " + rupees(d.free_ship_left) + " more for free shipping." : "You get free shipping.";
      var pl = $("bag-problems"); pl.textContent = (d.problems || []).length ? "" : ""; (d.problems || []).forEach(function (p) { pl.appendChild(el("li", p)); });
    });
  }

  function initProduct() {
    var btn = $("add-bag"); if (!btn) return;
    btn.addEventListener("click", function () {
      var pdp = document.querySelector(".pdp"), picked = document.querySelector("input[name=size]:checked"), msg = $("pdp-msg");
      if (!picked) { msg.textContent = "Please choose a size."; return; }
      addToCart(Number(pdp.dataset.id), picked.value, 1); msg.textContent = ""; msg.className = "msg ok"; msg.textContent = "Added to your bag.";
    });
  }

  function initWishPage() {
    var grid = $("wish-grid"); if (!grid) return;
    var ids = load(WISH); $("wish-empty").hidden = ids.length > 0; if (!ids.length) return;
    fetch("/api/products?ids=" + ids.join(",")).then(function (r) { return r.json(); }).then(function (list) {
      $("wish-empty").hidden = list.length > 0;
      list.forEach(function (p) {
        var a = el("article", undefined, "card"), link = el("a"), img = el("img"), h = el("h3");
        link.href = "/product/" + encodeURIComponent(p.slug) + "/"; img.src = p.image; img.alt = p.name; img.width = 300; img.height = 375; link.appendChild(img);
        var l2 = el("a", p.name); l2.href = link.href; h.appendChild(l2);
        var b = el("button", "♡", "heart"); b.type = "button"; b.dataset.wish = String(p.id); b.setAttribute("aria-label", "Remove " + p.name + " from wishlist");
        a.appendChild(link); a.appendChild(b); a.appendChild(h); a.appendChild(el("p", rupees(p.price), "price")); grid.appendChild(a);
      });
      paintHearts();
    });
  }

  function initCheckout() {
    var form = $("co-form"); if (!form) return;
    renderBag();
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var f = form.elements, cust = {}; ["name", "email", "phone", "address", "city", "state", "pincode"].forEach(function (k) { cust[k] = f[k].value; });
      Array.prototype.forEach.call(document.querySelectorAll(".fe"), function (s) { s.textContent = ""; });
      $("co-msg").textContent = ""; $("place").disabled = true;
      post("/api/checkout", { items: cart(), customer: cust, method: form.querySelector("input[name=method]:checked").value }).then(function (res) {
        $("place").disabled = false;
        if (res.status === 201) { save(CART, []); counts(); window.location.href = res.body.next; return; }
        $("co-msg").textContent = res.body.error || "Something went wrong.";
        Object.keys(res.body.fields || {}).forEach(function (k) { var s = document.querySelector('.fe[data-for="' + k + '"]'); if (s) s.textContent = res.body.fields[k]; });
        if (res.status === 409) renderBag();
      }).catch(function () { $("place").disabled = false; $("co-msg").textContent = "Could not reach the store. Check your connection and try again."; });
    });
  }

  document.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-wish]"); if (b) toggleWish(Number(b.dataset.wish)); });
  counts(); paintHearts(); initProduct(); initWishPage(); initCheckout();
})();

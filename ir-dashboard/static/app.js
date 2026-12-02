// Vanilla JS. User text is only ever written with textContent / value, never innerHTML.
(function () {
  var form = document.getElementById("form"); if (!form) return;
  var min = +form.dataset.min, max = +form.dataset.max, csrf = form.dataset.csrf;
  var boxes = document.getElementById("boxes"), err = document.getElementById("err");
  var SAMPLE = {
    q: "How do I choose a solar panel installer?",
    p: [
      "To choose a solar panel installer, check that they are licensed, compare at least three written quotes and ask to speak to past customers.",
      "Solar panels turn sunlight into electricity. Panels are made of silicon cells that are wired together under glass.",
      "Our company was founded in 2010 and we love working with our customers every day. Contact us to learn more about what we do."
    ]
  };
  function addBox(text) {
    if (boxes.children.length >= max) return;
    var wrap = document.createElement("div"); wrap.className = "pbox";
    var label = document.createElement("label"); var n = boxes.children.length + 1; label.textContent = "Passage " + n;
    var ta = document.createElement("textarea"); ta.rows = 3; ta.maxLength = 2000; ta.value = text || "";
    var rm = document.createElement("button"); rm.type = "button"; rm.className = "link"; rm.textContent = "Remove";
    rm.onclick = function () { if (boxes.children.length > min) { wrap.remove(); renumber(); } };
    wrap.appendChild(label); wrap.appendChild(ta); wrap.appendChild(rm); boxes.appendChild(wrap);
  }
  function renumber() { [].forEach.call(boxes.children, function (w, i) { w.querySelector("label").textContent = "Passage " + (i + 1); }); }
  function fill(list) { boxes.innerHTML = ""; list.forEach(addBox); while (boxes.children.length < min) addBox(""); }
  fill(["", "", ""]);
  document.getElementById("add").onclick = function () { addBox(""); };
  document.getElementById("sample").onclick = function () { document.getElementById("q").value = SAMPLE.q; fill(SAMPLE.p); };

  form.onsubmit = function (e) {
    e.preventDefault(); err.textContent = "";
    var passages = [].map.call(boxes.querySelectorAll("textarea"), function (t) { return t.value; });
    var go = document.getElementById("go"); go.disabled = true;
    fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify({ question: document.getElementById("q").value, passages: passages }) })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (x) { go.disabled = false; if (!x.ok) { err.textContent = x.d.error || "Something went wrong."; return; } show(x.d); })
      .catch(function () { go.disabled = false; err.textContent = "Could not reach the server."; });
  };
  function show(d) {
    document.getElementById("out").hidden = false;
    document.getElementById("score").textContent = d.top_score;
    var v = document.getElementById("verdict"); v.textContent = d.verdict; v.className = "pill " + d.verdict;
    document.getElementById("top").textContent = "Passage " + d.top_index;
    document.getElementById("suggestion").textContent = d.suggestion;
    document.getElementById("missing").textContent = d.missing_words.length ? d.missing_words.join(", ") : "none";
    var a = document.getElementById("runlink"); a.textContent = "run #" + d.run_id;
    var tb = document.querySelector("#table tbody"); tb.innerHTML = "";
    d.rows.forEach(function (r) {
      var tr = document.createElement("tr");
      var arrow = r.arrow === "up" ? "▲ " + r.shift : r.arrow === "down" ? "▼ " + (-r.shift) : "–";
      [r.new_position === 1 ? r.index + " (top)" : r.index, r.passage, r.similarity, r.dense_rank, r.rerank_score, r.new_position, arrow].forEach(function (c) {
        var td = document.createElement("td"); td.textContent = c; tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
  }
})();

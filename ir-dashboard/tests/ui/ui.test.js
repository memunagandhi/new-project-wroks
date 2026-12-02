// Tests ir-dashboard/static/app.js in jsdom against the real rendered page. Usage: node ir-ui.test.js <page.html> <app.js>
const { JSDOM } = require("jsdom");
const fs = require("fs");
const [page, js] = process.argv.slice(2);
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

const html = fs.readFileSync(page, "utf8").replace(/<script src="[^"]*app\.js"[^>]*><\/script>/, "");
const dom = new JSDOM(html, { url: "http://t.test/", runScripts: "outside-only" });
const w = dom.window, d = w.document;
let sent = null;
w.fetch = (url, opts) => { sent = { url, opts }; return Promise.resolve({ ok: true, json: () => Promise.resolve({
  engine: "local-lexical", top_index: 2, top_score: 91.5, verdict: "high", suggestion: "<img src=x onerror=alert(1)> suggestion", missing_words: ["<b>cost</b>"], run_id: 7,
  rows: [ { index: 2, passage: "<script>alert(1)</script> best", similarity: 40, dense_rank: 2, rerank_score: 91.5, new_position: 1, shift: 1, arrow: "up" },
          { index: 1, passage: "plain", similarity: 50, dense_rank: 1, rerank_score: 60, new_position: 2, shift: -1, arrow: "down" },
          { index: 3, passage: "same", similarity: 10, dense_rank: 3, rerank_score: 10, new_position: 3, shift: 0, arrow: "same" } ] }) }); };
w.eval(fs.readFileSync(js, "utf8"));

const boxes = () => d.querySelectorAll("#boxes .pbox");
ok(boxes().length === 3, "starts with the minimum of 3 passage boxes");
boxes()[0].querySelector("button").click();
ok(boxes().length === 3, "cannot remove below 3 boxes");
d.getElementById("add").click(); d.getElementById("add").click();
ok(boxes().length === 5, "can add boxes (5)");
for (let i = 0; i < 10; i++) d.getElementById("add").click();
ok(boxes().length === 10, "capped at 10 boxes");
boxes()[9].querySelector("button").click(); boxes()[8].querySelector("button").click();
ok(boxes().length === 8 && boxes()[7].querySelector("label").textContent === "Passage 8", "remove renumbers the labels");
d.getElementById("sample").click();
ok(d.getElementById("q").value.includes("solar panel installer") && boxes().length === 3 && boxes()[0].querySelector("textarea").value.includes("licensed"), "sample data fills the question and 3 passages");

d.getElementById("form").dispatchEvent(new w.Event("submit", { cancelable: true }));
setTimeout(() => {
  const body = JSON.parse(sent.opts.body);
  ok(sent.url === "/api/analyze" && sent.opts.headers["X-CSRF-Token"] === d.getElementById("form").dataset.csrf, "POSTs to /api/analyze with the CSRF header");
  ok(body.passages.length === 3 && body.question.includes("solar"), "sends the question and 3 passages");
  ok(d.getElementById("out").hidden === false && d.getElementById("score").textContent === "91.5", "shows the top score");
  ok(d.getElementById("verdict").className === "pill high", "shows the verdict pill");
  const rows = [...d.querySelectorAll("#table tbody tr")];
  ok(rows.length === 3 && rows[0].children[0].textContent === "2 (top)", "table lists the top passage first");
  ok(rows[0].children[6].textContent === "▲ 1" && rows[1].children[6].textContent === "▼ 1" && rows[2].children[6].textContent === "–", "rank-shift arrows: up, down, same");
  ok(d.querySelectorAll("#out script, #out img").length === 0 && d.getElementById("missing").children.length === 0 && d.getElementById("suggestion").children.length === 0 && d.getElementById("missing").textContent === "<b>cost</b>", "HTML from passages, suggestion and missing words is NOT injected (textContent only)");
  ok(rows[0].children[1].textContent.includes("<script>alert(1)</script>"), "passage text is displayed literally");
  console.log(fails ? `\n${fails} FAILED` : "\nAll UI tests passed");
  process.exit(fails ? 1 : 0);
}, 50);

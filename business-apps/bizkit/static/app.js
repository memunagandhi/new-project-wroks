/* Tiny helpers that replace inline handlers (the content security policy blocks inline scripts). */
document.addEventListener("submit", function (e) {
  var m = e.target.getAttribute && e.target.getAttribute("data-confirm");
  if (m && !window.confirm(m)) e.preventDefault();
});
document.addEventListener("click", function (e) {
  var t = e.target.closest ? e.target : e.target.parentElement;
  if (t.closest("[data-print]")) window.print();
  if (t.closest("[data-back]")) { e.preventDefault(); window.history.back(); }
});

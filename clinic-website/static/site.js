// Enquiry form: show only the services the chosen branch offers. The server checks this again.
(function () {
  var f = document.getElementById('enquiry'); if (!f) return;
  var links = JSON.parse(f.getAttribute('data-links') || '{}'), b = document.getElementById('branch_id'), s = document.getElementById('service_id');
  var all = [].slice.call(s.options).map(function (o) { return { value: o.value, text: o.text, selected: o.selected }; }).filter(function (o) { return o.value; });
  function apply() {
    var allowed = b.value ? (links[b.value] || []).map(String) : null, keep = s.value;
    s.innerHTML = ''; var first = document.createElement('option'); first.value = ''; first.textContent = 'Choose a service'; s.appendChild(first);
    all.forEach(function (o) { if (!allowed || allowed.indexOf(o.value) > -1) { var op = document.createElement('option'); op.value = o.value; op.textContent = o.text; if (o.value === keep) op.selected = true; s.appendChild(op); } });
  }
  b.addEventListener('change', apply); apply();
})();

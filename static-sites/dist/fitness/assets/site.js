(function(){var b=document.getElementById('menuBtn'),n=document.getElementById('nav');if(!b||!n)return;
function set(o){n.classList.toggle('open',o);b.setAttribute('aria-expanded',o?'true':'false');}
b.addEventListener('click',function(){set(b.getAttribute('aria-expanded')!=='true');});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&b.getAttribute('aria-expanded')==='true'){set(false);b.focus();}});})();
(function(){
  function msg(el,t){var s=el.parentNode.querySelector('.err');if(!s){s=document.createElement('span');s.className='err';s.setAttribute('role','alert');el.parentNode.appendChild(s);}s.textContent=t;el.setAttribute('aria-invalid',t?'true':'false');}
  function check(el){
    var v=(el.value||'').trim(),t='';
    if(el.hasAttribute('required')&&(el.type==='checkbox'?!el.checked:!v))t=el.type==='checkbox'?'Please tick this box to continue.':'This field is required.';
    else if(v&&el.type==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))t='Enter a valid email address.';
    else if(v&&el.dataset.kind==='phone'&&!/^\+?[0-9][0-9 \-]{6,16}$/.test(v))t='Enter a valid phone number.';
    msg(el,t);return !t;
  }
  [].forEach.call(document.querySelectorAll('form.demo'),function(f){
    f.setAttribute('novalidate','');
    f.addEventListener('submit',function(e){var ok=true,first=null;
      [].forEach.call(f.querySelectorAll('input,select,textarea'),function(el){if(el.type==='hidden'||el.type==='submit')return;if(!check(el)){ok=false;if(!first)first=el;}});
      if(!ok){e.preventDefault();first.focus();}
    });
    f.addEventListener('input',function(e){if(e.target.getAttribute('aria-invalid')==='true')check(e.target);});
  });
})();
(function(){
var sel=document.getElementById('plan');if(sel){var m=location.search.match(/[?&]plan=([a-z]+)/);if(m){[].forEach.call(sel.options,function(o){if(o.value===m[1])sel.value=m[1];});}}
var f=document.getElementById('classFilters');if(!f)return;var rows=[].slice.call(document.querySelectorAll('#scheduleBody tr')),cur='all',out=document.getElementById('classCount'),bt=[].slice.call(f.querySelectorAll('button'));
function apply(){var n=0;rows.forEach(function(r){var ok=cur==='all'||r.dataset.program===cur;r.hidden=!ok;if(ok)n++;});out.textContent=n+' classes';}
bt.forEach(function(b){b.addEventListener('click',function(){cur=b.dataset.program;bt.forEach(function(x){x.setAttribute('aria-pressed',x===b?'true':'false');});apply();});});
apply();})();
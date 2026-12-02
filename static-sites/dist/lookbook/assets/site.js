(function(){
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
})();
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
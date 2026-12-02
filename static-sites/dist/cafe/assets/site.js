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
(function(){var f=document.getElementById('menuFilters');if(!f)return;var btns=[].slice.call(f.querySelectorAll('button[data-cat]')),veg=document.getElementById('vegOnly'),items=[].slice.call(document.querySelectorAll('.menu-list li')),secs=[].slice.call(document.querySelectorAll('section[data-cat]')),cur='all';
function apply(){items.forEach(function(li){var ok=(cur==='all'||li.dataset.cat===cur)&&(!veg.checked||li.dataset.tags.indexOf('Vegetarian')>-1);li.hidden=!ok;});
secs.forEach(function(s){var any=[].some.call(s.querySelectorAll('li'),function(li){return !li.hidden;});s.hidden=!any;});
document.getElementById('menuCount').textContent=items.filter(function(li){return !li.hidden;}).length+' items';}
btns.forEach(function(b){b.addEventListener('click',function(){cur=b.dataset.cat;btns.forEach(function(x){x.setAttribute('aria-pressed',x===b?'true':'false');});apply();});});
veg.addEventListener('change',apply);apply();})();
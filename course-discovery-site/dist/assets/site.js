(function(){
var $=function(s,r){return (r||document).querySelector(s)},$$=function(s,r){return [].slice.call((r||document).querySelectorAll(s))};
var dataEl=$('#course-data'),COURSES=dataEl?JSON.parse(dataEl.textContent):[];
var params=new URLSearchParams(location.search);

/* ---------- listing: filter, sort, compare ---------- */
var list=$('#list');
if(list){
  var cards=$$('.card',list),ctrl={q:$('#f-q'),format:$('#f-format'),schedule:$('#f-schedule'),level:$('#f-level'),subject:$('#f-subject'),sort:$('#f-sort')};
  ['q','format','schedule','level','subject'].forEach(function(k){if(params.get(k)&&ctrl[k])ctrl[k].value=params.get(k)});
  function apply(){
    var q=ctrl.q.value.trim().toLowerCase(),shown=0;
    cards.forEach(function(c){
      var ok=(!ctrl.format.value||c.dataset.format===ctrl.format.value)&&(!ctrl.schedule.value||c.dataset.schedule===ctrl.schedule.value)
        &&(!ctrl.level.value||c.dataset.level===ctrl.level.value)&&(!ctrl.subject.value||c.dataset.subject===ctrl.subject.value)
        &&(!q||c.dataset.search.indexOf(q)>-1);
      c.hidden=!ok;if(ok)shown++;
    });
    var by=ctrl.sort.value,sorted=cards.slice().sort(function(a,b){
      if(by==='price')return a.dataset.price-b.dataset.price;
      if(by==='title')return a.dataset.title.localeCompare(b.dataset.title);
      return a.dataset.start.localeCompare(b.dataset.start);
    });
    sorted.forEach(function(c){list.appendChild(c)});
    $('#count').textContent=shown+' of '+cards.length+' courses';
    $('#none').hidden=shown>0;
  }
  Object.keys(ctrl).forEach(function(k){ctrl[k].addEventListener('input',apply)});
  $('#reset').addEventListener('click',function(){Object.keys(ctrl).forEach(function(k){if(k!=='sort')ctrl[k].value=''});apply()});
  apply();

  var picked=[],dlg=$('#cmp-dialog'),cmpBtn=$('#cmp-open');
  function upd(){cmpBtn.textContent='Compare ('+picked.length+')';cmpBtn.disabled=picked.length<2}
  $$('.cmp input',list).forEach(function(cb){cb.addEventListener('change',function(){
    var s=cb.value,i=picked.indexOf(s);
    if(cb.checked){if(picked.length>=3){cb.checked=false;alert('You can compare up to 3 courses.');return}picked.push(s)}else if(i>-1)picked.splice(i,1);
    upd();
  })});
  cmpBtn.addEventListener('click',function(){
    var items=picked.map(function(s){return COURSES.filter(function(c){return c.slug===s})[0]});
    var rows=[['Format','format'],['Schedule','schedule'],['Duration','duration'],['Time commitment','commitment'],['Level','level'],['Prerequisites','prereq'],['Price','priceText'],['Next start','nextText'],['Location','location']];
    var h='<table class="t"><thead><tr><th></th>'+items.map(function(c){return '<th scope="col"><a href="'+c.slug+'/">'+c.title+'</a></th>'}).join('')+'</tr></thead><tbody>';
    rows.forEach(function(r){h+='<tr><th scope="row">'+r[0]+'</th>'+items.map(function(c){return '<td>'+c[r[1]]+'</td>'}).join('')+'</tr>'});
    $('#cmp-body').innerHTML=h+'</tbody></table>';
    dlg.showModal();
  });
  $('#cmp-close').addEventListener('click',function(){dlg.close()});
  upd();
}

/* ---------- enquiry flow ---------- */
var f=$('#enq');
if(f){
  var steps=$$('.step',f),idx=0,prog=$('#progress'),course=$('#course'),intake=$('#intake');
  var allGroups=$$('optgroup',intake).map(function(g){return {course:g.dataset.course,html:g.innerHTML}});
  function groups(){var g=allGroups.filter(function(x){return x.course===course.value})[0];intake.innerHTML=g?g.html:''}
  if(params.get('course'))course.value=params.get('course');
  groups();if(params.get('intake'))intake.value=params.get('intake');
  course.addEventListener('change',groups);
  f.classList.add('js');
  function show(i){
    idx=i;steps.forEach(function(s,n){s.hidden=n!==i});
    $$('li',prog).forEach(function(li,n){li.classList.toggle('on',n===i)});
    $('#back').hidden=i===0;$('#next').hidden=i===steps.length-1;$('#send').hidden=i!==steps.length-1;
    if(i===steps.length-1){
      var c=COURSES.filter(function(x){return x.slug===course.value})[0];
      $('#review').textContent=$('#name').value+' <'+$('#email').value+'>  ·  '+(c?c.title:'')+'  ·  start '+(intake.selectedOptions[0]?intake.selectedOptions[0].textContent:'');
    }
    var h=$('legend',steps[i]);if(h){h.setAttribute('tabindex','-1');h.focus()}
  }
  function valid(i){var ok=true;$$('input,select,textarea',steps[i]).forEach(function(el){if(!el.disabled&&!el.checkValidity()){if(ok)el.reportValidity();ok=false}});return ok}
  $('#next').addEventListener('click',function(){if(valid(idx))show(idx+1)});
  $('#back').addEventListener('click',function(){show(idx-1)});
  prog.hidden=false;show(0);
}

/* ---------- thank-you ---------- */
var ty=$('#ty');
if(ty&&params.get('email')){
  var c=params.get('course'),t=document.createElement('p');
  t.textContent='Inquiry for "'+(c||'a course')+'" from '+(params.get('name')||'you')+' ('+params.get('email')+'), preferred start '+(params.get('intake')||'to be agreed')+'.';
  ty.appendChild(t);
}
})();
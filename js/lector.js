/* Lex Studium · lector de normas (lector.html?n=<id>). Solo lee datos del propio sitio; guarda en este navegador
   la posición de lectura (lexv2.lectura) y el tamaño del texto (lexv2.lectorfs). */
{
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
const store={get(k,d){try{const v=JSON.parse(localStorage.getItem('lexv2.'+k));return v??d}catch(e){return d}},set(k,v){try{localStorage.setItem('lexv2.'+k,JSON.stringify(v))}catch(e){}}};
const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.remove('on'),2200)};
const ORD=['primera','segunda','tercera','cuarta','quinta','sexta','séptima','octava','novena','décima','undécima','duodécima','decimotercera','decimocuarta','decimoquinta','decimosexta','decimoséptima','decimoctava','decimonovena','vigésima','vigesimoprimera','vigesimosegunda','vigesimotercera','vigesimocuarta','vigesimoquinta','vigesimosexta','vigesimoséptima','vigesimoctava','vigesimonovena','trigésima'];

const id=new URLSearchParams(location.search).get('n')||'n1';
if(!/^n\d{1,3}$/.test(id)){fail('La dirección no corresponde a ninguna norma.')}
else fetch(`biblioteca/textos/${id}.json`).then(r=>{if(!r.ok)throw 0;return r.json()}).then(init).catch(()=>fail('Esta norma todavía no tiene su texto en el lector. Puedes abrir el documento original desde su ficha.'));
$('#volver').href=`./#ficha-${/^n\d{1,3}$/.test(id)?id:''}`;

function fail(m){$('#tit').textContent='Texto no disponible';$('#texto').innerHTML=`<p class="msg">${esc(m)} <a href="./">Volver a la biblioteca</a>.</p>`;$('#toc').hidden=true}

/* etiquetas de cada parte: en pantalla, en el índice y en la cita */
const lab=p=>p.zona==='dt'?`Disposición transitoria ${p.num.toLowerCase()}`:p.zona==='rt'?`Régimen de transición, art. ${p.num}`:p.zona==='dd'||p.zona==='df'?p.num:`Art. ${p.num}`;
const corto=p=>p.zona==='dt'?p.num:p.zona==='dd'||p.zona==='df'?p.num:`Art. ${p.num}`;
const enCita=p=>p.zona==='dt'?`disposición transitoria ${p.num.toLowerCase()}`:p.zona==='rt'?`Régimen de Transición, art. ${p.num}`:p.zona==='dd'?'disposición derogatoria':p.zona==='df'?'disposición final':`art. ${p.num}`;

let D,ARTS=[],BY={},HEAD={};
function init(d){
 D=d;ARTS=d.partes.filter(p=>p.tipo==='art');ARTS.forEach(p=>BY[p.id]=p);
 document.title=`${d.titulo} · Lector · Lex Studium`;
 $('#tit').textContent=d.titulo;
 const f=d.fuente;
 $('#src').innerHTML=`Fuente del texto: ${esc(f.editor)} (<a href="${esc(f.documento)}" target="_blank" rel="noopener">documento original en PDF</a>). ${esc(f.publicacion)}. ${esc(f.corte)}.`;
 if(f.aviso){$('#aviso').innerHTML=`<b>Antes de citar.</b> ${esc(f.aviso)}`;$('#aviso').hidden=false}
 render();toc();restore();watch();
}

/* texto: renglones que empiezan con «1.» o «a)» se sangran como numerales */
const par=(t,terms)=>{const li=/^(\d{1,2}\.|[a-z]\))\s/.test(t);return `<p${li?' class="li"':''}>${hl(t,terms)}</p>`};
function hl(t,terms){if(!terms||!terms.length)return esc(t);
 const n=norm(t),marks=[];terms.forEach(w=>{let i=0;while((i=n.indexOf(w,i))>-1){marks.push([i,i+w.length]);i+=w.length}});
 if(!marks.length)return esc(t);marks.sort((a,b)=>a[0]-b[0]);let o='',k=0;
 for(const [a,b] of marks){if(a<k)continue;o+=esc(t.slice(k,a))+'<mark>'+esc(t.slice(a,b))+'</mark>';k=b}return o+esc(t.slice(k))}
const artHTML=(p,terms)=>`<p class="an"><a href="#${p.id}" id="l-${p.id}">${esc(corto(p))}</a><span class="tools"><button type="button" data-cite="${p.id}" aria-label="Copiar la cita de ${esc(lab(p))}">Citar</button><button type="button" data-link="${p.id}" aria-label="Copiar el enlace a ${esc(lab(p))}">Enlace</button></span></p>`+p.p.map(t=>par(t,terms)).join('')+(p.pie||[]).filter(k=>D.notas_pie[k]).map(k=>`<p class="nota">Nota del documento original: ${esc(D.notas_pie[k])}</p>`).join('');
function render(){
 let h='',cur=[];
 for(const p of D.partes){
  if(p.tipo==='h'){cur[p.nivel]=p.id;cur.length=p.nivel+1;h+=`<h${p.nivel+1} class="h h${p.nivel}" id="${p.id}" tabindex="-1">${p.nombre?`<small>${esc(p.rotulo)}</small>${esc(p.nombre)}`:esc(p.rotulo)}</h${p.nivel+1}>`;continue}
  HEAD[p.id]=cur.filter(Boolean).slice(-1)[0];
  h+=`<article class="art" id="${p.id}" tabindex="-1" aria-labelledby="l-${p.id}">${artHTML(p)}</article>`;
 }
 const an=Object.entries(D.notas_anexo||{});
 if(an.length)h+=`<section class="anexo" aria-labelledby="anx"><h2 id="anx">Evolución normativa</h2><p>Notas que el documento original incluye al final sobre las reformas incorporadas.</p><ol>${an.map(([k,v])=>`<li value="${esc(k)}">${esc(v)}</li>`).join('')}</ol></section>`;
 $('#texto').innerHTML=h;
}
function toc(){
 /* índice anidado por nivel, con el intervalo de artículos que cubre cada encabezado */
 const top=[],st=[{nivel:0,kids:top}];
 for(const p of D.partes){
  if(p.tipo==='h'){const n={p,kids:[]};while(st[st.length-1].nivel>=p.nivel)st.pop();st[st.length-1].kids.push(n);st.push({nivel:p.nivel,kids:n.kids,n});continue}
  st.slice(1).forEach(s=>{if(!s.n.a)s.n.a=p;s.n.b=p})}
 const li=n=>{const p=n.p,span=n.a&&n.a.zona==='cuerpo'?(n.a===n.b?` <small>Art. ${n.a.num}</small>`:` <small>Arts. ${n.a.num} a ${n.b.num}</small>`):'';
  return `<li class="l${p.nivel}"><a href="#${p.id}" data-h="${p.id}">${esc(p.rotulo)}${p.nombre?`: ${esc(p.nombre)}`:''}${span}</a>${n.kids.length?`<ul>${n.kids.map(li).join('')}</ul>`:''}</li>`};
 $('#tocl').innerHTML=top.map(li).join('');
}

/* navegación */
function go(pid,terms){const el=document.getElementById(pid);if(!el)return false;
 $$('.art.on').forEach(a=>{a.classList.remove('on');const q=BY[a.id];if(q)a.innerHTML=artHTML(q)});
 if(BY[pid]&&terms&&terms.length){el.innerHTML=artHTML(BY[pid],terms);el.classList.add('on')}
 history.replaceState(null,'',`#${pid}`);el.scrollIntoView({block:'start',behavior:'instant'});if(document.fonts&&document.fonts.status!=='loaded')document.fonts.ready.then(()=>el.scrollIntoView({block:'start',behavior:'instant'}));el.focus({preventScroll:true});closeToc();return true}
document.addEventListener('click',e=>{
 const a=e.target.closest('a[href^="#"]');if(a&&a.getAttribute('href').length>1){const t=a.getAttribute('href').slice(1);if(document.getElementById(t)){e.preventDefault();go(t,a.dataset.terms?JSON.parse(a.dataset.terms):null)}return}
 const c=e.target.closest('[data-cite]');if(c){copy(cita(BY[c.dataset.cite]),'Cita copiada');return}
 const l=e.target.closest('[data-link]');if(l){copy(url(l.dataset.link),'Enlace copiado');return}
 if(e.target.closest('[data-close-res]')){$('#res').innerHTML='';return}
 if(e.target.closest('[data-cont]')){go(e.target.closest('[data-cont]').dataset.cont);$('#cont')?.remove()}
 if(e.target.closest('[data-cont-x]'))$('#cont')?.remove();
});
const url=pid=>`${location.origin}${location.pathname}?n=${id}#${pid}`;
const cita=p=>{const f=D.fuente;return `${D.titulo}, ${enCita(p)}. ${f.publicacion}. Texto: ${f.editor} (${f.corte.charAt(0).toLowerCase()+f.corte.slice(1)}). Consultado en Lex Studium: ${url(p.id)}`};
function copy(t,ok){const done=()=>toast(ok),alt=()=>{const x=document.createElement('textarea');x.value=t;x.setAttribute('readonly','');x.style.cssText='position:fixed;opacity:0';document.body.append(x);x.select();try{document.execCommand('copy');done()}catch(_){toast('No se pudo copiar')}x.remove()};
 navigator.clipboard?navigator.clipboard.writeText(t).then(done,alt):alt()}

/* búsqueda: número de artículo, «transitoria N», «transición N» o palabras */
const ordN=s=>{const n=parseInt(s,10);if(n)return n;const i=ORD.indexOf(s);return i>-1?i+1:0};
$('#sf').addEventListener('submit',e=>{e.preventDefault();const raw=$('#q').value.trim();if(!raw){$('#res').innerHTML='';return}
 const q=norm(raw).replace(/[«»"“”]/g,'').trim();let m;
 if((m=/^(?:art(?:iculo|\.)?\s*)?(\d{1,3})$/.exec(q))){if(go('art-'+m[1])){$('#res').innerHTML='';return}return box(`No hay un artículo ${esc(m[1])} en esta norma.`,[])}
 if((m=/^(?:disp(?:osicion)?\.?\s*)?transitoria\s+(\S+)$/.exec(q))){const n=ordN(m[1].replace(/[^a-z0-9]/g,''))||ordN(norm(m[1]));if(n&&go('dt-'+n)){$('#res').innerHTML='';return}}
 if((m=/^(?:regimen de )?transicion,?\s*(?:art\.?\s*)?(\d{1,2})$/.exec(q))){if(go('rt-'+m[1])){$('#res').innerHTML='';return}}
 const terms=[...new Set(q.split(/[^a-z0-9ñ]+/).filter(w=>w.length>1))];if(!terms.length)return box('Escribe al menos una palabra de dos letras.',[]);
 const hits=[];for(const p of ARTS){const n=norm(p.p.join(' '));if(terms.every(w=>n.includes(w)))hits.push(p)}
 box(hits.length?`${hits.length} ${hits.length===1?'resultado':'resultados'} para «${esc(raw)}»${hits.length>80?'; se muestran los 80 primeros':''}`:`Sin resultados para «${esc(raw)}». Prueba con menos palabras.`,hits.slice(0,80),terms)});
function box(title,hits,terms){
 const snip=p=>{const t=p.p.join(' '),n=norm(t),i=Math.max(0,n.indexOf(terms[0])-60),s=(i?'…':'')+t.slice(i,i+170)+(t.length>i+170?'…':'');return hl(s,terms)};
 $('#res').innerHTML=`<div class="rbox"><h2><span>${title}</span><button class="btn ghost" type="button" data-close-res>Cerrar</button></h2>${hits.length?`<ol>${hits.map(p=>`<li><a href="#${p.id}" data-terms='${esc(JSON.stringify(terms))}'><b>${esc(lab(p))}</b><span>${snip(p)}</span></a></li>`).join('')}</ol>`:''}</div>`}

/* índice en pantallas pequeñas */
const toc$=$('#toc');function closeToc(){if(toc$.classList.contains('open')){toc$.classList.remove('open');$('#ib').setAttribute('aria-expanded','false')}}
$('#ib').addEventListener('click',()=>{const o=toc$.classList.toggle('open');$('#ib').setAttribute('aria-expanded',o);if(o){const c=toc$.querySelector('[aria-current=true]');(c||toc$.querySelector('a')).focus()}});
$('#tx').addEventListener('click',()=>{closeToc();$('#ib').focus()});
addEventListener('hashchange',()=>{const h=decodeURIComponent(location.hash.slice(1));if(document.getElementById(h))go(h)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&toc$.classList.contains('open')){closeToc();$('#ib').focus()}});

/* tamaño del texto */
const FS=[16,17,18,19,20,22,24];let fi=FS.indexOf(store.get('lectorfs',0));
const setFs=()=>{if(fi>-1)document.documentElement.style.setProperty('--fs',FS[fi]+'px')};setFs();
$('#fsc').addEventListener('click',()=>{fi=fi>-1?(fi+1)%FS.length:3;setFs();store.set('lectorfs',FS[fi]);toast(`Tamaño del texto: ${FS[fi]} px`)});
if(matchMedia('(max-width:640px)').matches)$('#q').placeholder='Art. 66 o palabras';
$$('[data-fs]').forEach(b=>b.addEventListener('click',()=>{const base=fi>-1?fi:(matchMedia('(max-width:640px)').matches?2:3);fi=Math.max(0,Math.min(FS.length-1,base+ +b.dataset.fs));setFs();store.set('lectorfs',FS[fi])}));

/* continuar leyendo: se recuerda el último artículo visible */
function restore(){
 const h=decodeURIComponent(location.hash.slice(1));
 if(h&&document.getElementById(h)){const el=document.getElementById(h),put=()=>el.scrollIntoView({block:'start',behavior:'instant'});requestAnimationFrame(put);
  /* las fuentes cambian la altura del texto: se vuelve a situar el artículo si el lector no se ha movido */
  let moved=false;const mv=()=>moved=true;['wheel','touchmove','keydown'].forEach(t=>addEventListener(t,mv,{once:true,passive:true}));
  document.fonts&&document.fonts.ready.then(()=>{if(!moved)requestAnimationFrame(put)});return}
 const s=(store.get('lectura',{})||{})[id];
 if(s&&BY[s]&&s!==ARTS[0].id){const c=document.createElement('div');c.className='cont';c.id='cont';c.innerHTML=`<span>Continúa donde lo dejaste: <b>${esc(lab(BY[s]))}</b></span><button class="btn" type="button" data-cont="${s}">Continuar</button><button class="btn ghost" type="button" data-cont-x>Empezar desde el inicio</button>`;$('.head .in').append(c)}
}
function watch(){
 if(!('IntersectionObserver' in window))return;let t;const vis=new Set();
 const io=new IntersectionObserver(es=>{es.forEach(e=>e.isIntersecting?vis.add(e.target):vis.delete(e.target));
  const top=[...vis].sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top)[0];if(!top)return;
  $$('.toc [aria-current]').forEach(a=>a.removeAttribute('aria-current'));const hh=HEAD[top.id],ta=hh&&toc$.querySelector(`[data-h="${hh}"]`);if(ta)ta.setAttribute('aria-current','true');
  clearTimeout(t);t=setTimeout(()=>{const all=store.get('lectura',{});const o=all&&typeof all==='object'&&!Array.isArray(all)?all:{};o[id]=top.id;store.set('lectura',o)},700)},{rootMargin:'-140px 0px -55% 0px'});
 $$('.art').forEach(a=>io.observe(a));
}
}

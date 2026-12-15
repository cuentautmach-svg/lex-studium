/* Lex Studium · lector de normas (lector.html?n=<id>[&vista=original]).
   Dos vistas: «Texto», por artículos, desde biblioteca/textos/<id>.json, y «Original», el PDF de biblioteca/originales
   pintado con PDF.js (js/vendor/pdfjs, cargado solo al abrir esa vista).
   Lo personal se guarda solo en este navegador (localStorage, prefijo lexv2.): lectura {norma: parte}, lecturapag {norma: página},
   lectorpref, marcadores {norma: [parte]}, subrayados {norma: [tramo]}, notasart {norma: {parte: {t,f}}} y favs [norma].
   Mi espacio (index.html) muestra, exporta e importa las mismas claves. */
{
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
const store={get(k,d){try{const v=JSON.parse(localStorage.getItem('lexv2.'+k));return v??d}catch(e){return d}},set(k,v){try{localStorage.setItem('lexv2.'+k,JSON.stringify(v))}catch(e){}}};
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.remove('on'),2200)};
const root=document.documentElement;
if(store.get('motion','')==='reduce')root.dataset.motion='reduce';
const reduce=()=>matchMedia('(prefers-reduced-motion: reduce)').matches||root.dataset.motion==='reduce';
const ic=n=>`<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const hoy=()=>new Date().toISOString().slice(0,10);
const movil=matchMedia('(max-width:720px)');
const fechaES=s=>s?s.split('-').reverse().join('/'):'';

const id=new URLSearchParams(location.search).get('n')||'n1';
const valido=/^n\d{1,3}$/.test(id);
$('#volver').href=valido?`./#ficha-${id}`:'./';

/* alturas reales de las barras fijas (cambian con el ancho y el tamaño de letra) */
let ALTO=140;
if('ResizeObserver' in window){const ro=new ResizeObserver(()=>{const a=$('#top').offsetHeight,b=$('.bar').offsetHeight;root.style.setProperty('--ht',a+'px');root.style.setProperty('--hb',b+'px');
 if(a+b&&Math.abs(a+b+12-ALTO)>16){ALTO=a+b+12;if(D)observar()}});ro.observe($('#top'));ro.observe($('.bar'))}

/* ---------- preferencias de lectura ---------- */
const FS=[15,16,17,18,19,20,22,24,26];
const P=Object.assign({fs:19,lh:'1.62',fam:'serif',ancho:'normal',tema:'auto',cita:true},obj(store.get('lectorpref',{})));
{const viejo=store.get('lectorfs',0);if(!store.get('lectorpref',0)&&FS.includes(viejo))P.fs=viejo}
if(!FS.includes(P.fs))P.fs=19;
function aplicar(){
 root.style.setProperty('--fs',P.fs+'px');root.style.setProperty('--lh',P.lh);
 root.dataset.fam=P.fam;root.dataset.ancho=P.ancho;
 if(P.tema==='auto')delete root.dataset.lectura;else root.dataset.lectura=P.tema;
 $('#fsv').textContent=P.fs+' px';
 $$('[data-pref]').forEach(g=>g.querySelectorAll('[data-v]').forEach(b=>b.setAttribute('aria-pressed',String(String(P[g.dataset.pref])===b.dataset.v))));
 $('#pcita').checked=!!P.cita;
}
const guardarP=()=>store.set('lectorpref',P);
aplicar();

/* ---------- datos ---------- */
let D,PARTES=[],ARTS=[],BY={},HEAD={},HS={},IDX={},ORIG='';
(valido?fetch(`biblioteca/textos/${id}.json`).then(r=>{if(!r.ok)throw 0;return r.json()}):Promise.reject())
 .then(init).catch(e=>{if(D)throw e;fail('Esta norma todavía no tiene su texto en el lector. Puedes abrir el documento original desde su ficha.')});

function fail(m){$('#tit').textContent='Texto no disponible';$('#texto').innerHTML=`<p class="msg">${esc(m)} <a href="./">Volver a la biblioteca</a>.</p>`;$('#toc').hidden=true;$('.bar').hidden=true;$('#prog').hidden=true;listo()}
function listo(){requestAnimationFrame(()=>root.classList.add('listo'))}

/* ---------- etiquetas: en pantalla, índice, migas y cita ---------- */
const ZL={dg:'Disposición general',dt:'Disposición transitoria',dr:'Disposición reformatoria',dd:'Disposición derogatoria',df:'Disposición final'};
const cuerpo=p=>!p.zona||p.zona==='cuerpo';
const solo=p=>!cuerpo(p)&&p.zona!=='rt'&&!/^[a-z]{2}-\d+$/.test(p.id);          /* disposición única: «Disposición final» */
const ord=p=>p.num.toLowerCase();
const lab=p=>cuerpo(p)?`Art. ${p.num}`:p.zona==='rt'?`Régimen de transición, art. ${p.num}`:solo(p)?(p.et||p.num):`${ZL[p.zona]} ${ord(p)}`;
const corto=p=>cuerpo(p)||p.zona==='rt'?`Art. ${p.num}`:lab(p);
const enCita=p=>cuerpo(p)?`art. ${p.num}`:p.zona==='rt'?`Régimen de Transición, art. ${p.num}`:lab(p).toLowerCase();
const may=s=>s&&s===s.toUpperCase()&&/[A-ZÁÉÍÓÚÑ]{3}/.test(s);
const nombreH=p=>p.nombre?(may(p.nombre)?`<span class="may">${esc(p.nombre.toLowerCase())}</span>`:esc(p.nombre)):'';

function init(d){
 D=d;PARTES=d.partes;ARTS=PARTES.filter(p=>p.tipo==='art');ARTS.forEach((p,i)=>{BY[p.id]=p;IDX[p.id]=i});
 ORIG=d.fuente.original||'';
 document.title=`${d.titulo} · Lector · Lex Studium`;
 $('#tit').textContent=d.titulo;$('#doc').textContent=d.titulo;
 const f=d.fuente;
 $('#chip').textContent=f.tipo==='facsimil'?'Facsímil del Registro Oficial':'Edición oficial';$('#chip').hidden=false;
 $('#src').innerHTML=`Fuente del texto: ${esc(f.editor)} (<a href="${esc(f.documento)}" target="_blank" rel="noopener">documento en el portal oficial</a>). ${esc(f.publicacion)}. ${esc(f.corte)}.${ORIG?` <a href="?n=${id}&amp;vista=original" data-vista-link>Ver el original página a página</a>.`:''}`;
 if(f.aviso){$('#aviso').innerHTML=`<b>Texto no actualizado.</b> ${esc(f.aviso)}`;$('#aviso').hidden=false}
 if(ORIG)$('#pDesc').href=ORIG;else $('#vorig').hidden=true;
 render();toc();favInit();estado();watch();prog();
 if(new URLSearchParams(location.search).get('vista')==='original'&&ORIG)setVista('original',true);else restore();
 listo();
}

/* estado de vigencia: lo que la verificación de la biblioteca sabe de la norma, con su nivel de comprobación */
function estado(){
 fetch('biblioteca/verificacion.json').then(r=>r.ok?r.json():null).then(v=>{
  const n=v&&(v.normas||[]).find(x=>x.id===id);if(!n)return;const u=n.ultima_reforma_conocida||{},niv={ok:'revisado',ref:'referencia por cotejar',pend:'pendiente de verificación'};
  let h=u.registro&&u.fecha?`Última reforma conocida por la biblioteca: ${esc(u.registro)}, ${fechaES(u.fecha)} (${niv[u.estado]||niv.pend}${u.segun?`; según ${esc(u.segun)}`:''}).`:'Última reforma: pendiente de verificación.';
  const rp=(n.reformas_posteriores_detectadas||[]).filter(r=>r.fecha&&r.edicion);
  if(rp.length)h+=` Reformas detectadas en el Registro Oficial: ${rp.map(r=>`${esc(r.edicion)} (${fechaES(r.fecha)})`).join('; ')}.`;
  $('#estado').innerHTML=h+` <a href="./#ficha-${id}">Estado completo en la ficha</a>.`;$('#estado').hidden=false;
 }).catch(()=>{});
}

/* ---------- datos personales del lector ---------- */
const mio=k=>obj(store.get(k,{}));
const SUB=()=>{const a=mio('subrayados')[id];return Array.isArray(a)?a.filter(h=>h&&BY[h.a]&&Number.isInteger(h.i)&&Number.isInteger(h.s)&&Number.isInteger(h.e)):[]};
const setSUB=a=>{const o=mio('subrayados');if(a.length)o[id]=a;else delete o[id];store.set('subrayados',o)};
const NOT=()=>obj(mio('notasart')[id]);
const setNOT=n=>{const o=mio('notasart');if(Object.keys(n).length)o[id]=n;else delete o[id];store.set('notasart',o)};
const BM=()=>{const a=mio('marcadores')[id];return Array.isArray(a)?a:[]};
const setBM=a=>{const o=mio('marcadores');if(a.length)o[id]=a;else delete o[id];store.set('marcadores',o)};
const HC={am:'#e2b100',ve:'#2f9e5b',az:'#3478d4',ro:'#d0457f'};

/* ---------- texto ---------- */
const esLi=t=>/^(\d{1,3}\.|[a-zñ]\)|[a-z]\.)\s/.test(t);
/* coincidencias de búsqueda (sin tildes ni mayúsculas) */
function marcas(t,terms){if(!terms||!terms.length)return [];const n=norm(t),m=[];
 terms.forEach(w=>{let i=0;while((i=n.indexOf(w,i))>-1){m.push([i,i+w.length]);i+=w.length}});
 m.sort((a,b)=>a[0]-b[0]);const o=[];let k=0;for(const r of m){if(r[0]<k)continue;o.push(r);k=r[1]}return o}
/* tramo [a,b) del texto con los términos buscados resaltados */
function deco(t,terms,a,b){let o='',k=a;
 for(const [x,y] of marcas(t,terms)){if(y<=a||x>=b)continue;const s=Math.max(x,a),e=Math.min(y,b);o+=esc(t.slice(k,s))+'<mark>'+esc(t.slice(s,e))+'</mark>';k=e}
 return o+esc(t.slice(k,b))}
/* párrafo con sus subrayados (desplazamientos sobre el texto del inciso) */
function parHTML(p,i,terms,hs){const t=p.p[i];
 const mine=hs.filter(h=>h.i===i&&h.e>h.s).sort((x,y)=>x.s-y.s);let o='',k=0;
 for(const h of mine){const s=Math.max(h.s,k),e=Math.min(h.e,t.length);if(e<=s)continue;
  o+=deco(t,terms,k,s)+`<mark class="hl c-${esc(h.c)}${h.n?' nn':''}" data-h="${esc(h.k)}">${deco(t,terms,s,e)}</mark>`;k=e}
 return `<p data-i="${i}"${esLi(t)?' class="li"':''}>${o+deco(t,terms,k,t.length)}</p>`}
function artHTML(p,terms){
 const hs=SUB().filter(h=>h.a===p.id),bm=BM().includes(p.id),nota=NOT()[p.id];
 let h=`<p class="an"><a class="num" href="#${p.id}" id="l-${p.id}">${esc(corto(p))}</a>${p.tit?`<span class="epi">${deco(p.tit,terms,0,p.tit.length)}</span>`:''}<span class="acts">`+
  `<button type="button" data-bm="${p.id}" aria-pressed="${bm}" aria-label="Marcador en ${esc(lab(p))}">${ic('marca')}</button>`+
  `<button type="button" data-menu="${p.id}" aria-haspopup="menu" aria-expanded="false" aria-label="Acciones de ${esc(lab(p))}">${ic('mas')}</button></span></p>`;
 h+=p.p.map((_,i)=>parHTML(p,i,terms,hs)).join('');
 h+=(p.pie||[]).filter(k=>D.notas_pie&&D.notas_pie[k]).map(k=>`<p class="nota">Nota del documento original: ${esc(D.notas_pie[k])}</p>`).join('');
 const an=[];
 if(nota&&nota.t)an.push(`<div class="anot"><p>${esc(nota.t)}</p><button class="ed" type="button" data-nota="${p.id}">Editar nota</button></div>`);
 const vistos=new Set();hs.forEach(x=>{if(!x.n||vistos.has(x.k))return;vistos.add(x.k);an.push(`<div class="anot" style="--hc:${HC[x.c]||HC.am}"><q>${esc(x.t)}</q><p>${esc(x.n)}</p><button class="ed" type="button" data-hnota="${esc(x.k)}">Editar nota</button></div>`)});
 if(an.length)h+=`<div class="anots">${an.join('')}</div>`;
 return h}
function render(){
 let h='',cur=[];
 for(const p of PARTES){
  if(p.tipo==='h'){cur[p.nivel]=p.id;cur.length=p.nivel+1;HS[p.id]=cur.filter(Boolean);const n=Math.min(p.nivel+1,6);
   h+=`<h${n} class="h h${p.nivel}" id="${p.id}" tabindex="-1">${p.nombre?`<small class="r">${esc(p.rotulo)}</small>${nombreH(p)}`:esc(p.rotulo)}</h${n}>`;continue}
  HEAD[p.id]=cur.filter(Boolean);
  h+=`<article class="art${BM().includes(p.id)?' bm':''}" id="${p.id}" tabindex="-1" aria-labelledby="l-${p.id}">${artHTML(p)}</article>`;
 }
 const an=Object.entries(D.notas_anexo||{});
 if(an.length)h+=`<section class="anexo" aria-labelledby="anx"><h2 id="anx">Evolución normativa</h2><p>Notas que el documento original incluye al final sobre las reformas incorporadas.</p><ol>${an.map(([k,v])=>`<li value="${esc(k)}">${esc(v)}</li>`).join('')}</ol></section>`;
 $('#texto').innerHTML=h;
}
function repintar(pid){const el=document.getElementById(pid),p=BY[pid];if(!el||!p)return;el.innerHTML=artHTML(p,el._terms);el.classList.toggle('bm',BM().includes(pid))}

/* ---------- índice plegable con filtro ---------- */
const toc$=$('#toc');
const FLECHA='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M9 5.5 15.5 12 9 18.5"/></svg>';
function toc(){
 const top=[],st=[{nivel:0,kids:top}];
 for(const p of PARTES){
  if(p.tipo==='h'){const n={p,kids:[]};while(st[st.length-1].nivel>=p.nivel)st.pop();st[st.length-1].kids.push(n);st.push({nivel:p.nivel,kids:n.kids,n});continue}
  if(cuerpo(p))st.slice(1).forEach(s=>{if(!s.n.a)s.n.a=p;s.n.b=p})}
 const rango=n=>!n.a?'':n.a===n.b?`<small>Art. ${esc(n.a.num)}</small>`:`<small>Arts. ${esc(n.a.num)} a ${esc(n.b.num)}</small>`;
 const li=n=>{const p=n.p,k=n.kids.length;
  return `<li class="l${p.nivel}"><div class="it">${k?`<button type="button" class="tg" aria-expanded="false" aria-label="Mostrar el contenido: ${esc(p.rotulo)}">${FLECHA}</button>`:'<span class="tg v" aria-hidden="true"></span>'}<a href="#${p.id}" data-h="${p.id}">${esc(p.rotulo)}${p.nombre?`. ${nombreH(p)}`:''}${rango(n)}</a></div>${k?`<ul>${n.kids.map(li).join('')}</ul>`:''}</li>`};
 $('#tocl').innerHTML=top.map(li).join('');
}
toc$.addEventListener('click',e=>{const b=e.target.closest('.tg[aria-expanded]');if(!b)return;const o=b.closest('li').classList.toggle('ab');b.setAttribute('aria-expanded',o)});
$('#tf').addEventListener('input',()=>{const q=norm($('#tf').value.trim());toc$.classList.toggle('filtrado',!!q);
 $$('#tocl li').forEach(li=>li.hidden=false);if(!q)return;
 $$('#tocl li').reverse().forEach(li=>{const a=li.querySelector(':scope>.it>a');li.hidden=!((a&&norm(a.textContent).includes(q))||li.querySelector(':scope>ul>li:not([hidden])'))})});
function abrirRuta(hid){const a=toc$.querySelector(`[data-h="${hid}"]`);if(!a)return null;
 let li=a.closest('li').parentElement.closest('li');while(li){if(!li.classList.contains('ab')){li.classList.add('ab');li.querySelector(':scope>.it>.tg')?.setAttribute('aria-expanded','true')}li=li.parentElement.closest('li')}return a}

/* ---------- navegación ---------- */
let actual=null,vista='texto';
function go(pid,terms,opts={}){const el=document.getElementById(pid);if(!el)return false;
 $$('.art.on').forEach(a=>{a.classList.remove('on');if(a._terms){a._terms=null;repintar(a.id)}});
 if(BY[pid]&&terms&&terms.length){el._terms=terms;el.innerHTML=artHTML(BY[pid],terms);el.classList.add('on')}
 if(vista!=='texto')setVista('texto');
 history.replaceState(null,'',`?n=${id}#${pid}`);salto();barras(true);
 const put=()=>el.scrollIntoView({block:'start',behavior:'instant'});put();
 /* content-visibility estima la altura de lo no pintado: tras pintar se corrige la posición */
 requestAnimationFrame(()=>requestAnimationFrame(put));
 if(document.fonts&&document.fonts.status!=='loaded')document.fonts.ready.then(put);
 if(!opts.sinFoco)el.focus({preventScroll:true});closeToc();if(BY[pid])marcarActual(pid);return true}
document.addEventListener('click',e=>{
 const a=e.target.closest('a[href^="#"]');
 if(a&&a.getAttribute('href').length>1){const t=a.getAttribute('href').slice(1);if(BY[t]||HS[t]){e.preventDefault();go(t,a.dataset.terms?JSON.parse(a.dataset.terms):null)}return}
 if(e.target.closest('[data-vista-link]')){e.preventDefault();setVista('original');return}
 const bm=e.target.closest('[data-bm]');if(bm){marcar(bm.dataset.bm);return}
 const mn=e.target.closest('[data-menu]');if(mn){abrirMenu(mn.dataset.menu,mn);return}
 const nt=e.target.closest('[data-nota]');if(nt){notaArt(nt.dataset.nota);return}
 const hn=e.target.closest('[data-hnota]');if(hn){notaHl(hn.dataset.hnota);return}
 const mk=e.target.closest('mark.hl');if(mk&&getSelection().isCollapsed){editarHl(mk);return}
 if(e.target.closest('[data-close-res]')){$('#res').innerHTML='';busq=null;pintadas.forEach((_,k)=>resaltarPdf(k));$('#q').focus();return}
 const c=e.target.closest('[data-cont]');if(c){const v=c.dataset.cont;$('#cont')?.remove();if(/^p\d+$/.test(v)){irPagina(+v.slice(1))}else go(v);return}
 if(e.target.closest('[data-cont-x]')){$('#cont')?.remove();return}
 const r=e.target.closest('[data-rpag]');if(r){irPagina(+r.dataset.rpag,true);return}
});
addEventListener('hashchange',()=>{const h=decodeURIComponent(location.hash.slice(1));if(BY[h]||HS[h])go(h)});
const paso=d=>{if(vista==='original'){irPagina(pagAct+d);return}const i=actual?IDX[actual]:-1,p=ARTS[Math.max(0,Math.min(ARTS.length-1,i+d))];if(p)go(p.id,null,{sinFoco:true})};
$('#gPrev').addEventListener('click',()=>paso(-1));$('#gNext').addEventListener('click',()=>paso(1));

/* ---------- cita, copia y enlace ---------- */
const url=pid=>`${location.origin}${location.pathname}?n=${id}#${pid}`;
const cita=p=>{const f=D.fuente;return `${D.titulo}, ${enCita(p)}. ${f.publicacion}. Texto: ${f.editor} (${f.corte.charAt(0).toLowerCase()+f.corte.slice(1)}). Consultado en Lex Studium el ${fechaES(hoy())}: ${url(p.id)}`};
const textoArt=p=>`${lab(p)}${p.tit?`. ${p.tit}`:''}.- ${p.p.join('\n')}`;
let copiando=false;
function copy(t,ok){const done=()=>toast(ok),alt=()=>{const x=document.createElement('textarea');x.value=t;x.setAttribute('readonly','');x.style.cssText='position:fixed;opacity:0';document.body.append(x);x.select();try{document.execCommand('copy');done()}catch(_){toast('No se pudo copiar')}x.remove()};
 copiando=true;(navigator.clipboard?navigator.clipboard.writeText(t).then(done,alt):Promise.resolve(alt())).finally(()=>copiando=false)}
/* al copiar una selección del texto se añade la cita del artículo (preferencia activable) */
document.addEventListener('copy',e=>{if(!P.cita||copiando||vista!=='texto')return;const s=getSelection();if(!s.rangeCount||s.isCollapsed)return;
 const n=s.getRangeAt(0).startContainer,art=(n.nodeType===1?n:n.parentElement).closest('.art');if(!art||!BY[art.id])return;
 const t=s.toString().trim();if(!t)return;e.preventDefault();e.clipboardData.setData('text/plain',`«${t}»\n\n${cita(BY[art.id])}`);toast('Copiado con la cita de la norma')});

/* ---------- menú de acciones de un artículo ---------- */
const menu$=$('#menu');let menuDe=null,menuBtn=null;
function abrirMenu(pid,btn){const p=BY[pid];if(!p)return;if(menuDe===pid&&!menu$.hidden){cerrarMenu();return}
 cerrarMenu();menuDe=pid;menuBtn=btn;const n=NOT()[pid];
 menu$.innerHTML=`<button role="menuitem" type="button" data-a="nota">${ic('nota')}${n?'Editar mi nota':'Añadir una nota'}</button>`+
  `<button role="menuitem" type="button" data-a="cita">${ic('cita')}Copiar la cita</button>`+
  `<button role="menuitem" type="button" data-a="texto">${ic('copia')}Copiar el texto con su cita</button>`+
  `<button role="menuitem" type="button" data-a="enlace">${ic('enlace')}Copiar el enlace</button>`+
  (ORIG&&p.pag?`<button role="menuitem" type="button" data-a="orig">${ic('pdf')}Ver en el original<small>p. ${p.pag}</small></button>`:'');
 menu$.setAttribute('aria-label',`Acciones de ${lab(p)}`);menu$.hidden=false;
 const r=btn.getBoundingClientRect(),w=menu$.offsetWidth,h=menu$.offsetHeight;
 const x=Math.max(8,Math.min(innerWidth-w-8,r.right-w)),y=r.bottom+6+h>innerHeight-60?Math.max(8,r.top-h-6):r.bottom+6;
 menu$.style.setProperty('--x',x+'px');menu$.style.setProperty('--y',y+'px');btn.setAttribute('aria-expanded','true');menu$.querySelector('button').focus()}
function cerrarMenu(foco){if(menu$.hidden)return;menu$.hidden=true;menuBtn?.setAttribute('aria-expanded','false');if(foco)menuBtn?.focus();menuDe=null}
menu$.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b)return;const p=BY[menuDe],a=b.dataset.a;cerrarMenu(a!=='nota'&&a!=='orig');
 if(a==='nota')notaArt(p.id);else if(a==='cita')copy(cita(p),'Cita copiada');else if(a==='texto')copy(`${textoArt(p)}\n\n${cita(p)}`,'Texto y cita copiados');
 else if(a==='enlace')copy(url(p.id),'Enlace copiado');else if(a==='orig')irPagina(p.pag)});
menu$.addEventListener('keydown',e=>{const bs=[...menu$.querySelectorAll('button')],i=bs.indexOf(document.activeElement);
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();bs[(i+(e.key==='ArrowDown'?1:-1)+bs.length)%bs.length].focus()}
 else if(e.key==='Home'||e.key==='End'){e.preventDefault();bs[e.key==='Home'?0:bs.length-1].focus()}
 else if(e.key==='Escape'){e.stopPropagation();cerrarMenu(true)}else if(e.key==='Tab')cerrarMenu()});
document.addEventListener('pointerdown',e=>{if(!menu$.hidden&&!e.target.closest('#menu,[data-menu]'))cerrarMenu()});
addEventListener('scroll',()=>cerrarMenu(),{passive:true});

/* ---------- marcadores ---------- */
function marcar(pid){const a=BM(),i=a.indexOf(pid);if(i>-1)a.splice(i,1);else a.push(pid);setBM(a);
 const el=document.getElementById(pid);el?.classList.toggle('bm',i<0);el?.querySelector('[data-bm]')?.setAttribute('aria-pressed',String(i<0));
 toast(i<0?`Marcador en ${lab(BY[pid])}`:'Marcador quitado');if($('#marcas').classList.contains('on'))listaMarcas()}

/* ---------- subrayado ---------- */
const sel$=$('#selbar');let selRange=null,selEdit=null;
function posEn(p,nodo,off){const r=document.createRange();r.selectNodeContents(p);try{r.setEnd(nodo,off)}catch(_){return 0}return r.toString().length}
function selInfo(){const s=getSelection();if(!s.rangeCount||s.isCollapsed)return null;const r=s.getRangeAt(0);
 const el=n=>n.nodeType===1?n:n.parentElement,a=el(r.startContainer)?.closest('.art'),b=el(r.endContainer)?.closest('.art');
 if(!a||a!==b||!BY[a.id])return null;const p=BY[a.id];
 const ps=[...a.querySelectorAll('p[data-i]')].filter(x=>r.intersectsNode(x));if(!ps.length)return null;
 const partes=[];
 for(const q of ps){const i=+q.dataset.i,txt=p.p[i];
  let s=q.contains(r.startContainer)?posEn(q,r.startContainer,r.startOffset):0,e=q.contains(r.endContainer)?posEn(q,r.endContainer,r.endOffset):txt.length;
  s=Math.max(0,Math.min(txt.length,s));e=Math.max(0,Math.min(txt.length,e));
  while(s<e&&/\s/.test(txt[s]))s++;while(e>s&&/\s/.test(txt[e-1]))e--;
  if(e>s)partes.push({i,s,e})}
 if(!partes.length)return null;
 return {a:a.id,partes,t:partes.map(x=>p.p[x.i].slice(x.s,x.e)).join(' '),rect:r.getBoundingClientRect()}}
function mostrarBarra(rect,edit){selEdit=edit||null;
 sel$.querySelector('[data-sa=quitar]').hidden=!edit;sel$.querySelectorAll('[data-c]').forEach(b=>b.setAttribute('aria-pressed',String(!!edit&&edit.c===b.dataset.c)));
 sel$.classList.add('on');const w=sel$.offsetWidth,h=sel$.offsetHeight;
 const x=Math.max(8,Math.min(innerWidth-w-8,rect.left+rect.width/2-w/2));let y=rect.top-h-10;if(y<70)y=Math.min(innerHeight-h-60,rect.bottom+10);
 sel$.style.setProperty('--x',Math.round(x)+'px');sel$.style.setProperty('--y',Math.round(y)+'px')}
const ocultarBarra=()=>{sel$.classList.remove('on');selEdit=null};
let selT;
document.addEventListener('selectionchange',()=>{clearTimeout(selT);selT=setTimeout(()=>{if(vista!=='texto')return;
 const i=selInfo();if(i){selRange=i;mostrarBarra(i.rect)}else if(!selEdit){selRange=null;ocultarBarra()}},160)});
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#selbar,mark.hl'))ocultarBarra()});
addEventListener('scroll',()=>{if(selEdit)ocultarBarra();else if(sel$.classList.contains('on')&&selRange){const i=selInfo();if(i)mostrarBarra(i.rect)}},{passive:true});
['pointerdown','mousedown'].forEach(t=>sel$.addEventListener(t,e=>e.preventDefault()));
const clave=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
function subrayar(c){const info=selRange;if(!info)return null;const a=SUB(),k=clave();
 info.partes.forEach(x=>{
  /* lo que se solape con otro subrayado del mismo inciso toma el color nuevo */
  for(let j=a.length-1;j>=0;j--){const h=a[j];if(h.a!==info.a||h.i!==x.i||h.e<=x.s||h.s>=x.e)continue;
   if(h.s<x.s&&h.e>x.e){a.push({...h,s:x.e});h.e=x.s}else if(h.s<x.s)h.e=x.s;else if(h.e>x.e)h.s=x.e;else a.splice(j,1)}
  a.push({k,a:info.a,i:x.i,s:x.s,e:x.e,c,t:info.t.slice(0,600),f:hoy()})});
 setSUB(a);getSelection().removeAllRanges();ocultarBarra();repintar(info.a);selRange=null;toast('Subrayado guardado');return k}
function editarHl(mk){const h=SUB().find(x=>x.k===mk.dataset.h);if(h)mostrarBarra(mk.getBoundingClientRect(),h)}
sel$.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.c){if(selEdit){const a=SUB(),k=selEdit.k,pid=selEdit.a;a.filter(x=>x.k===k).forEach(x=>x.c=b.dataset.c);setSUB(a);ocultarBarra();repintar(pid)}else subrayar(b.dataset.c);return}
 const act=b.dataset.sa;
 if(act==='quitar'&&selEdit){const k=selEdit.k,pid=selEdit.a;setSUB(SUB().filter(x=>x.k!==k));ocultarBarra();repintar(pid);toast('Subrayado quitado');return}
 if(act==='copiar'){const t=selEdit?selEdit.t:selRange?.t,pid=selEdit?selEdit.a:selRange?.a;if(t&&pid)copy(P.cita?`«${t}»\n\n${cita(BY[pid])}`:t,P.cita?'Copiado con la cita':'Texto copiado');ocultarBarra();return}
 if(act==='nota'){if(selEdit){const k=selEdit.k;ocultarBarra();notaHl(k)}else{const k=subrayar('am');if(k)notaHl(k)}}});

/* ---------- notas ---------- */
const nd=$('#nd');let ndCtx=null;
function abrirNota(ctx,titulo,q,texto,hc){ndCtx=ctx;$('#ndt').textContent=titulo;const qq=$('#ndq');qq.hidden=!q;qq.textContent=q||'';qq.style.setProperty('--hc',hc||'var(--gold)');
 $('#ndx').value=texto||'';$('#ndb').hidden=!texto;nd.returnValue='';nd.showModal();$('#ndx').focus()}
function notaArt(pid){const n=NOT()[pid];abrirNota({tipo:'art',pid},`Nota · ${lab(BY[pid])}`,'',n&&n.t)}
function notaHl(k){const h=SUB().find(x=>x.k===k);if(!h)return;abrirNota({tipo:'hl',k,pid:h.a},`Nota · ${lab(BY[h.a])}`,h.t,SUB().find(x=>x.k===k&&x.n)?.n,HC[h.c])}
nd.addEventListener('close',()=>{if(!ndCtx)return;const c=ndCtx;ndCtx=null;if(nd.returnValue==='ok')guardarNota(c,$('#ndx').value.trim())});
$('#ndb').addEventListener('click',()=>{const c=ndCtx;ndCtx=null;nd.close();guardarNota(c,'');toast('Nota eliminada')});
function guardarNota(c,t){
 if(c.tipo==='art'){const n=NOT();if(t)n[c.pid]={t:t.slice(0,20000),f:hoy()};else delete n[c.pid];setNOT(n)}
 else{const a=SUB();a.filter(x=>x.k===c.k).forEach((x,j)=>{delete x.n;if(j===0&&t)x.n=t.slice(0,20000)});setSUB(a)}
 repintar(c.pid);if(t)toast('Nota guardada');if($('#marcas').classList.contains('on'))listaMarcas()}

/* ---------- paneles: ajustes y mis marcas ---------- */
let panel=null,panelBtn=null;
function abrirPanel(el,btn){if(panel===el){cerrarPanel();return}cerrarPanel(true);closeToc();panel=el;panelBtn=btn;el.classList.add('on');$('#velo').classList.add('on');btn.setAttribute('aria-expanded','true');
 if(el.id==='marcas')listaMarcas();setTimeout(()=>el.querySelector('header .ib').focus(),reduce()?0:80)}
function cerrarPanel(sinFoco){if(!panel)return;panel.classList.remove('on');$('#velo').classList.remove('on');panelBtn.setAttribute('aria-expanded','false');if(!sinFoco)panelBtn.focus();panel=null}
$('#bAa').addEventListener('click',e=>abrirPanel($('#ajustes'),e.currentTarget));
$('#bMarcas').addEventListener('click',e=>abrirPanel($('#marcas'),e.currentTarget));
$$('[data-cerrar]').forEach(b=>b.addEventListener('click',()=>cerrarPanel()));
$$('[data-pref]').forEach(g=>g.addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b)return;P[g.dataset.pref]=b.dataset.v;guardarP();mantener(aplicar)}));
$('#pcita').addEventListener('change',e=>{P.cita=e.target.checked;guardarP()});
$$('[data-fs]').forEach(b=>b.addEventListener('click',()=>{const i=FS.indexOf(P.fs);P.fs=FS[Math.max(0,Math.min(FS.length-1,i+ +b.dataset.fs))];guardarP();mantener(aplicar)}));
/* al cambiar la tipografía o el modo se conserva el artículo que se está leyendo */
function mantener(fn){const a=vista==='texto'&&actual&&document.getElementById(actual),y=a?a.getBoundingClientRect().top:0;fn();if(a)scrollBy(0,a.getBoundingClientRect().top-y)}
let tabM='bm';
$('#marcas .tabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(!b)return;tabM=b.dataset.tab;$$('#marcas [data-tab]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));listaMarcas()});
function listaMarcas(){let h;
 if(tabM==='bm'){const a=BM().filter(k=>BY[k]).sort((x,y)=>IDX[x]-IDX[y]);
  h=a.length?`<ul class="lista">${a.map(k=>{const p=BY[k],t=p.p[0]||'';return `<li><div class="fila"><a href="#${k}">${esc(lab(p))}${p.tit?` · ${esc(p.tit)}`:''}</a><button class="x" type="button" data-qbm="${k}" aria-label="Quitar el marcador de ${esc(lab(p))}">Quitar</button></div><p>${esc(t.slice(0,140))}${t.length>140?'…':''}</p></li>`}).join('')}</ul>`:'<p class="vacio">Aún no tienes marcadores en esta norma. Usa el icono de marcador junto a cada artículo o la tecla <kbd>m</kbd>.</p>'}
 else{const vistos=new Set(),items=[],s=SUB();
  s.forEach(x=>{if(vistos.has(x.k))return;vistos.add(x.k);const n=s.find(y=>y.k===x.k&&y.n)?.n;items.push({o:IDX[x.a]*1e3+x.i,h:`<li style="--hc:${HC[x.c]||HC.am}"><div class="fila"><a href="#${x.a}">${esc(lab(BY[x.a]))}</a><button class="x" type="button" data-qhl="${esc(x.k)}">Quitar</button></div><q>${esc(x.t)}</q>${n?`<p>${esc(n)}</p>`:''}</li>`})});
  Object.entries(NOT()).forEach(([k,n])=>{if(BY[k]&&n&&n.t)items.push({o:IDX[k]*1e3-1,h:`<li><div class="fila"><a href="#${k}">${esc(lab(BY[k]))} · nota</a><button class="x" type="button" data-nota="${k}">Editar</button></div><p>${esc(n.t)}</p></li>`})});
  items.sort((a,b)=>a.o-b.o);
  h=items.length?`<ul class="lista">${items.map(i=>i.h).join('')}</ul>`:'<p class="vacio">Selecciona texto en cualquier artículo para subrayarlo en cuatro colores o añadirle una nota.</p>'}
 $('#mlist').innerHTML=h}
$('#mlist').addEventListener('click',e=>{if(e.target.closest('a[href^="#"]')){cerrarPanel(true);return}
 const q=e.target.closest('[data-qbm]');if(q){marcar(q.dataset.qbm);return}
 const r=e.target.closest('[data-qhl]');if(r){const k=r.dataset.qhl,h=SUB().find(x=>x.k===k);setSUB(SUB().filter(x=>x.k!==k));if(h)repintar(h.a);listaMarcas();toast('Subrayado quitado')}});

/* ---------- favorito: la misma lista que la biblioteca ---------- */
function favInit(){const b=$('#fav');b.hidden=false;
 const pint=()=>{const f=store.get('favs',[]),on=Array.isArray(f)&&f.includes(id);b.setAttribute('aria-pressed',String(on));b.querySelector('span').textContent=on?'En favoritos':'Guardar en favoritos';b.querySelector('svg').style.fill=on?'currentColor':'none'};pint();
 b.addEventListener('click',()=>{let f=store.get('favs',[]);f=Array.isArray(f)?f:[];const i=f.indexOf(id);if(i>-1)f.splice(i,1);else f.unshift(id);store.set('favs',f);pint();toast(i>-1?'Quitada de favoritos':'Guardada en favoritos')})}

/* ---------- búsqueda dentro del documento ---------- */
const ORDS=['primera','segunda','tercera','cuarta','quinta','sexta','septima','octava','novena'];
const DEC={decima:10,vigesima:20,trigesima:30,cuadragesima:40};
function ordN(s){s=norm(s).replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();const n=parseInt(s,10);if(n)return n;
 const esp={decima:10,undecima:11,duodecima:12,vigesima:20,trigesima:30};if(esp[s])return esp[s];
 s=s.replace(/^(decim|vigesim|trigesim|cuadragesim)o/,'$1a').replace(/^(decima|vigesima|trigesima|cuadragesima)(?=[a-z])/,'$1 ');
 const m=/^(decima|vigesima|trigesima|cuadragesima) (primer|segund|tercer|cuart|quint|sext|septim|octav|noven)[ao]$/.exec(s);
 if(m)return DEC[m[1]]+ORDS.findIndex(o=>o.startsWith(m[2]))+1;
 const i=ORDS.indexOf(s);return i>-1?i+1:0}
const ZQ=[['dt',/^(?:disp(?:osicion)?\.?\s*)?transitoria\s+(.+)$/],['dg',/^(?:disp(?:osicion)?\.?\s*)?general\s+(.+)$/],['dr',/^(?:disp(?:osicion)?\.?\s*)?reformatoria\s+(.+)$/],['dd',/^(?:disp(?:osicion)?\.?\s*)?derogatoria\s*(.*)$/],['df',/^(?:disp(?:osicion)?\.?\s*)?final\s*(.*)$/]];
/* «66», «art. 66», «transitoria quinta», «general 2», «régimen de transición 3», «derogatoria», «final» */
function directa(q){let m;
 if((m=/^(?:art(?:iculo|\.)?\s*)?(\d{1,4})$/.exec(q)))return BY['art-'+m[1]]?'art-'+m[1]:false;
 if((m=/^(?:regimen de )?transicion,?\s*(?:art\.?\s*)?(\d{1,2})$/.exec(q)))return BY['rt-'+m[1]]?'rt-'+m[1]:null;
 for(const [z,re] of ZQ){if((m=re.exec(q))){if(!m[1])return BY[z]?z:BY[z+'-1']?z+'-1':null;const n=ordN(m[1]);if(n&&BY[`${z}-${n}`])return `${z}-${n}`;if(n===1&&BY[z])return z}}
 return null}
$('#sf').addEventListener('submit',e=>{e.preventDefault();const raw=$('#q').value.trim();if(!raw){$('#res').innerHTML='';return}
 if(vista==='original'){buscarPdf(raw);return}
 const q=norm(raw).replace(/[«»"“”]/g,'').trim(),d=directa(q);
 if(d){go(d);$('#res').innerHTML='';return}
 if(d===false)return box(`No hay un artículo ${esc(q.replace(/\D/g,''))} en esta norma.`,[]);
 const terms=[...new Set(q.split(/[^a-z0-9ñ]+/).filter(w=>w.length>1))];if(!terms.length)return box('Escribe al menos una palabra de dos letras.',[]);
 const en=(p,w)=>norm(p.tit||'').includes(w),hits=ARTS.filter(p=>{const n=norm((p.tit||'')+' '+p.p.join(' '));return terms.every(w=>n.includes(w))});
 /* primero los artículos cuyo epígrafe contiene todos los términos */
 hits.sort((a,b)=>(terms.every(w=>en(a,w))?0:1)-(terms.every(w=>en(b,w))?0:1)||IDX[a.id]-IDX[b.id]);
 box(hits.length?`${hits.length} ${hits.length===1?'resultado':'resultados'} para «${esc(raw)}»${hits.length>100?'; se muestran los 100 primeros':''}`:`Sin resultados para «${esc(raw)}». Prueba con menos palabras.`,hits.slice(0,100),terms)});
function box(title,hits,terms){
 const snip=p=>{const t=p.p.join(' '),n=norm(t);let i=Math.max(0,n.indexOf(terms[0])-60);const s=(i?'…':'')+t.slice(i,i+170)+(t.length>i+170?'…':'');return deco(s,terms,0,s.length)};
 $('#res').innerHTML=`<div class="rbox"><h2><span>${title}</span><button class="btn ghost" type="button" data-close-res>Cerrar</button></h2>${hits.length?`<ol>${hits.map(p=>`<li><a href="#${p.id}" data-terms='${esc(JSON.stringify(terms))}'><b>${esc(lab(p))}${p.tit?` · ${esc(p.tit)}`:''}</b><span>${snip(p)}</span></a></li>`).join('')}</ol>`:''}</div>`}

/* ---------- índice en pantallas pequeñas ---------- */
function closeToc(){if(toc$.classList.contains('open')){toc$.classList.remove('open');$('#ib').setAttribute('aria-expanded','false');if(!panel)$('#velo').classList.remove('on')}}
$('#ib').addEventListener('click',()=>{const o=toc$.classList.toggle('open');$('#ib').setAttribute('aria-expanded',o);$('#velo').classList.toggle('on',o);
 if(o){const c=toc$.querySelector('[aria-current=true]');(c||toc$.querySelector('a')).focus({preventScroll:true});c?.scrollIntoView({block:'center'})}});
$('#tx').addEventListener('click',()=>{closeToc();$('#ib').focus()});
$('#velo').addEventListener('click',()=>{cerrarPanel();closeToc()});

/* ---------- concentración y pantalla completa ---------- */
function foco(on){mantener(()=>root.classList.toggle('foco',on));$('#bFoco').setAttribute('aria-pressed',String(on));
 if(on){closeToc();cerrarPanel(true);toast('Modo concentración. Esc para salir');quieto()}else root.classList.remove('quieto')}
let qt;function quieto(){root.classList.remove('quieto');clearTimeout(qt);if(root.classList.contains('foco'))qt=setTimeout(()=>root.classList.add('quieto'),2500)}
addEventListener('pointermove',()=>{if(root.classList.contains('foco')&&root.classList.contains('quieto'))quieto()},{passive:true});
$('#bFoco').addEventListener('click',()=>foco(!root.classList.contains('foco')));
$('#fSalir').addEventListener('click',()=>{foco(false);$('#bFoco').focus()});
if(document.fullscreenEnabled||document.webkitFullscreenEnabled){const b=$('#bPant');b.hidden=false;
 b.addEventListener('click',()=>{if(document.fullscreenElement||document.webkitFullscreenElement)(document.exitFullscreen||document.webkitExitFullscreen).call(document);else(root.requestFullscreen||root.webkitRequestFullscreen).call(root)});
 const sync=()=>{const on=!!(document.fullscreenElement||document.webkitFullscreenElement);b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',on?'Salir de pantalla completa':'Pantalla completa')};
 document.addEventListener('fullscreenchange',sync);document.addEventListener('webkitfullscreenchange',sync)}

/* ---------- teclado ---------- */
document.addEventListener('keydown',e=>{
 const escr=e.target.closest&&e.target.closest('input,textarea,select,[contenteditable],dialog');
 if(e.key==='Escape'){if(!menu$.hidden){cerrarMenu(true);return}if(sel$.classList.contains('on')){ocultarBarra();return}if(panel){cerrarPanel();return}
  if(toc$.classList.contains('open')){closeToc();$('#ib').focus();return}if(root.classList.contains('foco')){foco(false);return}if(!escr&&$('#res').innerHTML){$('#res').innerHTML='';return}return}
 if(escr||e.ctrlKey||e.metaKey||e.altKey)return;
 if(e.key==='/'){e.preventDefault();$('#q').focus();$('#q').select()}
 else if(e.key===']'){e.preventDefault();paso(1)}else if(e.key==='['){e.preventDefault();paso(-1)}
 else if(e.key==='m'&&vista==='texto'&&actual)marcar(actual);
 else if(e.key==='c')foco(!root.classList.contains('foco'));
 else if(e.key==='i'&&vista==='texto'){if(getComputedStyle(toc$).position==='fixed')$('#ib').click();else(toc$.querySelector('[aria-current=true]')||toc$.querySelector('a'))?.focus()}
});

/* ---------- continuar leyendo, migas y progreso ---------- */
function restore(){
 const h=decodeURIComponent(location.hash.slice(1));
 if(h&&(BY[h]||HS[h])){const el=document.getElementById(h),put=()=>el.scrollIntoView({block:'start',behavior:'instant'});put();requestAnimationFrame(()=>requestAnimationFrame(put));
  let moved=false;['wheel','touchmove','keydown','pointerdown'].forEach(t=>addEventListener(t,()=>moved=true,{once:true,passive:true}));
  document.fonts&&document.fonts.ready.then(()=>{if(!moved)requestAnimationFrame(put)});return}
 const s=mio('lectura')[id],pg=mio('lecturapag')[id];
 let txt='',val='';
 if(s&&BY[s]&&s!==ARTS[0].id){txt=`Continúa donde lo dejaste: <b>${esc(lab(BY[s]))}</b>`;val=s}
 else if(Number.isInteger(pg)&&pg>1&&ORIG){txt=`Continúa en el original: <b>página ${pg}</b>`;val='p'+pg}
 if(!val)return;
 const c=document.createElement('div');c.className='cont';c.id='cont';c.innerHTML=`<span>${txt}</span><button class="btn" type="button" data-cont="${val}">Continuar</button><button class="btn ghost" type="button" data-cont-x>Desde el inicio</button>`;$('.head .in').append(c)}
const PH={};
function marcarActual(pid){if(pid===actual||!BY[pid])return;document.getElementById(actual)?.classList.remove('actual');actual=pid;document.getElementById(pid)?.classList.add('actual');
 toc$.querySelector('[aria-current]')?.removeAttribute('aria-current');const hs=HEAD[pid]||[],ta=hs.length?abrirRuta(hs[hs.length-1]):null;
 if(ta){ta.setAttribute('aria-current','true');if(getComputedStyle(toc$).position==='sticky'){const r=ta.getBoundingClientRect(),tr=toc$.getBoundingClientRect();if(r.top<tr.top+40||r.bottom>tr.bottom-20)toc$.scrollTop+=r.top-tr.top-tr.height/3}}
 const migas=hs.slice(-2).map(h=>(PH[h]=PH[h]||PARTES.find(x=>x.id===h)).rotulo).join(' · ');
 $('#loc').innerHTML=`<b>${esc(lab(BY[pid]))}</b>${migas?` · ${esc(migas)}`:''}`;
 clearTimeout(marcarActual.t);marcarActual.t=setTimeout(()=>{const o=mio('lectura');o[id]=pid;store.set('lectura',o)},700)}
/* el artículo actual es el primero visible bajo las barras fijas; el margen se rehace si cambia su altura */
let ioArt=null;
function observar(){if(!('IntersectionObserver' in window))return;ioArt?.disconnect();const vis=new Set();
 ioArt=new IntersectionObserver(es=>{es.forEach(e=>e.isIntersecting?vis.add(e.target):vis.delete(e.target));if(vista!=='texto')return;
  let top=null,y=1e9;vis.forEach(el=>{const r=el.getBoundingClientRect().top;if(r<y){y=r;top=el}});if(top)marcarActual(top.id)},{rootMargin:`-${ALTO}px 0px -50% 0px`});
 $$('.art').forEach(a=>ioArt.observe(a))}
function watch(){
 if(!('IntersectionObserver' in window))return;observar();
 /* la cabecera muestra el título de la norma cuando el encabezado sale de la vista */
 new IntersectionObserver(([e])=>$('#top').classList.toggle('con-doc',!e.isIntersecting),{rootMargin:'-60px 0px 0px 0px'}).observe($('#tit'));
}
/* barra de progreso: una escritura por fotograma y solo transform */
function prog(){const ln=$('.prog .ln');let pend=false;
 const upd=()=>{pend=false;const h=root.scrollHeight-innerHeight;ln.style.setProperty('--p',h>0?Math.min(1,scrollY/h).toFixed(4):0)};
 addEventListener('scroll',()=>{if(!pend){pend=true;requestAnimationFrame(upd)}},{passive:true});upd()}

/* ---------- vista «Original»: PDF.js cargado a demanda ---------- */
let pdf=null,pdfjs=null,carga=null,pagAct=1,zoom=1,base=null,pgs=[],ioPinta=null,ioVis=null,busq=null,textos=null;
const pintadas=new Map();
$$('[data-vista]').forEach(b=>b.addEventListener('click',()=>setVista(b.dataset.vista)));
let yTexto=0;
function setVista(v,inicial){if((v===vista&&!inicial)||(v==='original'&&!ORIG))return;
 if(vista==='texto'&&!inicial)yTexto=scrollY;
 vista=v;root.classList.toggle('v-orig',v==='original');$$('[data-vista]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.vista===v)));
 $('#texto').hidden=v!=='texto';$('#pdfv').hidden=v!=='original';
 ocultarBarra();cerrarMenu();closeToc();$('#res').innerHTML='';$('#cont')?.remove();
 $('#q').placeholder=v==='texto'?(matchMedia('(max-width:720px)').matches?'Art. 66 o palabras':'Artículo o palabras: 66, transitoria 5, debido proceso'):'Buscar palabras en el documento original';
 $('#q').setAttribute('aria-label',v==='texto'?'Buscar en este documento por número de artículo o por palabras':'Buscar palabras en el documento original');
 $('#gPrev').setAttribute('aria-label',v==='texto'?'Parte anterior':'Página anterior');$('#gNext').setAttribute('aria-label',v==='texto'?'Parte siguiente':'Página siguiente');
 if(v==='original'){history.replaceState(null,'',`?n=${id}&vista=original#pagina-${pagAct}`);abrirPdf(inicial)}
 else{history.replaceState(null,'',`?n=${id}${actual?'#'+actual:''}`);const el=actual&&document.getElementById(actual);
  if(el){el.scrollIntoView({block:'start',behavior:'instant'});const p=BY[actual];$('#loc').innerHTML=`<b>${esc(lab(p))}</b>`;actual=null;marcarActual(p.id)}else scrollTo(0,yTexto)}
}
function pdfFallo(m){$('#pages').innerHTML=`<p class="pmsg">${esc(m)} <a href="${esc(ORIG)}" download>Descargar el PDF</a>.</p>`}
function cargarPdf(){if(!carga)carga=(async()=>{
  try{pdfjs=await import(new URL('js/vendor/pdfjs/pdf.min.js',location.href).href)}catch(e){pdfFallo('No se pudo cargar el visor de PDF en este navegador.');carga=null;throw e}
  pdfjs.GlobalWorkerOptions.workerSrc=new URL('js/vendor/pdfjs/pdf.worker.min.js',location.href).href;
  try{pdf=await pdfjs.getDocument({url:ORIG,isEvalSupported:false,enableXfa:false,standardFontDataUrl:new URL('js/vendor/pdfjs/standard_fonts/',location.href).href}).promise}
  catch(e){pdfFallo('No se pudo abrir el documento original.');carga=null;throw e}
  $('#pgn').textContent=pdf.numPages;$('#pgi').setAttribute('aria-label',`Número de página, de 1 a ${pdf.numPages}`);
  base=(await pdf.getPage(1)).getViewport({scale:1});maquetar()})();return carga}
async function abrirPdf(inicial){
 const pd=inicial&&decodeURIComponent(location.hash.slice(1)).match(/^pagina-(\d+)$/),ini=pd?+pd[1]:pdf?pagAct:(mio('lecturapag')[id]||1);
 try{await cargarPdf()}catch(e){return}
 irPagina(ini)}
/* páginas vacías del tamaño correcto; solo se pintan las cercanas a la vista y se liberan las lejanas */
const anchoUtil=()=>Math.min($('#pscroll').clientWidth,1000);
function maquetar(){
 const w=Math.round(anchoUtil()*zoom),h=Math.round(base.height*w/base.width);
 const zp=Math.round(zoom*100)+' %';$('#zv').textContent=zp;$('#zv').setAttribute('aria-label',`Zoom ${zp}. Ajustar al ancho`);
 if(!pgs.length){let s='';for(let i=1;i<=pdf.numPages;i++)s+=`<div class="pg" id="pagina-${i}" data-p="${i}" role="img" aria-label="Página ${i} de ${pdf.numPages}"><span class="n" aria-hidden="true">${i}</span></div>`;$('#pages').innerHTML=s;pgs=$$('#pages .pg')}
 /* al cambiar el zoom, la imagen anterior se estira mientras se pinta la nueva: nunca queda una página en blanco */
 pintadas.forEach(t=>{try{t.cancel?.()}catch(_){}});pintadas.clear();
 pgs.forEach(el=>{el.style.width=w+'px';el.style.height=h+'px';el.style.setProperty('--scale-factor',w/base.width)});
 ioPinta?.disconnect();ioVis?.disconnect();
 ioPinta=new IntersectionObserver(es=>es.forEach(e=>{const n=+e.target.dataset.p;if(e.isIntersecting)pintar(n);else despintar(n)}),{rootMargin:'120% 0px'});
 ioVis=new IntersectionObserver(es=>{if(vista!=='original')return;const e=es.filter(x=>x.isIntersecting).sort((a,b)=>b.intersectionRatio-a.intersectionRatio)[0];if(!e)return;
  const n=+e.target.dataset.p;if(n===pagAct)return;pagAct=n;$('#pgi').value=n;$('#loc').innerHTML=`<b>Página ${n}</b> de ${pdf.numPages} · documento original`;
  history.replaceState(null,'',`?n=${id}&vista=original#pagina-${n}`);clearTimeout(ioVis.t);ioVis.t=setTimeout(()=>{const o=mio('lecturapag');o[id]=n;store.set('lecturapag',o)},700)},{threshold:[.3,.6]});
 pgs.forEach(el=>{ioPinta.observe(el);ioVis.observe(el)});
}
async function pintar(n){if(pintadas.has(n))return;const el=pgs[n-1],tarea={cancel:null};pintadas.set(n,tarea);
 try{const page=await pdf.getPage(n);if(pintadas.get(n)!==tarea)return;
  const vp1=page.getViewport({scale:1}),css=parseFloat(el.style.width)/vp1.width;
  /* resolución: la densidad real de la pantalla (hasta 3 en el celular) con un tope de memoria por página */
  const cel=movil.matches,tope=cel?6e6:16e6;let dpr=Math.min(cel?3:2,devicePixelRatio||1);const mp=vp1.width*vp1.height*(css*dpr)**2;if(mp>tope)dpr*=Math.sqrt(tope/mp);
  const vp=page.getViewport({scale:css*dpr}),cv=document.createElement('canvas');cv.width=Math.floor(vp.width);cv.height=Math.floor(vp.height);
  const rt=page.render({canvasContext:cv.getContext('2d',{alpha:false}),viewport:vp});tarea.cancel=()=>rt.cancel();
  await rt.promise;if(pintadas.get(n)!==tarea)return;el.querySelector('canvas')?.remove();el.prepend(cv);
  const tl=document.createElement('div');tl.className='textLayer';el.style.setProperty('--scale-factor',css);
  const capa=new pdfjs.TextLayer({textContentSource:page.streamTextContent(),container:tl,viewport:page.getViewport({scale:css})});tarea.cancel=()=>capa.cancel();
  await capa.render();if(pintadas.get(n)!==tarea)return;el.querySelector('.textLayer')?.remove();el.append(tl);if(busq)resaltarPdf(n);
 }catch(e){if(pintadas.get(n)===tarea)pintadas.delete(n)}}
function despintar(n){const t=pintadas.get(n);if(t){try{t.cancel?.()}catch(_){}pintadas.delete(n)}const el=pgs[n-1];el.querySelector('canvas')?.remove();el.querySelector('.textLayer')?.remove()}
function irPagina(n,suave){if(vista!=='original'){setVista('original');cargarPdf().then(()=>irPagina(n,suave),()=>{});return}
 if(!pdf){cargarPdf().then(()=>irPagina(n,suave),()=>{});return}
 n=Math.max(1,Math.min(pdf.numPages,n|0||1));pagAct=n;$('#pgi').value=n;$('#loc').innerHTML=`<b>Página ${n}</b> de ${pdf.numPages} · documento original`;
 salto();pgs[n-1].scrollIntoView({block:'start',behavior:suave&&!reduce()?'smooth':'instant'});
 history.replaceState(null,'',`?n=${id}&vista=original#pagina-${n}`)}
$('#pPrev').addEventListener('click',()=>irPagina(pagAct-1));$('#pNext').addEventListener('click',()=>irPagina(pagAct+1));
$('#pgi').addEventListener('change',e=>irPagina(+e.target.value));
const ZS=[.5,.67,.8,.9,1,1.15,1.3,1.5,1.75,2,2.5,3];
/* zoom con un punto fijo: lo que está bajo los dedos (o en el centro de la pantalla) se queda en su sitio */
function setZoom(z,fx=innerWidth/2,fy=innerHeight*.4,forzar){if(!pdf)return;z=Math.max(ZS[0],Math.min(ZS[ZS.length-1],Math.round(z*100)/100));if(z===zoom&&!forzar)return;
 const el=document.elementFromPoint(fx,fy)?.closest('.pg')||pgs[pagAct-1],r=el.getBoundingClientRect(),rx=(fx-r.left)/r.width,ry=(fy-r.top)/r.height;
 zoom=z;salto();maquetar();
 const r2=el.getBoundingClientRect(),sc=$('#pscroll');scrollBy(0,r2.top+ry*r2.height-fy);sc.scrollLeft+=r2.left+rx*r2.width-fx}
$('#zMas').addEventListener('click',()=>setZoom(ZS.find(z=>z>zoom+.001)||zoom));
$('#zMenos').addEventListener('click',()=>setZoom([...ZS].reverse().find(z=>z<zoom-.001)||zoom));
$('#zAj').addEventListener('click',()=>setZoom(1));$('#zv').addEventListener('click',()=>setZoom(1));
let rz;addEventListener('resize',()=>{if(!pdf||vista!=='original')return;clearTimeout(rz);rz=setTimeout(()=>{if(Math.abs(anchoUtil()*zoom-parseFloat(pgs[0].style.width))>4)setZoom(zoom,undefined,undefined,true)},250)});
/* «Leer como texto»: lleva a la última parte que empieza en esta página o antes */
$('#aTexto').addEventListener('click',()=>{let best=null;for(const p of ARTS){if(p.pag&&p.pag<=pagAct)best=p;else if(p.pag>pagAct)break}
 if(!best){toast('Esta página está antes del articulado');best=ARTS[0]}go(best.id)});
/* búsqueda en el original: el texto de cada página se extrae una vez y se listan las páginas con coincidencias */
async function buscarPdf(raw){try{await cargarPdf()}catch(e){return}
 const terms=[...new Set(norm(raw).split(/[^a-z0-9ñ]+/).filter(w=>w.length>1))];if(!terms.length)return;
 $('#res').innerHTML=`<div class="rbox"><h2><span>Buscando en ${pdf.numPages} páginas…</span></h2></div>`;
 if(!textos){const t=[];for(let i=1;i<=pdf.numPages;i++){const tc=await(await pdf.getPage(i)).getTextContent();t.push(tc.items.map(x=>x.str+(x.hasEOL?' ':'')).join('').replace(/\s+/g,' '))}textos=t}
 const hits=[];textos.forEach((t,i)=>{const n=norm(t);if(terms.every(w=>n.includes(w))){const j=Math.max(0,n.indexOf(terms[0])-50),s=t.slice(j,j+150);hits.push({p:i+1,s})}});
 busq=terms;pintadas.forEach((_,k)=>resaltarPdf(k));
 $('#res').innerHTML=`<div class="rbox"><h2><span>${hits.length?`«${esc(raw)}» aparece en ${hits.length} ${hits.length===1?'página':'páginas'} del original`:`Sin resultados para «${esc(raw)}» en el original.`}</span><button class="btn ghost" type="button" data-close-res>Cerrar</button></h2>${hits.length?`<ol>${hits.map(h=>`<li><button type="button" data-rpag="${h.p}"><b>Página ${h.p}</b><span>…${deco(h.s,terms,0,h.s.length)}…</span></button></li>`).join('')}</ol>`:''}</div>`}
function resaltarPdf(n){const tl=pgs[n-1]?.querySelector('.textLayer');if(!tl)return;tl.querySelectorAll('span').forEach(s=>{const t=norm(s.textContent);s.classList.toggle('hit',!!busq&&busq.some(w=>t.includes(w)))})}

/* ---------- celular: gestos en el original y barras que se esconden al leer ---------- */
{const psc=$('#pscroll'),pages=$('#pages');let g=null,tap=null,tapT=0,tapX=0,tapY=0,unoT;
 psc.addEventListener('touchstart',e=>{if(!pdf)return;
  if(e.touches.length===2){clearTimeout(unoT);tap=null;const [a,b]=e.touches,x=(a.clientX+b.clientX)/2,y=(a.clientY+b.clientY)/2,r=pages.getBoundingClientRect();
   g={d:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)||1,x,y,s:1};pages.style.transformOrigin=`${x-r.left}px ${y-r.top}px`;pages.style.willChange='transform'}
  else if(e.touches.length===1){const t=e.touches[0];tap={x:t.clientX,y:t.clientY,t:performance.now()}}},{passive:true});
 /* pellizcar: mientras dura el gesto solo se escala la imagen (compositor); al soltar se vuelve a pintar nítida */
 psc.addEventListener('touchmove',e=>{if(tap){const t=e.touches[0];if(Math.hypot(t.clientX-tap.x,t.clientY-tap.y)>10)tap=null}
  if(!g||e.touches.length!==2)return;e.preventDefault();const [a,b]=e.touches;
  g.s=Math.max(ZS[0]/zoom,Math.min(ZS[ZS.length-1]/zoom,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)/g.d));pages.style.transform=`scale(${g.s})`},{passive:false});
 const fin=()=>{if(!g)return;const x=g;g=null;pages.style.transform='';pages.style.willChange='';if(Math.abs(x.s-1)>.03)setZoom(zoom*x.s,x.x,x.y)};
 psc.addEventListener('touchend',e=>{if(g&&e.touches.length<2){fin();return}
  if(!tap||e.touches.length)return;const t=tap;tap=null;if(performance.now()-t.t>350)return;
  const now=performance.now();
  /* doble toque: alterna entre el ancho de la pantalla y el doble; un toque: muestra u oculta las barras */
  if(now-tapT<320&&Math.hypot(t.x-tapX,t.y-tapY)<40){clearTimeout(unoT);tapT=0;setZoom(zoom>1.05?1:2,t.x,t.y);return}
  tapT=now;tapX=t.x;tapY=t.y;clearTimeout(unoT);unoT=setTimeout(()=>{if(movil.matches&&getSelection().isCollapsed)barras(root.classList.contains('sin-barras'))},330)});
 psc.addEventListener('touchcancel',fin);
 /* Safari en iPhone: sin esto, pellizcar ampliaría toda la página en vez del documento */
 psc.addEventListener('gesturestart',e=>e.preventDefault());}
let yAnt=scrollY,pendB=false,quietoHasta=0;
function salto(){quietoHasta=performance.now()+400}
function barras(v){root.classList.toggle('sin-barras',!v)}
addEventListener('scroll',()=>{if(pendB)return;pendB=true;requestAnimationFrame(()=>{pendB=false;const y=scrollY,dy=y-yAnt;yAnt=y;
 if(!movil.matches||performance.now()<quietoHasta||panel||toc$.classList.contains('open')||root.classList.contains('foco')||nd.open)return;
 if(y<160||dy<-10)barras(true);else if(dy>10&&!sel$.classList.contains('on'))barras(false)})},{passive:true});
$('.bar').addEventListener('focusin',()=>barras(true));
movil.addEventListener?.('change',()=>{if(!movil.matches)barras(true)});
if(movil.matches)$('#q').placeholder='Art. 66 o palabras';
}

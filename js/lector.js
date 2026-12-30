/* Lex Studium · lector de normas (lector.html?n=<id>[&vista=original]).
   Dos vistas: «Texto», por artículos, desde biblioteca/textos/<id>.json, y «Original», el PDF de biblioteca/originales
   pintado con PDF.js (js/vendor/pdfjs, cargado solo al abrir esa vista).
   Lo personal se guarda solo en este navegador (localStorage, prefijo lexv2.): lectura {norma: parte}, lecturapag {norma: página},
   lectorpref, marcadores {norma: [parte]}, subrayados {norma: [tramo]}, notasart {norma: {parte: {t,f}}} y favs [norma].
   Mi espacio (index.html) muestra, exporta e importa las mismas claves. */
import {$,$$,esc,norm,obj,hoy,fechaES,fechaLarga,toast,enReposo,store,sinConexion,copiaDe,guardadoEn} from './nucleo/util.js';
sinConexion();
import {cuerpo,lab,corto,enCita} from './nucleo/etiquetas.js';
import {PRINCIPAL} from './nucleo/datos.js';
const root=document.documentElement;
if(store.get('motion','')==='reduce')root.dataset.motion='reduce';
const reduce=()=>matchMedia('(prefers-reduced-motion: reduce)').matches||root.dataset.motion==='reduce';
const ic=n=>`<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const movil=matchMedia('(max-width:720px)');

const Q=new URLSearchParams(location.search),id=Q.get('n')||'n1',PRIN=PRINCIPAL.has(id);
/* con compilación aprobada (PRINCIPAL) se abre la compilación salvo ?ed=fuente; en las demás normas, solo con ?ed=lex */
const ED=Q.get('ed')==='lex'||(PRIN&&Q.get('ed')!=='fuente');
const valido=ED?/^(n\d{1,3}|t-[a-z0-9]{2,12})$/.test(id):/^n\d{1,3}$/.test(id);
/* ?ed=lex: compilación no oficial de Lex Studium (biblioteca/compilaciones/<id>). Su texto no es el del facsímil, así que
   la lectura, los marcadores, los subrayados y las notas se guardan aparte, con la clave «<id>@lex» */
const CLAVE=ED?`${id}@lex`:id,QS=`?n=${id}${ED?(PRIN?'':'&ed=lex'):(PRIN?'&ed=fuente':'')}`;
$('#volver').href=valido&&/^n/.test(id)?`./#ficha-${id}`:'./';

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
let D,PARTES=[],ARTS=[],BY={},HEAD={},HS={},IDX={},ORIG='',ORIGQ='Buscar palabras en el documento original';
/* la verificación (estado de vigencia) se pide a la vez que el texto y se pinta con él: si llegara después, empujaría el texto hacia abajo */
let verP=null;
const VER=valido?fetch('biblioteca/verificacion.json').then(r=>{if(!r.ok)return null;copiaDe(guardadoEn(r));return r.json()}).catch(()=>null).then(v=>(verP={v},v)):null;
/* carga progresiva: las normas extensas (el COIP pesa 770 kB) se leen mientras llegan, y su primer bloque se pinta en cuanto
   está completo, con la cabecera, los avisos y el estado de la norma. El lector completo (índice, búsqueda, enlaces a
   artículos, anotaciones, continuar la lectura) arranca con el texto entero; hasta entonces ese bloque se lee pero no responde
   a toques ni selecciones, y una búsqueda escrita se hace al terminar. Con un enlace a un artículo (#art-…) o la vista del
   original, se espera al texto entero, como antes. */
let completo=false,provisional=false,guardado=null,busquedaPendiente=false;
const RUTA=ED?`biblioteca/compilaciones/${id}/texto.json`:`biblioteca/textos/${id}.json`,RED='red';
const PROGRESIVA=!location.hash&&new URLSearchParams(location.search).get('vista')!=='original';
(valido?Promise.all([fetch(RUTA).then(r=>{if(!r.ok)throw 0;guardado=guardadoEn(r);copiaDe(guardado);return leerPorPartes(r,PROGRESIVA?parcial:null)},()=>{throw RED}),VER]):Promise.reject(0))
 .then(([d,v])=>init(d,v)).catch(e=>{if(completo)throw e;const red=e===RED||e instanceof TypeError;
  fail(red?'No se pudo descargar el texto: no hay conexión o la descarga se interrumpió.':'Esta norma todavía no tiene su texto en el lector. Puedes abrir el documento original desde su ficha.',red)});

/* lee el JSON del texto a medida que llega. Mientras alAvanzar(cabecera, partes) no devuelva true, recibe la cabecera (todo
   lo anterior a «partes») y las partes ya completas. El resultado es siempre JSON.parse del archivo entero: lo leído por
   partes solo sirve para pintar antes, y cualquier fallo de esa lectura anticipada la abandona sin afectar al texto. */
async function leerPorPartes(r,alAvanzar){
 if(!alAvanzar||!r.body||!window.TextDecoder)return r.json();
 const lec=r.body.getReader(),dec=new TextDecoder(),partes=[];
 let txt='',i=0,prof=0,cad=false,bs=false,ini=-1,cab=null,en=false;
 const leer=()=>{for(const n=txt.length;i<n;i++){const c=txt.charCodeAt(i);
   if(cad){if(bs)bs=false;else if(c===92)bs=true;else if(c===34)cad=false;continue}
   if(c===34){cad=true;continue}
   if(c===123||c===91){prof++;
    if(en){if(prof===3&&c===123)ini=i}
    else if(prof===2&&c===91&&/"partes"\s*:\s*$/.test(txt.slice(Math.max(0,i-16),i))){en=true;cab=JSON.parse(txt.slice(0,txt.lastIndexOf('"partes"',i)).replace(/,\s*$/,'')+'}')}}
   else if(c===125||c===93){if(en&&prof===3&&c===125&&ini>=0){partes.push(JSON.parse(txt.slice(ini,i+1)));ini=-1}else if(en&&prof===2&&c===93)return true;prof--}}
  return false};
 for(;;){const {done,value}=await lec.read();if(done)break;txt+=dec.decode(value,{stream:true});
  if(alAvanzar)try{if(leer()||(cab&&alAvanzar(cab,partes)))alAvanzar=null}catch(e){alAvanzar=null}}
 return JSON.parse(txt+dec.decode())}
/* primer bloque provisional: el mismo marcado que tendrá al terminar (por eso no se pinta si una de sus partes lleva una nota
   al pie del original, que va al final del archivo) */
function parcial(cab,partes){
 if(completo||provisional||!verP)return false;
 const k=partes.findIndex(p=>p.pie&&p.pie.length),listas=k<0?partes:partes.slice(0,k);
 if(listas.length<BLQ)return k>=0;
 const d={...cab,partes:listas.slice(0,BLQ),notas_pie:{},notas_anexo:{}};
 cabecera(d);estado(verP.v);favInit();
 D=d;PARTES=d.partes;nBloques=1;hechos=0;const arts=PARTES.filter(p=>p.tipo==='art');arts.forEach(p=>{BY[p.id]=p});const h=bloque(0,anot());arts.forEach(p=>{delete BY[p.id]});D=undefined;PARTES=[];nBloques=0;
 const t=$('#texto');t.innerHTML=h+'<p class="msg carga" role="status">Cargando el resto del texto…</p>';t.inert=true;t.setAttribute('aria-busy','true');
 provisional=true;root.classList.add('parcial');avisoCopia();return true}
/* mientras llega el resto, las barras solo dejan buscar (la búsqueda se hace al terminar): el índice, las marcas, los ajustes
   y el paso de una parte a otra necesitan el texto completo */
for(const el of [$('.bar'),$('#prog')])el.addEventListener('click',e=>{const b=e.target.closest('button');if(!completo&&provisional&&b&&b.id!=='gBus'){e.preventDefault();e.stopImmediatePropagation();toast('Un momento: se está cargando el texto completo')}},true);

/* «Volver a intentarlo» y «Cargar la versión actual» recargan la página (un enlace a la misma dirección con #art-… no recargaría) */
document.addEventListener('click',e=>{if(e.target.closest('[data-actualizar]')){e.preventDefault();location.reload()}});
function fail(m,red){root.classList.add('fallo');const t=$('#texto');t.inert=false;t.removeAttribute('aria-busy');if(!provisional)$('#tit').textContent='Texto no disponible';
 t.innerHTML=`<p class="msg">${esc(m)} ${red?`<a href="${esc(location.href)}" data-actualizar>Volver a intentarlo</a> · `:''}<a href="./">Volver a la biblioteca</a>.</p>`;$('#toc').hidden=true;$('.bar').hidden=true;$('#prog').hidden=true;listo()}

/* copia guardada (sin conexión o sin respuesta de la red): de qué fecha es el texto que se lee y, al volver la red, si hay una
   versión publicada distinta. Se compara la huella (ETag) de la copia con la del archivo publicado, con una petición HEAD que
   no descarga el texto; si no se puede comparar, se ofrece cargar la versión actual. */
function avisoCopia(){const a=$('#copia');if(!guardado||!a)return;const f=fechaLarga(guardado);
 const pinta=()=>{
  if(!navigator.onLine){a.innerHTML=`<b>Copia guardada en este dispositivo el ${f}.</b> Sin conexión no se puede comprobar si el texto o su estado cambiaron después; al volver la red podrás cargar la versión actual.`;a.hidden=false;return}
  a.innerHTML=`<b>Copia guardada en este dispositivo el ${f}.</b> Puede no incluir cambios posteriores. <a href="${esc(location.href)}" data-actualizar>Cargar la versión actual</a>`;a.hidden=false;
  Promise.all([window.caches?caches.match(new URL(RUTA,location.href).href):null,fetch(RUTA,{method:'HEAD',cache:'no-store'})]).then(([c,h])=>{
   const e1=c&&c.headers.get('etag'),e2=h.ok&&h.headers.get('etag');if(!e1||!e2)return;
   if(e1===e2)a.innerHTML=`Ya hay conexión: la copia guardada el ${f} coincide con el texto publicado.`;
   else a.innerHTML=`<b>Hay una versión más reciente de este texto.</b> La que lees es la copia guardada el ${f}. <a href="${esc(location.href)}" data-actualizar>Cargar la versión actual</a>`}).catch(()=>{})};
 pinta();addEventListener('online',pinta);addEventListener('offline',pinta)}
function listo(){requestAnimationFrame(()=>root.classList.add('listo'))}

/* ---------- etiquetas: las de js/nucleo/etiquetas.js; aquí solo el formato de los encabezados ---------- */
const may=s=>s&&s===s.toUpperCase()&&/[A-ZÁÉÍÓÚÑ]{3}/.test(s);
const nombreH=p=>p.nombre?(may(p.nombre)?`<span class="may">${esc(p.nombre.toLowerCase())}</span>`:esc(p.nombre)):'';

function init(d,ver){
 completo=true;const tx=$('#texto');tx.inert=false;tx.removeAttribute('aria-busy');root.classList.remove('parcial');
 D=d;PARTES=d.partes;ARTS=PARTES.filter(p=>p.tipo==='art');ARTS.forEach((p,i)=>{BY[p.id]=p;IDX[p.id]=i});
 if(!provisional)cabecera(d);
 /* tras el bloque provisional se pintan dos bloques: si ya se había bajado hasta el final del primero, la página no se acorta */
 indexar();render(Math.max(BLK[decodeURIComponent(location.hash.slice(1))]||0,provisional?1:0));toc();if(!provisional)favInit();estado(ver);watch();prog();
 if(new URLSearchParams(location.search).get('vista')==='original'&&ORIG)setVista('original',true);else restore();
 if(!provisional)avisoCopia();
 listo();resto();
 if(busquedaPendiente){busquedaPendiente=false;$('#sf').dispatchEvent(new Event('submit',{cancelable:true}))}
}
/* cabecera: título, procedencia y avisos; solo usa lo que el archivo trae antes de las partes */
function cabecera(d){
 ORIG=d.fuente.original||'';ORIGQ=d.fuente.original_corto?`Buscar en la ${d.fuente.original_corto}${movil.matches?'':' (sin reformas)'}`:'Buscar palabras en el documento original';
 document.title=`${d.titulo} · ${f0(d)?'Compilación no oficial':'Lector'} · Lex Studium`;
 $('#tit').textContent=d.titulo;$('#doc').textContent=d.titulo;
 const f=d.fuente;
 $('#chip').textContent=f.tipo==='compilacion'?'Compilación no oficial de Lex Studium':PRIN?'Fuente documental histórica':f.tipo==='facsimil'?'Facsímil del Registro Oficial':'Edición oficial';$('#chip').hidden=false;
 if(f.tipo==='compilacion')compilacion(d);else $('#src').innerHTML=`Fuente del texto: ${esc(f.editor)} (<a href="${esc(f.documento)}" target="_blank" rel="noopener">documento en el portal oficial</a>). ${esc(f.publicacion)}. ${esc(f.corte)}.${ORIG?` <a href="${QS}&amp;vista=original" data-vista-link>Ver el original página a página</a>.`:''}${f.compilacion?` <a href="?n=${id}${PRIN?'':'&amp;ed=lex'}">${PRIN?'Volver a la compilación actualizada (no oficial) de Lex Studium, vista principal':'Consultar la compilación actualizada (no oficial) de Lex Studium'}</a>.`:''}`;
 if(f.aviso&&f.tipo!=='compilacion'){$('#aviso').innerHTML=`<b>${PRIN?`Fuente documental: texto histórico de ${esc(f.editor)}, no actualizado.`:'Texto no actualizado.'}</b> ${esc(f.aviso)}`;$('#aviso').hidden=false}
 if(ORIG){$('#pDesc').href=ORIG;if(f.tipo==='compilacion'){const t=`Descargar el PDF de la ${f.original_desc||'edición oficial'}`;$('#pDesc').setAttribute('aria-label',t);$('#pDesc').title=t}}else $('#vorig').hidden=true;
 $('#proc').hidden=!$('#src').innerHTML.trim();plegarAviso();
}

/* compilación no oficial: de dónde sale el texto, su versión, el PDF propio y cuánto queda por cotejar */
function f0(d){return d.fuente&&d.fuente.tipo==='compilacion'}
function compilacion(d){const f=d.fuente,c=d.compilacion||{};
 const doc=f.documento?` (<a href="${esc(f.documento)}" target="_blank" rel="noopener">publicación oficial</a>)`:'';
 $('#src').innerHTML=`Texto: ${esc(f.editor)}, versión ${+c.version||1}${c.fecha?` del ${fechaES(c.fecha)}`:''}. Publicación original: ${esc(f.publicacion)}${doc}. ${esc(f.corte)}.`+
  `${f.pdf?` <a href="${esc(f.pdf)}" download>Descargar el PDF de la compilación no oficial</a>.`:''}${ORIG?` <a href="${QS}&amp;vista=original" data-vista-link>Ver página a página la ${esc(f.original_desc||'edición oficial')}</a>. <a href="?n=${id}${PRIN?'&amp;ed=fuente':''}">Leer el texto de esa edición (fuente documental histórica)</a>.`:''}`+
  `${f.fuentes?` <a href="${esc(f.fuentes)}" target="_blank" rel="noopener">Fuentes y verificación</a>.`:''}`;
 const t=(c.resumen||{}).texto||{},vg=(c.resumen||{}).vigencia||{},m=k=>t[k]||0,vc=vg.comprobada||0,tot=Object.values(vg).reduce((a,b)=>a+b,0);
 const est=[m('original_comprobado')?`${m('original_comprobado')} con el texto original comprobado`:'',m('reformado_comprobado')?`${m('reformado_comprobado')} con reformas comprobadas`:'',m('reformado_coincide')?`${m('reformado_coincide')} coinciden con reformas oficiales, por confirmar`:'',m('pendiente')?`${m('pendiente')} con texto por verificar`:''].filter(Boolean).join(' · ');
 const vig=tot&&vc===tot&&c.vigencia_corte?`Vigencia comprobada al ${fechaES(c.vigencia_corte)}.`:vc?`Vigencia comprobada en ${vc} de ${tot} partes${c.vigencia_corte?` al ${fechaES(c.vigencia_corte)}`:''}.`:'Vigencia no comprobada.';
 $('#aviso').innerHTML=`<b>${esc(f.aviso_titulo||'Compilación no oficial.')}</b> <b>${vig}</b> ${esc(f.aviso||'')}${c.estado_revision==='aprobada'?'':' Revisión editorial en curso.'}${est?`<br><small>Partes: ${est}.</small>`:''}`;$('#aviso').hidden=false}
/* cada parte de una compilación lleva cinco dimensiones separadas (texto, reformas, vigencia, derogación y jurisprudencia):
   nunca se presenta lo pendiente como comprobado, ni la coincidencia con el original como prueba de vigencia */
const TXC={original_comprobado:['ok','Texto original'],reformado_comprobado:['ok','Reforma comprobada'],reformado_coincide:['ref','Coincide con la reforma oficial'],pendiente:['pend','Texto por verificar'],en_conflicto:['alerta','Texto en conflicto']};
const alerta=d=>['posible','comprobada'].includes(d.derogacion)||['posible_afectacion','afectacion_comprobada'].includes(d.jurisprudencia);
function ceHTML(p){const d=p.d;if(!d||!D.compilacion)return '';const r=(D.compilacion.resumen||{}).texto||{},ds=D.compilacion.dimensiones||{};
 if(d.texto==='pendiente'&&Object.keys(r).length===1&&d.vigencia!=='comprobada'&&!alerta(d))return '';
 const [k,t]=TXC[d.texto]||TXC.pendiente,tt=[(ds.texto||{})[d.texto],(ds.vigencia||{})[d.vigencia]].filter(Boolean).join(' ');
 return `<span class="ce ${alerta(d)?'alerta':k}" title="${esc(tt)}">${t} · ${d.vigencia==='comprobada'?'vigencia comprobada':'vigencia sin comprobar'}</span>`}
function lexHTML(p){const d=p.d;if(!d||!D.compilacion)return '';const ds=D.compilacion.dimensiones||{},ev=D.compilacion.evidencia||{},n=[];
 for(const k of ['reformas','derogacion','jurisprudencia'])if(d[k]&&!['sin_reformas_registradas','sin_indicios'].includes(d[k]))n.push((ds[k]||{})[d[k]]||'');
 (p.dp||[]).forEach(i=>n.push(`Párrafo ${i+1}: derogado según las reformas registradas; por comprobar.`));
 (p.av||[]).forEach(a=>n.push(a.charAt(0).toUpperCase()+a.slice(1)+'.'));if(p.nl)n.push(p.nl);
 if(p.rf&&p.rf.length)n.push('Referencias registradas: '+p.rf.map(r=>`${r.a?r.a+', ':''}${r.t} (${ev[r.e]||'sin verificar'})`).join('; ')+'.');
 if(p.rev&&p.rev.fecha)n.push(`Revisado por la revisión jurídica de Lex Studium el ${fechaES(p.rev.fecha)}.`);
 return n.filter(Boolean).length?`<p class="nota lx"><b>Lex Studium</b> ${esc(n.filter(Boolean).join(' '))}</p>`:''}

/* estado de vigencia: lo que la verificación de la biblioteca sabe de la norma, con su nivel de comprobación */
function estado(v){
 const n=v&&(v.normas||[]).find(x=>x.id===id);if(!n)return;const u=n.ultima_reforma_conocida||{},niv={ok:'revisado',ref:'referencia por cotejar',pend:'pendiente de verificación'};
  let h=u.registro&&u.fecha?(u.incorporada?`Última reforma incorporada en la ${esc(u.segun||'compilación de Lex Studium')}: ${esc(u.registro)}, ${fechaES(u.fecha)}.${n.ultima_busqueda_documental?` Última búsqueda documental: ${fechaES(n.ultima_busqueda_documental)}.`:''} Vigencia jurídica no certificada integralmente.`
   :`Última reforma conocida por la biblioteca: ${esc(u.registro)}, ${fechaES(u.fecha)} (${niv[u.estado]||niv.pend}${u.segun?`; según ${esc(u.segun)}`:''}).`):'Última reforma: pendiente de verificación.';
  const rp=(n.reformas_posteriores_detectadas||[]).filter(r=>r.fecha&&r.edicion);
  if(rp.length)h+=` Reformas detectadas en el Registro Oficial: ${rp.map(r=>`${esc(r.edicion)} (${fechaES(r.fecha)})`).join('; ')}.`;
  $('#estado').innerHTML=h+` <a href="./#ficha-${id}">Estado completo en la ficha</a>.`;$('#estado').hidden=false;
}

/* ---------- datos personales del lector ---------- */
/* copia en memoria de lo guardado: se lee una vez por clave y se renueva si otra pestaña lo cambia */
const MEM=new Map();
const mio=k=>{if(!MEM.has(k))MEM.set(k,obj(store.get(k,{})));return MEM.get(k)};
const guardar=(k,o)=>{MEM.set(k,o);return store.set(k,o)};
addEventListener('storage',e=>{if(!e.key)MEM.clear();else if(e.key.startsWith('lexv2.'))MEM.delete(e.key.slice(6))});
/* TODOS: cada subrayado guardado de esta edición, también los de partes que esta versión del texto ya no tiene; SUB: los que
   se pueden pintar. Se escribe siempre sobre TODOS: antes, subrayar o quitar un subrayado reescribía solo los visibles y
   borraba en silencio los de partes que una versión nueva del texto hubiera renombrado o retirado. */
const TODOS=()=>{const a=mio('subrayados')[CLAVE];return Array.isArray(a)?a.filter(h=>h&&typeof h==='object'):[]};
const SUB=()=>TODOS().filter(h=>BY[h.a]&&Number.isInteger(h.i)&&Number.isInteger(h.s)&&Number.isInteger(h.e));
const setSUB=a=>{const o=mio('subrayados');if(a.length)o[CLAVE]=a;else delete o[CLAVE];guardar('subrayados',o)};
const NOT=()=>obj(mio('notasart')[CLAVE]);
const setNOT=n=>{const o=mio('notasart');if(Object.keys(n).length)o[CLAVE]=n;else delete o[CLAVE];guardar('notasart',o)};
const BM=()=>{const a=mio('marcadores')[CLAVE];return Array.isArray(a)?a:[]};
const setBM=a=>{const o=mio('marcadores');if(a.length)o[CLAVE]=a;else delete o[CLAVE];guardar('marcadores',o)};
/* todo lo anotado en la norma, agrupado por parte: se calcula una vez por pintado y no una vez por artículo */
function anot(){const hs=new Map();SUB().forEach(h=>{const x=anclar(h);if(!x)return;if(!hs.has(x.a))hs.set(x.a,[]);hs.get(x.a).push(x)});return {hs,bm:new Set(BM()),not:NOT()}}
/* un subrayado guarda su parte, su inciso, el tramo y el texto subrayado. Si una versión nueva del texto cambió ese inciso, el
   tramo ya no señala lo que se subrayó: se busca el texto guardado en la misma parte y, si aparece una sola vez, se pinta
   allí; si no, no se pinta (no se marca un texto distinto) y queda en la lista de marcas, sin borrarse. */
const sinEsp=s=>String(s||'').replace(/\s+/g,' ').trim();
function anclar(h){const p=BY[h.a];if(!p)return null;const t=Number.isInteger(h.i)?p.p[h.i]:null,g=sinEsp(h.t),largo=String(h.t||'').length>=590;
 if(typeof t==='string'&&Number.isInteger(h.s)&&Number.isInteger(h.e)&&h.e<=t.length&&(!g||largo||g.includes(sinEsp(t.slice(h.s,h.e)))))return h;
 if(!g||largo)return null;
 let x=null;for(let i=0;i<p.p.length;i++){const j=p.p[i].indexOf(h.t);if(j<0)continue;if(x||p.p[i].indexOf(h.t,j+1)>=0)return null;x={...h,i,s:j,e:j+h.t.length}}
 return x}
/* lo guardado que esta versión del texto no puede mostrar: partes que ya no tiene o subrayados cuyo texto cambió */
function huerfanos(){const todos=TODOS(),ok=new Set(todos.filter(h=>anclar(h)).map(h=>h.k)),sb=[],vistos=new Set();
 todos.forEach(h=>{if(ok.has(h.k)||vistos.has(h.k))return;vistos.add(h.k);sb.push(h)});
 return {ok,bm:BM().filter(k=>!BY[k]),sb,not:Object.entries(NOT()).filter(([k,n])=>!BY[k]&&n&&n.t)}}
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
function artHTML(p,terms,A=anot()){
 const hs=A.hs.get(p.id)||[],bm=A.bm.has(p.id),nota=A.not[p.id];
 let h=`<p class="an"><a class="num" href="#${p.id}" id="l-${p.id}">${esc(corto(p))}</a>${ceHTML(p)}${p.tit?`<span class="epi">${deco(p.tit,terms,0,p.tit.length)}</span>`:''}<span class="acts">`+
  `<button type="button" data-bm="${p.id}" aria-pressed="${bm}" aria-label="Marcador en ${esc(lab(p))}">${ic('marca')}</button>`+
  `<button type="button" data-menu="${p.id}" aria-haspopup="menu" aria-expanded="false" aria-label="Acciones de ${esc(lab(p))}">${ic('mas')}</button></span></p>`;
 h+=p.p.map((_,i)=>parHTML(p,i,terms,hs)).join('');
 h+=(p.pie||[]).filter(k=>D.notas_pie&&D.notas_pie[k]).map(k=>`<p class="nota">Nota del documento original: ${esc(D.notas_pie[k])}</p>`).join('');
 h+=lexHTML(p);
 const an=[];
 if(nota&&nota.t)an.push(`<div class="anot"><p>${esc(nota.t)}</p><button class="ed" type="button" data-nota="${p.id}">Editar nota</button></div>`);
 const vistos=new Set();hs.forEach(x=>{if(!x.n||vistos.has(x.k))return;vistos.add(x.k);an.push(`<div class="anot" style="--hc:${HC[x.c]||HC.am}"><q>${esc(x.t)}</q><p>${esc(x.n)}</p><button class="ed" type="button" data-hnota="${esc(x.k)}">Editar nota</button></div>`)});
 if(an.length)h+=`<div class="anots">${an.join('')}</div>`;
 return h}
/* El texto se pinta por bloques de partes: al abrir, solo hasta el bloque del destino; el resto se añade debajo cuando
   el navegador está libre (nada se mueve sobre lo que se lee). Antes de imprimir se completa. */
const BLQ=40;let BLK={},hechos=0,nBloques=0;
function indexar(){const cur=[];PARTES.forEach((p,i)=>{BLK[p.id]=Math.floor(i/BLQ);
  if(p.tipo==='h'){cur[p.nivel]=p.id;cur.length=p.nivel+1;HS[p.id]=cur.filter(Boolean)}else HEAD[p.id]=cur.filter(Boolean)});
 nBloques=Math.ceil(PARTES.length/BLQ)}
const hHTML=p=>{const n=Math.min(p.nivel+1,6);return `<h${n} class="h h${p.nivel}" id="${p.id}" tabindex="-1">${p.nombre?`<small class="r">${esc(p.rotulo)}</small>${nombreH(p)}`:esc(p.rotulo)}</h${n}>`};
/* cada bloque es un contenedor con content-visibility:auto: fuera de la vista, el navegador no calcula ni el estilo ni la maquetación
   de sus partes. Volver a mostrar el texto (desde «Original», al cambiar la letra) cuesta así unos pocos bloques y no el documento entero.
   La altura estimada de un bloque aún no pintado suma la de sus partes (artículo: 240 px y su relleno; título: unos 70 px). */
function bloque(b,A){let h='',alto=0;for(const p of PARTES.slice(b*BLQ,(b+1)*BLQ)){if(p.tipo==='h'){h+=hHTML(p);alto+=70}else{h+=`<article class="art${A.bm.has(p.id)?' bm':''}" id="${p.id}" tabindex="-1" aria-labelledby="l-${p.id}">${artHTML(p,null,A)}</article>`;alto+=265}}
 return `<div class="blq" style="contain-intrinsic-size:auto ${alto}px">${h}</div>`}
function anexo(){const an=Object.entries(D.notas_anexo||{});
 return an.length?`<section class="anexo" aria-labelledby="anx"><h2 id="anx">Evolución normativa</h2><p>Notas que el documento original incluye al final sobre las reformas incorporadas.</p><ol>${an.map(([k,v])=>`<li value="${esc(k)}">${esc(v)}</li>`).join('')}</ol></section>`:''}
function pintarHasta(b){if(b<hechos||hechos>=nBloques)return;const A=anot();let h='';
 for(;hechos<=Math.min(b,nBloques-1);hechos++)h+=bloque(hechos,A);if(hechos>=nBloques)h+=anexo();
 $('#texto').insertAdjacentHTML('beforeend',h)}
const asegurar=pid=>{if(pid in BLK)pintarHasta(BLK[pid])};
function render(b){$('#texto').innerHTML=nBloques?'':anexo();hechos=0;pintarHasta(b)}
/* el resto, en los ratos libres del navegador y nunca mientras se desplaza la página (cerca del final, prog() adelanta un bloque) */
let tMov=0;addEventListener('scroll',()=>{tMov=performance.now()},{passive:true});
function resto(){if(hechos<nBloques)enReposo(dl=>{if(dl.didTimeout||performance.now()-tMov>250)while(hechos<nBloques&&(dl.didTimeout||dl.timeRemaining()>8)){pintarHasta(hechos);if(dl.didTimeout)break}resto()},4000)}
addEventListener('beforeprint',()=>pintarHasta(nBloques-1));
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
/* lleva un elemento al principio de la vista y lo mantiene ahí mientras se pinta lo que lo rodea. content-visibility estima la
   altura de lo no pintado y, al pintarse, las alturas cambian: Chromium lo compensa con el anclaje del desplazamiento, pero
   WebKit (Safari, iPhone) no lo tiene y el destino se alejaba miles de píxeles. Se reajusta en cada fotograma hasta que la
   posición queda quieta (10 fotogramas), pasan 1,5 s o la persona toca, desplaza o pulsa una tecla. */
let asentando=0;   /* cada salto anula el reajuste del anterior: dos «siguiente» seguidos no deben devolver la vista al primero */
function asentar(el){const yo=++asentando,put=()=>el.scrollIntoView({block:'start',behavior:'instant'});put();
 let tocado=false,quietos=0,ant=NaN;const fin=performance.now()+1500,off=()=>{tocado=true};
 const ev=['wheel','touchstart','keydown','pointerdown'];ev.forEach(t=>addEventListener(t,off,{once:true,passive:true}));
 const tick=()=>{if(tocado||yo!==asentando||performance.now()>fin||quietos>=10){ev.forEach(t=>removeEventListener(t,off));return}
  const y=el.getBoundingClientRect().top;if(Math.abs(y-ant)<1)quietos++;else{quietos=0;put();salto()}ant=el.getBoundingClientRect().top;requestAnimationFrame(tick)};
 requestAnimationFrame(tick);
 if(document.fonts&&document.fonts.status!=='loaded')document.fonts.ready.then(()=>{if(!tocado&&yo===asentando)put()})}
function go(pid,terms,opts={}){asegurar(pid);const el=document.getElementById(pid);if(!el)return false;
 $$('.art.on').forEach(a=>{a.classList.remove('on');if(a._terms){a._terms=null;repintar(a.id)}});
 if(BY[pid]&&terms&&terms.length){el._terms=terms;el.innerHTML=artHTML(BY[pid],terms);el.classList.add('on')}
 if(vista!=='texto')setVista('texto');
 history.replaceState(null,'',`${QS}#${pid}`);salto();barras(true);
 asentar(el);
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
 if(e.target.closest('[data-close-res]')){$('#res').innerHTML='';O?.limpiar();$('#q').focus();return}
 const c=e.target.closest('[data-cont]');if(c){const v=c.dataset.cont;$('#cont')?.remove();if(/^p\d+$/.test(v)){irPagina(+v.slice(1))}else go(v);return}
 if(e.target.closest('[data-cont-x]')){$('#cont')?.remove();return}
 const r=e.target.closest('[data-rpag]');if(r){irPagina(+r.dataset.rpag,true);return}
});
addEventListener('hashchange',()=>{const h=decodeURIComponent(location.hash.slice(1));if(BY[h]||HS[h])go(h)});
const paso=d=>{if(vista==='original'){original().then(o=>o.irPagina(o.pagina()+d),()=>{});return}const i=actual?IDX[actual]:-1,p=ARTS[Math.max(0,Math.min(ARTS.length-1,i+d))];if(p)go(p.id,null,{sinFoco:true})};
$('#gPrev').addEventListener('click',()=>paso(-1));$('#gNext').addEventListener('click',()=>paso(1));
/* aviso largo en el celular: se ven las primeras líneas (con sus advertencias en negrita) y «Leer el aviso completo» lo despliega.
   El texto no cambia ni se quita: el lector de pantalla lo lee entero. */
function plegarAviso(){const a=$('#aviso'),b=$('#avisoMas');if(a.hidden||!movil.matches)return;a.innerHTML=`<span class="avt">${a.innerHTML}</span>`;a.classList.add('plegado');
 const t=a.firstChild;if(t.scrollHeight<=t.clientHeight+2){a.classList.remove('plegado');return}
 b.hidden=false;b.onclick=()=>{const p=a.classList.toggle('plegado');b.setAttribute('aria-expanded',!p);b.textContent=p?'Leer el aviso completo':'Plegar el aviso'}}
/* pulgar: el índice y la búsqueda desde la barra inferior (celular); la búsqueda hace volver las barras de arriba */
$('#gToc').addEventListener('click',()=>$('#ib').click());
$('#gBus').addEventListener('click',()=>{barras(true);const q=$('#q');q.focus({preventScroll:true});q.select()});

/* ---------- cita, copia y enlace ---------- */
/* enlace de un artículo: en la edición principal, la página propia de la norma (normas/<nombre>/#art-…), que muestra su
   título e imagen al compartirla por WhatsApp y abre el artículo aquí; con otra edición, el del lector, que la conserva */
let pagina='';
if(valido&&QS===`?n=${id}`)fetch('biblioteca/enlaces.json').then(r=>r.ok?r.json():null).then(j=>{const v=j&&j[id];if(typeof v==='string'&&/^[a-z0-9-]{1,80}$/.test(v))pagina=v}).catch(()=>{});
const url=pid=>pagina?new URL(`normas/${pagina}/#${pid}`,location.href).href:`${location.origin}${location.pathname}${QS}#${pid}`;
/* cita para pegar en un trabajo o una diapositiva: sin paréntesis anidados. De una compilación se dicen su versión y fecha y
   sus dos fechas de corte (reformas incorporadas y búsqueda de reformas); el detalle de la última reforma queda en la ficha */
const sinParentesis=t=>{let o='',d=0;for(const ch of String(t||'')){if(ch==='('){d++;continue}if(ch===')'){d=Math.max(0,d-1);continue}if(!d)o+=ch}return o.replace(/\s+([;,.])/g,'$1').replace(/\s{2,}/g,' ').trim()};
const minus=t=>t?t.charAt(0).toLowerCase()+t.slice(1):'';
const cita=p=>{const f=D.fuente,c=D.compilacion||{};
 const texto=f.tipo==='compilacion'?`${String(f.editor).replace(/\s*\(compilación no oficial\)/,', compilación no oficial')}${c.version?` (versión ${+c.version}${c.fecha?`, ${fechaES(c.fecha)}`:''})`:''}; ${minus(sinParentesis(f.corte))}`:`${f.editor}; ${minus(f.corte)}`;
 return `${D.titulo}, ${enCita(p)}. ${f.publicacion}. Texto: ${texto}. Consultado en Lex Studium el ${fechaES(hoy())}: ${url(p.id)}`};
const textoArt=p=>`${lab(p)}${p.tit?`. ${p.tit}`:''}.- ${p.p.join('\n')}`;
let copiando=false;
function copy(t,ok){const done=()=>toast(ok),alt=()=>{const x=document.createElement('textarea');x.value=t;x.setAttribute('readonly','');x.style.cssText='position:fixed;opacity:0';document.body.append(x);x.select();try{document.execCommand('copy');done()}catch(_){toast('No se pudo copiar')}x.remove()};
 copiando=true;(navigator.clipboard?navigator.clipboard.writeText(t).then(done,alt):Promise.resolve(alt())).finally(()=>copiando=false)}
/* al copiar una selección del texto se añade la cita del artículo (preferencia activable) */
document.addEventListener('copy',e=>{if(!P.cita||copiando||vista!=='texto')return;const s=getSelection();if(!s.rangeCount||s.isCollapsed)return;
 const n=s.getRangeAt(0).startContainer,art=(n.nodeType===1?n:n.parentElement).closest('.art');if(!art||!BY[art.id])return;
 const t=s.toString().trim();if(!t)return;e.preventDefault();e.clipboardData.setData('text/plain',`«${t}»\n\n${cita(BY[art.id])}`);toast('Copiado con la cita de la norma')});

/* ---------- menú de acciones de un artículo ---------- */
const menu$=$('#menu');let menuDe=null,menuBtn=null,menuY=0;
function abrirMenu(pid,btn){const p=BY[pid];if(!p)return;if(menuDe===pid&&!menu$.hidden){cerrarMenu();return}
 cerrarMenu();menuDe=pid;menuBtn=btn;const n=NOT()[pid];
 menu$.innerHTML=`<button role="menuitem" type="button" data-a="nota">${ic('nota')}${n?'Editar mi nota':'Añadir una nota'}</button>`+
  `<button role="menuitem" type="button" data-a="cita">${ic('cita')}Copiar la cita</button>`+
  `<button role="menuitem" type="button" data-a="texto">${ic('copia')}Copiar el texto con su cita</button>`+
  `<button role="menuitem" type="button" data-a="enlace">${ic('enlace')}Copiar el enlace</button>`+
  /* celular: compartir el artículo (WhatsApp, correo…) con la hoja nativa del sistema */
  (navigator.share&&movil.matches?`<button role="menuitem" type="button" data-a="compartir">${ic('compartir')}Compartir el artículo</button>`:'')+
  (ORIG&&p.pag?`<button role="menuitem" type="button" data-a="orig">${ic('pdf')}Ver en el original<small>p. ${p.pag}</small></button>`:'');
 menu$.setAttribute('aria-label',`Acciones de ${lab(p)}`);menu$.hidden=false;menuY=scrollY;
 const r=btn.getBoundingClientRect(),w=menu$.offsetWidth,h=menu$.offsetHeight;
 const x=Math.max(8,Math.min(innerWidth-w-8,r.right-w)),y=r.bottom+6+h>innerHeight-60?Math.max(8,r.top-h-6):r.bottom+6;
 menu$.style.setProperty('--x',x+'px');menu$.style.setProperty('--y',y+'px');btn.setAttribute('aria-expanded','true');menu$.querySelector('button').focus()}
function cerrarMenu(foco){if(menu$.hidden)return;menu$.hidden=true;menuBtn?.setAttribute('aria-expanded','false');if(foco)menuBtn?.focus();menuDe=null}
menu$.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b)return;const p=BY[menuDe],a=b.dataset.a;cerrarMenu(a!=='nota'&&a!=='orig');
 if(a==='nota')notaArt(p.id);else if(a==='cita')copy(cita(p),'Cita copiada');else if(a==='texto')copy(`${textoArt(p)}\n\n${cita(p)}`,'Texto y cita copiados');
 else if(a==='enlace')copy(url(p.id),'Enlace copiado');else if(a==='compartir')navigator.share({title:`${D.titulo}, ${enCita(p)}`,text:cita(p),url:url(p.id)}).catch(()=>{});else if(a==='orig')irPagina(p.pag)});
menu$.addEventListener('keydown',e=>{const bs=[...menu$.querySelectorAll('button')],i=bs.indexOf(document.activeElement);
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();bs[(i+(e.key==='ArrowDown'?1:-1)+bs.length)%bs.length].focus()}
 else if(e.key==='Home'||e.key==='End'){e.preventDefault();bs[e.key==='Home'?0:bs.length-1].focus()}
 else if(e.key==='Escape'){e.stopPropagation();cerrarMenu(true)}else if(e.key==='Tab')cerrarMenu()});
document.addEventListener('pointerdown',e=>{if(!menu$.hidden&&!e.target.closest('#menu,[data-menu]'))cerrarMenu()});
/* se cierra si la página se mueve (no por un aviso de desplazamiento atrasado que llega justo después de abrirlo) */
addEventListener('scroll',()=>{if(!menu$.hidden&&Math.abs(scrollY-menuY)>4)cerrarMenu()},{passive:true});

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
function subrayar(c){const info=selRange;if(!info)return null;const a=TODOS(),k=clave();
 info.partes.forEach(x=>{
  /* lo que se solape con otro subrayado del mismo inciso toma el color nuevo */
  for(let j=a.length-1;j>=0;j--){const h=a[j];if(h.a!==info.a||h.i!==x.i||h.e<=x.s||h.s>=x.e)continue;
   if(h.s<x.s&&h.e>x.e){a.push({...h,s:x.e});h.e=x.s}else if(h.s<x.s)h.e=x.s;else if(h.e>x.e)h.s=x.e;else a.splice(j,1)}
  a.push({k,a:info.a,i:x.i,s:x.s,e:x.e,c,t:info.t.slice(0,600),f:hoy()})});
 setSUB(a);getSelection().removeAllRanges();ocultarBarra();repintar(info.a);selRange=null;toast('Subrayado guardado');return k}
function editarHl(mk){const h=SUB().find(x=>x.k===mk.dataset.h);if(h)mostrarBarra(mk.getBoundingClientRect(),h)}
sel$.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.c){if(selEdit){const a=TODOS(),k=selEdit.k,pid=selEdit.a;a.filter(x=>x.k===k).forEach(x=>x.c=b.dataset.c);setSUB(a);ocultarBarra();repintar(pid)}else subrayar(b.dataset.c);return}
 const act=b.dataset.sa;
 if(act==='quitar'&&selEdit){const k=selEdit.k,pid=selEdit.a;setSUB(TODOS().filter(x=>x.k!==k));ocultarBarra();repintar(pid);toast('Subrayado quitado');return}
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
 else{const a=TODOS();a.filter(x=>x.k===c.k).forEach((x,j)=>{delete x.n;if(j===0&&t)x.n=t.slice(0,20000)});setSUB(a)}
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
 else{const vistos=new Set(),items=[],ok=huerfanos().ok,s=SUB().filter(h=>ok.has(h.k));
  s.forEach(x=>{if(vistos.has(x.k))return;vistos.add(x.k);const n=s.find(y=>y.k===x.k&&y.n)?.n;items.push({o:IDX[x.a]*1e3+x.i,h:`<li style="--hc:${HC[x.c]||HC.am}"><div class="fila"><a href="#${x.a}">${esc(lab(BY[x.a]))}</a><button class="x" type="button" data-qhl="${esc(x.k)}">Quitar</button></div><q>${esc(x.t)}</q>${n?`<p>${esc(n)}</p>`:''}</li>`})});
  Object.entries(NOT()).forEach(([k,n])=>{if(BY[k]&&n&&n.t)items.push({o:IDX[k]*1e3-1,h:`<li><div class="fila"><a href="#${k}">${esc(lab(BY[k]))} · nota</a><button class="x" type="button" data-nota="${k}">Editar</button></div><p>${esc(n.t)}</p></li>`})});
  items.sort((a,b)=>a.o-b.o);
  h=items.length?`<ul class="lista">${items.map(i=>i.h).join('')}</ul>`:'<p class="vacio">Selecciona texto en cualquier artículo para subrayarlo en cuatro colores o añadirle una nota.</p>'}
 const hu=huerfanos(),fu=tabM==='bm'?hu.bm.map(k=>`<li><div class="fila"><span>${esc(k)}</span><button class="x" type="button" data-qbm="${esc(k)}">Quitar</button></div></li>`)
  :[...hu.sb.map(x=>`<li style="--hc:${HC[x.c]||HC.am}"><div class="fila"><span>${esc(x.a)}</span><button class="x" type="button" data-qhl="${esc(x.k)}">Quitar</button></div><q>${esc(x.t)}</q>${x.n?`<p>${esc(x.n)}</p>`:''}</li>`),
    ...hu.not.map(([k,n])=>`<li><div class="fila"><span>${esc(k)} · nota</span><button class="x" type="button" data-qnota="${esc(k)}">Quitar</button></div><p>${esc(n.t)}</p></li>`)];
 if(fu.length)h+=`<h3 class="hu">Guardado en una versión anterior del texto</h3><p class="hu">Esta versión ya no tiene estas partes o su texto cambió. Se conservan tal como las guardaste.</p><ul class="lista">${fu.join('')}</ul>`;
 const o=otra();if(o)h+=`<p class="hu otra">También tienes ${o.lista} en ${o.cual} de esta norma. <a href="${o.url}">Verlos allí</a></p>`;
 $('#mlist').innerHTML=h}
$('#mlist').addEventListener('click',e=>{if(e.target.closest('a[href^="#"]')){cerrarPanel(true);return}
 const q=e.target.closest('[data-qbm]');if(q){marcar(q.dataset.qbm);return}
 const qn=e.target.closest('[data-qnota]');if(qn){const n=NOT();delete n[qn.dataset.qnota];setNOT(n);listaMarcas();toast('Nota quitada');return}
 const r=e.target.closest('[data-qhl]');if(r){const k=r.dataset.qhl,h=SUB().find(x=>x.k===k);setSUB(TODOS().filter(x=>x.k!==k));if(h)repintar(h.a);listaMarcas();toast('Subrayado quitado')}});

/* ---------- favorito: la misma lista que la biblioteca ---------- */
function favInit(){const b=$('#fav');if(!/^n\d/.test(id))return;b.hidden=false;   /* los tratados de la sala internacional no tienen ficha con favoritos */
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
 if(!completo){busquedaPendiente=true;box('Cargando el texto completo: la búsqueda se hará en cuanto termine.',[]);return}
 if(vista==='original'){original().then(o=>o.buscar(raw),()=>{});return}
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
 if(!completo&&e.key!=='/'&&e.key!=='c')return;
 if(e.key==='/'){e.preventDefault();$('#q').focus();$('#q').select()}
 else if(e.key===']'){e.preventDefault();paso(1)}else if(e.key==='['){e.preventDefault();paso(-1)}
 else if(e.key==='m'&&vista==='texto'&&actual)marcar(actual);
 else if(e.key==='c')foco(!root.classList.contains('foco'));
 else if(e.key==='i'&&vista==='texto'){if(getComputedStyle(toc$).position==='fixed')$('#ib').click();else(toc$.querySelector('[aria-current=true]')||toc$.querySelector('a'))?.focus()}
});

/* ---------- continuar leyendo, migas y progreso ---------- */
function restore(){
 const h=decodeURIComponent(location.hash.slice(1));
 if(h&&(BY[h]||HS[h])){asegurar(h);asentar(document.getElementById(h));return}
 const s=mio('lectura')[CLAVE],pg=mio('lecturapag')[CLAVE];
 let txt='',val='';
 if(s&&BY[s]&&s!==ARTS[0].id){txt=`Continúa donde lo dejaste: <b>${esc(lab(BY[s]))}</b>`;val=s}
 else if(Number.isInteger(pg)&&pg>1&&ORIG){txt=`Continúa en el original: <b>página ${pg}</b>`;val='p'+pg}
 if(!val)return otraEdicion();
 const c=document.createElement('div');c.className='cont';c.id='cont';c.innerHTML=`<span>${txt}</span><button class="btn" type="button" data-cont="${val}">Continuar</button><button class="btn ghost" type="button" data-cont-x>Desde el inicio</button>`;$('.head .in').append(c)}
/* cada edición de una norma guarda aparte la lectura y las anotaciones («n3» y «n3@lex»). Si la edición principal cambia
   (p. ej., cuando se publique una compilación de Lex Studium), lo anotado en la otra no se ve aquí: se dice dónde está. */
function otra(){const o=ED?id:`${id}@lex`,sb=mio('subrayados')[o],bm=mio('marcadores')[o];
 const n=Array.isArray(sb)?new Set(sb.map(h=>h&&h.k)).size:0,m=Array.isArray(bm)?bm.length:0,t=Object.keys(obj(mio('notasart')[o])).length;
 if(!n&&!m&&!t)return null;
 return {lista:[n&&`${n} ${n===1?'subrayado':'subrayados'}`,t&&`${t} ${t===1?'nota':'notas'}`,m&&`${m} ${m===1?'marcador':'marcadores'}`].filter(Boolean).join(', '),
  url:`?n=${id}${ED?(PRIN?'&ed=fuente':''):(PRIN?'':'&ed=lex')}`,cual:ED?'el texto de la fuente documental':'la compilación de Lex Studium'}}
function otraEdicion(){const o=otra();if(!o)return;
 const c=document.createElement('div');c.className='cont';c.id='cont-ed';c.innerHTML=`<span>Tienes ${o.lista} en ${o.cual} de esta norma; se guardan aparte de esta edición.</span><a class="btn ghost" href="${o.url}">Verlos allí</a>`;$('.head .in').append(c)}
const PH={};
function marcarActual(pid){if(pid===actual||!BY[pid])return;document.getElementById(actual)?.classList.remove('actual');actual=pid;document.getElementById(pid)?.classList.add('actual');
 toc$.querySelector('[aria-current]')?.removeAttribute('aria-current');const hs=HEAD[pid]||[],ta=hs.length?abrirRuta(hs[hs.length-1]):null;
 if(ta){ta.setAttribute('aria-current','true');if(getComputedStyle(toc$).position==='sticky'){const r=ta.getBoundingClientRect(),tr=toc$.getBoundingClientRect();if(r.top<tr.top+40||r.bottom>tr.bottom-20)toc$.scrollTop+=r.top-tr.top-tr.height/3}}
 const migas=hs.slice(-2).map(h=>(PH[h]=PH[h]||PARTES.find(x=>x.id===h)).rotulo).join(' · ');
 $('#loc').innerHTML=`<b>${esc(lab(BY[pid]))}</b>${migas?` · ${esc(migas)}`:''}`;
 clearTimeout(marcarActual.t);marcarActual.t=setTimeout(()=>{const o=mio('lectura');o[CLAVE]=pid;guardar('lectura',o)},700)}
/* el artículo actual es el primero visible bajo las barras fijas (entre ellas y la mitad de la pantalla). Se busca por bisección
   sobre las posiciones de los artículos (unas diez lecturas) una vez por fotograma de desplazamiento: vigilar cada artículo con un
   IntersectionObserver obliga al navegador a calcular cientos de intersecciones en cada fotograma y no escalaría a miles. */
let pendA=false;const blqs=document.getElementsByClassName('blq');
function detectar(){pendA=false;const B=blqs,nb=B.length;if(vista!=='texto'||!nb)return;
 /* primero el bloque que cruza la línea de las barras (los bloques lejanos no se maquetan) y luego el artículo dentro de él */
 let lo=0,hi=nb-1;while(lo<hi){const m=(lo+hi)>>1;if(B[m].getBoundingClientRect().bottom>ALTO)hi=m;else lo=m+1}
 for(let k=lo;k<nb;k++){const a=B[k].getElementsByClassName('art'),n=a.length;if(!n)continue;
  let i=0,j=n-1;while(i<j){const m=(i+j)>>1;if(a[m].getBoundingClientRect().bottom>ALTO)j=m;else i=m+1}
  const r=a[i].getBoundingClientRect();if(r.bottom<=ALTO)continue;if(r.top<innerHeight/2)marcarActual(a[i].id);return}}
/* y una vez más cuando se detiene: los artículos que acaban de entrar en la vista se pintan y cambian de altura */
let tA;const observar=()=>{if(!pendA){pendA=true;requestAnimationFrame(detectar)}clearTimeout(tA);tA=setTimeout(detectar,150)};
addEventListener('scroll',observar,{passive:true});
function watch(){
 observar();if(!('IntersectionObserver' in window))return;
 /* la cabecera muestra el título de la norma cuando el encabezado sale de la vista */
 new IntersectionObserver(([e])=>$('#top').classList.toggle('con-doc',!e.isIntersecting),{rootMargin:'-60px 0px 0px 0px'}).observe($('#tit'));
}
/* barra de progreso: una escritura por fotograma y solo transform */
function prog(){const ln=$('.prog .ln');let pend=false;
 const upd=()=>{pend=false;let h=root.scrollHeight-innerHeight;
  if(hechos<nBloques&&vista==='texto'&&h-scrollY<innerHeight*3){pintarHasta(hechos);h=root.scrollHeight-innerHeight}
  ln.style.setProperty('--p',h>0?Math.min(1,scrollY/h).toFixed(4):0)};
 addEventListener('scroll',()=>{if(!pend){pend=true;requestAnimationFrame(upd)}},{passive:true});requestAnimationFrame(upd)}

/* ---------- vista «Original»: js/lector/original.js (y PDF.js) se cargan solo al abrirla ---------- */
let O=null,cargaO=null;
const original=()=>cargaO||(cargaO=import('./lector/original.js').then(m=>O=m.iniciar({id,qs:QS,clave:CLAVE,ORIG,ORIGN:(D.fuente||{}).original_corto,movil,root,reduce,vista:()=>vista,mio,guardar,deco,salto,barras}))
 .catch(e=>{cargaO=null;$('#pages').innerHTML=`<p class="pmsg">No se pudo cargar el visor del original. <a href="${esc(ORIG)}" download>Descargar el PDF</a>.</p>`;throw e}));
$$('[data-vista]').forEach(b=>b.addEventListener('click',()=>setVista(b.dataset.vista)));
let yTexto=0;
/* pag: página que se pide al abrir el original (enlace #pagina-N, «continuar», «ver en el original») */
function setVista(v,inicial,pag){if((v===vista&&!inicial)||(v==='original'&&!ORIG))return;
 if(!completo){toast('Un momento: se está cargando el texto completo');return}
 if(vista==='texto'&&!inicial)yTexto=scrollY;
 vista=v;root.classList.toggle('v-orig',v==='original');$$('[data-vista]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.vista===v)));
 $('#texto').hidden=v!=='texto';$('#pdfv').hidden=v!=='original';
 ocultarBarra();cerrarMenu();closeToc();$('#res').innerHTML='';$('#cont')?.remove();
 $('#q').placeholder=v==='texto'?(movil.matches?'Art. 66 o palabras':'Artículo o palabras: 66, transitoria 5, debido proceso'):ORIGQ;
 $('#q').setAttribute('aria-label',v==='texto'?'Buscar en este documento por número de artículo o por palabras':ORIGQ);
 $('#gPrev').setAttribute('aria-label',v==='texto'?'Parte anterior':'Página anterior');$('#gNext').setAttribute('aria-label',v==='texto'?'Parte siguiente':'Página siguiente');
 if(v==='original'){const pd=inicial&&/^#pagina-(\d+)$/.exec(location.hash),n=pag||(pd?+pd[1]:0);
  history.replaceState(null,'',`${QS}&vista=original${n?'#pagina-'+n:''}`);original().then(o=>o.abrir(n),()=>{})}
 else{history.replaceState(null,'',`${QS}${actual?'#'+actual:''}`);const el=actual&&document.getElementById(actual);
  if(el){el.scrollIntoView({block:'start',behavior:'instant'});const p=BY[actual];$('#loc').innerHTML=`<b>${esc(lab(p))}</b>`;actual=null;marcarActual(p.id)}else{$('#loc').textContent='';scrollTo(0,yTexto);observar()}}
}
function irPagina(n,suave){if(vista!=='original'){setVista('original',false,n);return}original().then(o=>o.irPagina(n,suave),()=>{})}
/* «Leer como texto»: lleva a la última parte que empieza en esta página o antes */
$('#aTexto').addEventListener('click',()=>{const pa=O?O.pagina():1;let best=null;for(const p of ARTS){if(p.pag&&p.pag<=pa)best=p;else if(p.pag>pa)break}
 if(!best){toast('Esta página está antes del articulado');best=ARTS[0]}go(best.id)});

/* ---------- barras que se esconden al leer en el celular ---------- */
let yAnt=scrollY,pendB=false,quietoHasta=0;
function salto(){quietoHasta=performance.now()+400}
function barras(v){root.classList.toggle('sin-barras',!v)}
addEventListener('scroll',()=>{if(pendB)return;pendB=true;requestAnimationFrame(()=>{pendB=false;const y=scrollY,dy=y-yAnt;yAnt=y;
 if(!movil.matches||performance.now()<quietoHasta||panel||toc$.classList.contains('open')||root.classList.contains('foco')||nd.open)return;
 if(y<160||dy<-10)barras(true);else if(dy>10&&!sel$.classList.contains('on'))barras(false)})},{passive:true});
$('.bar').addEventListener('focusin',()=>barras(true));
movil.addEventListener?.('change',()=>{if(!movil.matches)barras(true)});
if(movil.matches)$('#q').placeholder='Art. 66 o palabras';

/* Lex Studium · vista «Original» del lector: el PDF de biblioteca/originales pintado con PDF.js (js/vendor/pdfjs).
   lector.js carga este módulo solo cuando se abre esa vista, y PDF.js solo cuando el módulo lo necesita.
   Pintado: una página a la vez, la más cercana a la vista primero, en tramos cortos que dejan respirar al navegador
   (PDF.js, por defecto, pinta cada página de un tirón). Mientras la página se desplaza deprisa no se empieza ni se
   continúa ningún pintado; la capa de texto (selección y búsqueda) se arma cuando el navegador queda libre. */
import {$,$$,esc,norm,enReposo} from '../nucleo/util.js';

const VENDOR=new URL('../vendor/pdfjs/',import.meta.url).href;
const ZS=[.5,.67,.8,.9,1,1.15,1.3,1.5,1.75,2,2.5,3];

export function iniciar(ctx){
const {id,ORIG,ORIGN,movil,root}=ctx,qs=ctx.qs||`?n=${id}`,clave=ctx.clave||id;
let pdf=null,pdfjs=null,carga=null,pagAct=1,zoom=1,base=null,pgs=[],ioPinta=null,ioVis=null,busq=null,textos=null;
const pintadas=new Map(),cola=new Set();
const enVista=()=>ctx.vista()==='original';
const loc=n=>{$('#loc').innerHTML=`<b>Página ${n}</b> de ${pdf.numPages} · ${ORIGN?esc(ORIGN):'documento original'}`};

function fallo(m){$('#pages').innerHTML=`<p class="pmsg">${esc(m)} <a href="${esc(ORIG)}" download>Descargar el PDF</a>.</p>`}
function cargar(){if(!carga)carga=(async()=>{
  try{pdfjs=await import(VENDOR+'pdf.min.js')}catch(e){fallo('No se pudo cargar el visor de PDF en este navegador.');carga=null;throw e}
  pdfjs.GlobalWorkerOptions.workerSrc=VENDOR+'pdf.worker.min.js';
  try{pdf=await pdfjs.getDocument({url:ORIG,isEvalSupported:false,enableXfa:false,standardFontDataUrl:VENDOR+'standard_fonts/'}).promise}
  catch(e){fallo('No se pudo abrir el documento original.');carga=null;throw e}
  $('#pgn').textContent=pdf.numPages;$('#pgi').setAttribute('aria-label',`Número de página, de 1 a ${pdf.numPages}`);
  base=(await pdf.getPage(1)).getViewport({scale:1})})();return carga}
/* n: página pedida (enlace o «continuar»); si no hay, la última leída */
async function abrir(n){const ini=n||(pdf?pagAct:(ctx.mio('lecturapag')[clave]||1));
 try{await cargar()}catch(e){return}
 /* si mientras cargaba el PDF se volvió al texto, no se toca nada: ni la dirección, ni el rótulo, ni el desplazamiento */
 if(!enVista())return;
 if(!maquetado())maquetar();irPagina(ini)}

/* ---------- velocidad de desplazamiento: con la página lanzada no se pinta ---------- */
let tMov=0,yMov=scrollY,vel=0;
addEventListener('scroll',()=>{if(!enVista())return;const t=performance.now(),dt=t-tMov,y=scrollY;
 vel=dt>0&&dt<150?.5*vel+.5*Math.abs(y-yMov)/dt:0;tMov=t;yMov=y},{passive:true});
const deprisa=()=>performance.now()-tMov<120&&vel>1.2;

/* ---------- páginas: cajas del tamaño correcto; solo se pintan las cercanas a la vista y se liberan las lejanas ---------- */
const anchoUtil=()=>Math.min($('#pscroll').clientWidth,1000);
/* con el visor oculto el ancho es 0: maquetar entonces dejaría todas las páginas en 0×0, todas «a la vista», y se pintaría el documento entero */
const maquetado=()=>pgs.length>0&&Math.abs(anchoUtil()*zoom-parseFloat(pgs[0].style.width))<=4;
function maquetar(){const ancho=anchoUtil();if(!ancho)return;
 const w=Math.round(ancho*zoom),h=Math.round(base.height*w/base.width);
 const zp=Math.round(zoom*100)+' %';$('#zv').textContent=zp;$('#zv').setAttribute('aria-label',`Zoom ${zp}. Ajustar al ancho`);
 if(!pgs.length){let s='';for(let i=1;i<=pdf.numPages;i++)s+=`<div class="pg" id="pagina-${i}" data-p="${i}" role="img" aria-label="Página ${i} de ${pdf.numPages}"><span class="n" aria-hidden="true">${i}</span></div>`;$('#pages').innerHTML=s;pgs=$$('#pages .pg')}
 /* al cambiar el zoom, la imagen anterior se estira mientras se pinta la nueva: nunca queda una página en blanco */
 pintadas.forEach(t=>{try{t.cancel?.()}catch(_){}});pintadas.clear();cola.clear();
 pgs.forEach(el=>{el.style.width=w+'px';el.style.height=h+'px';el.style.setProperty('--scale-factor',w/base.width)});
 ioPinta?.disconnect();ioVis?.disconnect();
 ioPinta=new IntersectionObserver(es=>es.forEach(e=>{const n=+e.target.dataset.p;if(e.isIntersecting)encolar(n);else despintar(n)}),{rootMargin:'100% 0px'});
 ioVis=new IntersectionObserver(es=>{if(!enVista())return;const e=es.filter(x=>x.isIntersecting).sort((a,b)=>b.intersectionRatio-a.intersectionRatio)[0];if(!e)return;
  const n=+e.target.dataset.p;if(n===pagAct)return;pagAct=n;$('#pgi').value=n;loc(n);
  history.replaceState(null,'',`${qs}&vista=original#pagina-${n}`);clearTimeout(ioVis.t);ioVis.t=setTimeout(()=>{const o=ctx.mio('lecturapag');o[clave]=n;ctx.guardar('lecturapag',o)},700)},{threshold:[.3,.6]});
 pgs.forEach(el=>{ioPinta.observe(el);ioVis.observe(el)});
}

/* ---------- cola de pintado ---------- */
let ocupado=false,espera=0;
function encolar(n){if(pintadas.has(n))return;cola.add(n);bombear()}
function bombear(){if(ocupado||espera||!cola.size||!enVista())return;
 if(deprisa()){espera=setTimeout(()=>{espera=0;bombear()},120);return}
 let n=0,d=1e9;cola.forEach(k=>{const x=Math.abs(k-pagAct);if(x<d){d=x;n=k}});cola.delete(n);
 ocupado=true;pintar(n).finally(()=>{ocupado=false;bombear()})}
const soltar=cv=>{if(cv){cv.width=cv.height=0;cv.remove()}};
/* entre tramo y tramo de PDF.js se cede el turno; si la página va lanzada, se espera a que frene */
const ceder=seguir=>{const paso=()=>deprisa()?setTimeout(paso,100):seguir();setTimeout(paso,0)};

async function pintar(n){if(pintadas.has(n))return;const el=pgs[n-1],tarea={cancel:null};pintadas.set(n,tarea);
 try{const page=await pdf.getPage(n);if(pintadas.get(n)!==tarea)return;
  const vp1=page.getViewport({scale:1}),css=parseFloat(el.style.width)/vp1.width;
  /* resolución: la densidad real de la pantalla (hasta 3 en el celular) con un tope de memoria por página */
  const cel=movil.matches,tope=cel?6e6:16e6;let dpr=Math.min(cel?3:2,devicePixelRatio||1);const mp=vp1.width*vp1.height*(css*dpr)**2;if(mp>tope)dpr*=Math.sqrt(tope/mp);
  const vp=page.getViewport({scale:css*dpr}),cv=document.createElement('canvas');cv.width=Math.floor(vp.width);cv.height=Math.floor(vp.height);
  const rt=page.render({canvasContext:cv.getContext('2d',{alpha:false}),viewport:vp});rt.onContinue=ceder;tarea.cancel=()=>rt.cancel();
  await rt.promise;if(pintadas.get(n)!==tarea){soltar(cv);return}soltar(el.querySelector('canvas'));el.prepend(cv);tarea.cancel=null;
  enReposo(()=>capaTexto(n,page,css,tarea),1500);
 }catch(e){if(pintadas.get(n)===tarea)pintadas.delete(n)}}
async function capaTexto(n,page,css,tarea){if(pintadas.get(n)!==tarea)return;const el=pgs[n-1];
 try{const tl=document.createElement('div');tl.className='textLayer';el.style.setProperty('--scale-factor',css);
  const capa=new pdfjs.TextLayer({textContentSource:page.streamTextContent(),container:tl,viewport:page.getViewport({scale:css})});tarea.cancel=()=>capa.cancel();
  await capa.render();if(pintadas.get(n)!==tarea)return;el.querySelector('.textLayer')?.remove();el.append(tl);tarea.cancel=null;if(busq)resaltar(n)}
 catch(e){}}
function despintar(n){cola.delete(n);const t=pintadas.get(n);if(t){try{t.cancel?.()}catch(_){}pintadas.delete(n)}const el=pgs[n-1];soltar(el.querySelector('canvas'));el.querySelector('.textLayer')?.remove()}

/* ---------- navegación y zoom ---------- */
function irPagina(n,suave){if(!pdf){abrir(n);return}if(!pgs.length)return;
 n=Math.max(1,Math.min(pdf.numPages,n|0||1));pagAct=n;$('#pgi').value=n;loc(n);
 ctx.salto();pgs[n-1].scrollIntoView({block:'start',behavior:suave&&!ctx.reduce()?'smooth':'instant'});
 history.replaceState(null,'',`${qs}&vista=original#pagina-${n}`)}
$('#pPrev').addEventListener('click',()=>irPagina(pagAct-1));$('#pNext').addEventListener('click',()=>irPagina(pagAct+1));
$('#pgi').addEventListener('change',e=>irPagina(+e.target.value));
/* zoom con un punto fijo: lo que está bajo los dedos (o en el centro de la pantalla) se queda en su sitio */
function setZoom(z,fx=innerWidth/2,fy=innerHeight*.4,forzar){if(!pdf||!pgs.length)return;z=Math.max(ZS[0],Math.min(ZS[ZS.length-1],Math.round(z*100)/100));if(z===zoom&&!forzar)return;
 const el=document.elementFromPoint(fx,fy)?.closest('.pg')||pgs[pagAct-1],r=el.getBoundingClientRect(),rx=(fx-r.left)/r.width,ry=(fy-r.top)/r.height;
 zoom=z;ctx.salto();maquetar();
 const r2=el.getBoundingClientRect(),sc=$('#pscroll');scrollBy(0,r2.top+ry*r2.height-fy);sc.scrollLeft+=r2.left+rx*r2.width-fx}
$('#zMas').addEventListener('click',()=>setZoom(ZS.find(z=>z>zoom+.001)||zoom));
$('#zMenos').addEventListener('click',()=>setZoom([...ZS].reverse().find(z=>z<zoom-.001)||zoom));
$('#zAj').addEventListener('click',()=>setZoom(1));$('#zv').addEventListener('click',()=>setZoom(1));
let rz;addEventListener('resize',()=>{if(!pdf||!enVista()||!pgs.length)return;clearTimeout(rz);rz=setTimeout(()=>{if(Math.abs(anchoUtil()*zoom-parseFloat(pgs[0].style.width))>4)setZoom(zoom,undefined,undefined,true)},250)});

/* ---------- búsqueda: el texto de cada página se extrae una vez y se listan las páginas con coincidencias ---------- */
async function buscar(raw){try{await cargar()}catch(e){return}
 const terms=[...new Set(norm(raw).split(/[^a-z0-9ñ]+/).filter(w=>w.length>1))];if(!terms.length)return;
 $('#res').innerHTML=`<div class="rbox"><h2><span>Buscando en ${pdf.numPages} páginas…</span></h2></div>`;
 if(!textos){const t=[];for(let i=1;i<=pdf.numPages;i++){const tc=await(await pdf.getPage(i)).getTextContent();t.push(tc.items.map(x=>x.str+(x.hasEOL?' ':'')).join('').replace(/\s+/g,' '))}textos=t}
 const hits=[];textos.forEach((t,i)=>{const n=norm(t);if(terms.every(w=>n.includes(w))){const j=Math.max(0,n.indexOf(terms[0])-50),s=t.slice(j,j+150);hits.push({p:i+1,s})}});
 busq=terms;pintadas.forEach((_,k)=>resaltar(k));
 $('#res').innerHTML=`<div class="rbox"><h2><span>${hits.length?`«${esc(raw)}» aparece en ${hits.length} ${hits.length===1?'página':'páginas'} del original`:`Sin resultados para «${esc(raw)}» en el original.`}</span><button class="btn ghost" type="button" data-close-res>Cerrar</button></h2>${hits.length?`<ol>${hits.map(h=>`<li><button type="button" data-rpag="${h.p}"><b>Página ${h.p}</b><span>…${ctx.deco(h.s,terms,0,h.s.length)}…</span></button></li>`).join('')}</ol>`:''}</div>`}
function resaltar(n){const tl=pgs[n-1]?.querySelector('.textLayer');if(!tl)return;tl.querySelectorAll('span').forEach(s=>{const t=norm(s.textContent);s.classList.toggle('hit',!!busq&&busq.some(w=>t.includes(w)))})}
function limpiar(){busq=null;pintadas.forEach((_,k)=>resaltar(k))}

/* ---------- celular: pellizcar, doble toque y un toque para las barras ---------- */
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
  tapT=now;tapX=t.x;tapY=t.y;clearTimeout(unoT);unoT=setTimeout(()=>{if(movil.matches&&getSelection().isCollapsed)ctx.barras(root.classList.contains('sin-barras'))},330)});
 psc.addEventListener('touchcancel',fin);
 /* Safari en iPhone: sin esto, pellizcar ampliaría toda la página en vez del documento */
 psc.addEventListener('gesturestart',e=>e.preventDefault());}

return {abrir,irPagina,buscar,limpiar,pagina:()=>pagAct};
}

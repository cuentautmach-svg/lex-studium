/* Lex Studium · utilidades compartidas por todas las páginas (sin dependencias) */
export const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* búsqueda sin tildes ni mayúsculas */
export const norm=s=>String(s).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
export const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
export const hoy=()=>new Date().toISOString().slice(0,10);
export const fechaES=s=>s?s.split('-').reverse().join('/'):'';
const MESES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
export const fechaLarga=d=>`${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`;
/* copia guardada por sw.js: la fecha en que se guardó (cabecera x-lex-guardado); null si la respuesta viene de la red */
export const guardadoEn=r=>{const g=r&&r.headers&&r.headers.get('x-lex-guardado'),d=g?new Date(g):null;return d&&!isNaN(d)?d:null};
export const toast=(m,ms=2200)=>{const t=$('#toast');if(!t)return;t.textContent=m;t.classList.add('on');clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.remove('on'),ms)};
/* trabajo que puede esperar a que el navegador esté libre (Safari no tiene requestIdleCallback) */
/* sin requestIdleCallback (Safari) se da un plazo real de 12 ms: con un plazo que nunca se agotaba, el lector pintaba todo el texto de una vez */
export const enReposo=(fn,timeout=2000)=>'requestIdleCallback' in window?requestIdleCallback(fn,{timeout}):setTimeout(()=>{const fin=performance.now()+12;fn({timeRemaining:()=>Math.max(0,fin-performance.now()),didTimeout:false})},20);
/* lo que cada estudiante guarda en este navegador: localStorage con el prefijo lexv2. y valores JSON */
/* Si el navegador no deja guardar (espacio lleno, modo privado estricto, almacenamiento bloqueado), set devuelve false y se
   avisa una vez cada pocos segundos. El aviso se muestra después de cualquier «Guardado» del mismo gesto, para que no quede
   tapado por él: antes el fallo era silencioso y la persona creía tener guardado lo que se perdía al cerrar. */
let ultFallo=0;
const falloGuardado=()=>{const t=Date.now();if(t-ultFallo<8000)return;ultFallo=t;
 setTimeout(()=>toast('No se pudo guardar en este navegador: el espacio está lleno o el navegador lo bloquea. Descarga una copia en Mi espacio › Copia de mis datos.',7000),0)};
export const store={get(k,d){try{const v=JSON.parse(localStorage.getItem('lexv2.'+k));return v??d}catch(e){return d}},
 set(k,v){try{localStorage.setItem('lexv2.'+k,JSON.stringify(v));return true}catch(e){falloGuardado();return false}}};
/* lectura sin conexión: registra sw.js (la red manda; sin conexión se sirve lo ya abierto) y avisa mientras no hay red.
   copiaDe(fecha) añade al aviso la fecha de los datos guardados que se están mostrando, y lo muestra aunque el navegador
   crea tener red (una red que no responde también hace que se sirva la copia).
   En las pruebas automáticas no se registra, salvo que la prueba lo pida, para que sus simulaciones de red sigan valiendo. */
let copia=null,verRed=()=>{};
export function copiaDe(fecha){if(!fecha||(copia&&copia<=fecha))return;copia=fecha;verRed(true)}
export function sinConexion(){
 let prueba=false;try{prueba=!!localStorage.getItem('lex.pruebaSW')}catch(e){}
 if('serviceWorker' in navigator&&(!navigator.webdriver||prueba)&&(location.protocol==='https:'||/^(localhost|127\.0\.0\.1)$/.test(location.hostname)))
  addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}),{once:true});
 let el=null;
 const ver=forzar=>{if(navigator.onLine&&forzar!==true){el?.remove();el=null;return}
  if(!el){el=document.createElement('p');el.className='sin-red';el.setAttribute('role','status');document.body.append(el)}
  el.textContent=copia?`${navigator.onLine?'Sin respuesta de la red':'Sin conexión'}. Ves los datos guardados en este dispositivo el ${fechaLarga(copia)}; pueden haber cambiado después.`
   :'Sin conexión. Puedes seguir con lo que ya abriste en este dispositivo; lo demás se cargará al volver la red.'};
 verRed=ver;addEventListener('online',ver);addEventListener('offline',ver);ver();
}

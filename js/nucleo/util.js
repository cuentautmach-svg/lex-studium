/* Lex Studium · utilidades compartidas por todas las páginas (sin dependencias) */
export const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* búsqueda sin tildes ni mayúsculas */
export const norm=s=>String(s).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
export const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
export const hoy=()=>new Date().toISOString().slice(0,10);
export const fechaES=s=>s?s.split('-').reverse().join('/'):'';
export const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.remove('on'),2200)};
/* trabajo que puede esperar a que el navegador esté libre (Safari no tiene requestIdleCallback) */
/* sin requestIdleCallback (Safari) se da un plazo real de 12 ms: con un plazo que nunca se agotaba, el lector pintaba todo el texto de una vez */
export const enReposo=(fn,timeout=2000)=>'requestIdleCallback' in window?requestIdleCallback(fn,{timeout}):setTimeout(()=>{const fin=performance.now()+12;fn({timeRemaining:()=>Math.max(0,fin-performance.now()),didTimeout:false})},20);
/* lo que cada estudiante guarda en este navegador: localStorage con el prefijo lexv2. y valores JSON */
export const store={get(k,d){try{const v=JSON.parse(localStorage.getItem('lexv2.'+k));return v??d}catch(e){return d}},set(k,v){try{localStorage.setItem('lexv2.'+k,JSON.stringify(v))}catch(e){}}};

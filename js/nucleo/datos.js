/* Lex Studium · núcleo de datos personales: un solo lugar para leer, guardar y validar lo que cada estudiante guarda en
   este navegador (localStorage, prefijo lexv2.). La biblioteca, el lector y las herramientas futuras usan estas mismas reglas,
   así una copia exportada desde una página siempre se puede importar en otra sin perder notas, favoritos ni colecciones. */
import {store} from './util.js';
export {store};
/* ---------- validación de datos locales (copias importadas, migración, almacenamiento) ---------- */
/* partes: art-12, dt-3, dd… y, en las compilaciones de Lex Studium, art-75-8, art-678-a, dt2-1, preambulo, cierre. Se admite
   cualquier nombre de esa forma (letras, cifras y guiones), no solo los de hoy: si una compilación futura nombra sus partes de
   otra manera, sus marcadores, subrayados y notas no se descartan al validar una copia o al guardar. */
const PID=/^[a-z][a-z0-9]{0,15}(-[a-z0-9]{1,8}){0,4}$/;
const ID_RE=/^(n\d{1,3}|t-[a-z0-9]{1,24})$/,IMG_RE=/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
const str=(v,max)=>typeof v==='string'?v.slice(0,max):'';
const safeImg=v=>typeof v==='string'&&v.length<3e6&&IMG_RE.test(v)?v:'';
const idList=(v,max=2000)=>Array.isArray(v)?[...new Set(v.filter(x=>typeof x==='string'&&ID_RE.test(x)))].slice(0,max):[];
const clean={
 profile(v){const o=v&&typeof v==='object'&&!Array.isArray(v)?v:{},r={};[['name',80],['inst',120],['sem',40],['interest',120],['bio',600]].forEach(([k,m])=>{const t=str(o[k],m);if(t)r[k]=t});const a=safeImg(o.avatar),c=safeImg(o.cover);if(a)r.avatar=a;if(c)r.cover=c;return r},
 ucols(v){if(!Array.isArray(v))return[];const seen=new Set();return v.filter(c=>c&&typeof c==='object'&&typeof c.id==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(c.id)&&typeof c.n==='string'&&c.n.trim()&&!seen.has(c.id)&&seen.add(c.id)).slice(0,200).map(c=>({id:c.id,n:c.n.trim().slice(0,120),ids:idList(c.ids,2000)}))},
 favs:v=>idList(v,2000),recent:v=>idList(v,12),
 view:v=>['grid','shelf','list'].includes(v)?v:undefined,
 theme:v=>['light','dark'].includes(v)?v:undefined,
 motion:v=>v==='reduce'||v===''?v:undefined,
 migrated:v=>typeof v==='boolean'?v:undefined,
 lectura(v){return porNorma(v,x=>typeof x==='string'&&PID.test(x)?x:undefined)},
 lectorfs:v=>[16,17,18,19,20,22,24].includes(v)?v:undefined,
 /* datos del lector (lector.html): página del original, marcadores, subrayados, notas por artículo y preferencias */
 lecturapag(v){return porNorma(v,x=>Number.isInteger(x)&&x>0&&x<10000?x:undefined)},
 marcadores(v){return porNorma(v,x=>Array.isArray(x)?[...new Set(x.filter(p=>typeof p==='string'&&PID.test(p)))].slice(0,3000):undefined)},
 /* un color que esta versión no conozca (de una copia hecha con una versión futura) se lee como amarillo: el subrayado no se pierde */
 subrayados(v){return porNorma(v,x=>Array.isArray(x)?x.filter(h=>h&&typeof h==='object'&&typeof h.k==='string'&&/^[a-z0-9]{1,24}$/.test(h.k)&&typeof h.a==='string'&&PID.test(h.a)&&[h.i,h.s,h.e].every(n=>Number.isInteger(n)&&n>=0&&n<1e6)&&h.e>h.s).slice(0,5000).map(h=>{const o={k:h.k,a:h.a,i:h.i,s:h.s,e:h.e,c:['am','ve','az','ro'].includes(h.c)?h.c:'am',t:str(h.t,600),f:str(h.f,10)};const n=str(h.n,20000);if(n)o.n=n;return o}):undefined)},
 notasart(v){return porNorma(v,x=>{if(!x||typeof x!=='object'||Array.isArray(x))return undefined;const r={};Object.entries(x).slice(0,3000).forEach(([p,n])=>{const t=n&&str(n.t,20000);if(PID.test(p)&&t)r[p]={t,f:str(n.f,10)}});return r})},
 lectorpref(v){if(!v||typeof v!=='object'||Array.isArray(v))return undefined;const r={};
  if([15,16,17,18,19,20,22,24,26].includes(v.fs))r.fs=v.fs;if(['1.45','1.62','1.8'].includes(v.lh))r.lh=v.lh;if(['serif','sans'].includes(v.fam))r.fam=v.fam;
  if(['estrecho','normal','amplio'].includes(v.ancho))r.ancho=v.ancho;if(['auto','papel','sepia','noche'].includes(v.tema))r.tema=v.tema;if(typeof v.cita==='boolean')r.cita=v.cita;return r}};
/* partes de una norma en el lector: art-66, dt-5, rt-3, dg-1, dr-2, dd-1, df-1 o una disposición única (dd, df) */
function porNorma(v,f){if(!v||typeof v!=='object'||Array.isArray(v))return undefined;const r={};Object.entries(v).slice(0,2000).forEach(([k,x])=>{if(/^(n\d{1,3}|t-[a-z0-9]{1,24})(@lex)?$/.test(k)){const c=f(x);if(c!==undefined)r[k]=c}});return r}
const cleanEntry=(k,v)=>{if(Object.hasOwn(clean,k))return clean[k](v);const m=/^note\.(.+)$/.exec(k);if(m&&ID_RE.test(m[1])&&typeof v==='string')return v.slice(0,200000);return undefined};
export {PID,ID_RE,str,safeImg,idList,clean,porNorma,cleanEntry};
/* normas cuya compilación propia de Lex Studium, aprobada y publicada, es la vista principal del lector (?n=<id>); el texto
   de la fuente documental (p. ej., la edición de 2011 de la Asamblea Nacional) queda en ?n=<id>&ed=fuente */
export const PRINCIPAL=new Set(['n1']);
/* normas con texto propio en el lector: las declara biblioteca/textos/indice.json, sin tocar el código para añadir una */
let textos=null;
export const cargarTextos=()=>textos||(textos=fetch('biblioteca/textos/indice.json').then(r=>r.ok?r.json():{textos:[]}).then(j=>(j.textos||[]).map(t=>t.id).filter(id=>/^n\d{1,3}$/.test(id))).catch(()=>[]));

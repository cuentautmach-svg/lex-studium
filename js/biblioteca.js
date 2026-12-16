/* Lex Studium · biblioteca: estantería, escenario del libro, catálogo, ficha y Mi espacio (módulo; sin scripts en línea por la CSP).
   Comparte con el lector el núcleo de js/nucleo: utilidades, datos personales y nombres de las partes de una norma. */
import {$,$$,esc,norm,toast} from './nucleo/util.js';
import {store,PID,ID_RE,str,safeImg,idList,clean,cleanEntry,cargarTextos} from './nucleo/datos.js';
import {etiquetaId} from './nucleo/etiquetas.js';
/* normas con texto en el lector: se leen de biblioteca/textos/indice.json al arrancar */
let TEXTOS=[];
let reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const sysReduce=reduce;
const fine=matchMedia('(hover: hover) and (pointer: fine)').matches;

/* grain texture shared by spines and covers */
{const c=document.createElement('canvas');c.width=c.height=110;const x=c.getContext('2d'),im=x.createImageData(110,110);for(let i=0;i<im.data.length;i+=4){const v=Math.random()*255|0;im.data[i]=im.data[i+1]=im.data[i+2]=v;im.data[i+3]=34}x.putImageData(im,0,0);
 /* Se publica como URL blob: corta. Una URL data: de ~22 KB en una variable CSS triplicaba el tiempo de cada recálculo de estilo. */
 const set=u=>document.documentElement.style.setProperty('--noise',`url(${u})`);
 if(c.toBlob&&window.URL&&URL.createObjectURL)c.toBlob(b=>set(b?URL.createObjectURL(b):c.toDataURL()));else set(c.toDataURL())}

/* ---------- materias: cloth colour, cover art, call-number code ---------- */
const AREA={
 'Constitucional':{c:'#1B2A6B',art:'estado',code:'CON'},
 'Civil':{c:'#1F5E4E',art:'red',code:'CIV'},
 'Penal':{c:'#6E1A24',art:'umbral',code:'PEN'},
 'Procesal':{c:'#34404F',art:'escala',code:'PRO'},
 'Judicial':{c:'#2A3445',art:'escala',code:'JUD'},
 'Niñez':{c:'#D0604E',art:'cometa',code:'NIÑ'},
 'Laboral':{c:'#C35F2A',art:'obra',code:'LAB'},
 'Administrativo':{c:'#4B3F78',art:'columnas',code:'ADM'},
 'Público':{c:'#35546E',art:'columnas',code:'PÚB'},
 'Contratación':{c:'#5D5240',art:'columnas',code:'CTR'},
 'Financiero':{c:'#24475E',art:'barras',code:'FIN'},
 'Tributario':{c:'#6B672A',art:'barras',code:'TRI'},
 'Mercantil':{c:'#1E6F7F',art:'puerto',code:'MER'},
 'Ambiental':{c:'#2E6A3B',art:'paisaje',code:'AMB'},
 'Tecnología':{c:'#23272F',art:'circuito',code:'TEC'},
 'Electoral':{c:'#5A2A55',art:'urna',code:'ELE'},
 'Educación':{c:'#383E8C',art:'abierto',code:'EDU'},
 'Consumidor':{c:'#B7881F',art:'mercado',code:'CNS'},
 'Derechos':{c:'#8E2150',art:'personas',code:'DER'},
 'General':{c:'#3A3D44',art:'archivo',code:'GEN'},
 'Internacional':{c:'#1F4E8C',art:'globo',code:'INT'}};
const ORGC={ONU:'#1F5E9E',OEA:'#7A2E3B',OIT:'#A9532A',CAN:'#2E6B4F',HCCH:'#3B4060'};

/* treaties: proposed additions, Ecuador's status still to be verified with each depositary */
const TRE=[
{k:'cadh',t:'Convención Americana sobre Derechos Humanos',ab:'CADH',org:'OEA',sub:'Derechos humanos',ad:'1969-11-22',pl:'San José de Costa Rica',kw:'pacto de san jose corte interamericana'},
{k:'belem',t:'Convención Interamericana para Prevenir, Sancionar y Erradicar la Violencia contra la Mujer',ab:'Belém do Pará',org:'OEA',sub:'Derechos humanos',ad:'1994-06-09',pl:'Belém do Pará',kw:'violencia mujer'},
{k:'pidcp',t:'Pacto Internacional de Derechos Civiles y Políticos',ab:'PIDCP',org:'ONU',sub:'Derechos humanos',ad:'1966-12-16',pl:'Nueva York',kw:'derechos civiles politicos'},
{k:'pidesc',t:'Pacto Internacional de Derechos Económicos, Sociales y Culturales',ab:'PIDESC',org:'ONU',sub:'Derechos humanos',ad:'1966-12-16',pl:'Nueva York',kw:'derechos sociales'},
{k:'cdn',t:'Convención sobre los Derechos del Niño',ab:'CDN',org:'ONU',sub:'Niñez',ad:'1989-11-20',pl:'Nueva York',kw:'ninos interes superior'},
{k:'cedaw',t:'Convención sobre la eliminación de todas las formas de discriminación contra la mujer',ab:'CEDAW',org:'ONU',sub:'Derechos humanos',ad:'1979-12-18',pl:'Nueva York',kw:'discriminacion mujer'},
{k:'cvdt',t:'Convención de Viena sobre el Derecho de los Tratados',ab:'CVDT',org:'ONU',sub:'Derecho de los tratados',ad:'1969-05-23',pl:'Viena',kw:'tratados reservas pacta sunt servanda'},
{k:'c169',t:'Convenio sobre pueblos indígenas y tribales, 1989 (núm. 169)',ab:'C169',org:'OIT',sub:'Trabajo',ad:'1989-06-27',pl:'Ginebra',kw:'pueblos indigenas consulta previa'},
{k:'c87',t:'Convenio sobre la libertad sindical y la protección del derecho de sindicación, 1948 (núm. 87)',ab:'C87',org:'OIT',sub:'Trabajo',ad:'1948-07-09',pl:'San Francisco',kw:'sindicatos'},
{k:'cartagena',t:'Acuerdo de Integración Subregional Andino (Acuerdo de Cartagena)',ab:'Cartagena',org:'CAN',sub:'Integración',ad:'1969-05-26',pl:'Bogotá',kw:'comunidad andina integracion'},
{k:'apost',t:'Convención por la que se suprime el requisito de legalización de los documentos públicos extranjeros',ab:'Apostilla',org:'HCCH',sub:'Derecho internacional privado',ad:'1961-10-05',pl:'La Haya',kw:'apostilla legalizacion'},
{k:'sustr',t:'Convenio sobre los aspectos civiles de la sustracción internacional de menores',ab:'Sustracción',org:'HCCH',sub:'Derecho internacional privado',ad:'1980-10-25',pl:'La Haya',kw:'restitucion menores'}];
/* títulos breves para el lomo (nombres de uso común; el título completo sigue en la ficha y en aria-label) */
const TST={cadh:'Convención Americana',belem:'Belém do Pará',pidcp:'Civiles y Políticos',pidesc:'Económicos, Sociales y Culturales',cdn:'Derechos del Niño',cedaw:'Discriminación contra la mujer',cvdt:'Derecho de los Tratados',c169:'Pueblos indígenas y tribales',c87:'Libertad sindical',cartagena:'Acuerdo de Cartagena',apost:'Convenio de la Apostilla',sustr:'Sustracción de menores'};
const ORGN={ONU:'Naciones Unidas',OEA:'Organización de los Estados Americanos',OIT:'Organización Internacional del Trabajo',CAN:'Comunidad Andina',HCCH:'Conferencia de La Haya de Derecho Internacional Privado'};
const DEP={ONU:'Secretario General de las Naciones Unidas',OEA:'Secretaría General de la OEA',OIT:'Director General de la OIT',HCCH:'Ministerio de Asuntos Exteriores de los Países Bajos'};
const SRC={ONU:['Colección de Tratados de las Naciones Unidas','https://treaties.un.org'],OEA:['Tratados multilaterales de la OEA','https://www.oas.org/es/sla/ddi/tratados_multilaterales_interamericanos.asp'],OIT:['NORMLEX (OIT)','https://normlex.ilo.org'],HCCH:['Tablas de estado de la HCCH','https://www.hcch.net'],CAN:['Comunidad Andina','https://www.comunidadandina.org']};

/* Constitution timeline: reference data, flagged until checked against the Registro Oficial */
const CRE=[
 {k:'ap',l:'Aprobación',d:'2008-07-24',t:'Asamblea Constituyente, Montecristi',s:'ref'},
 {k:'rf',l:'Referéndum aprobatorio',d:'2008-09-28',t:'El texto se aprueba en las urnas',s:'ref'},
 {k:'pu',l:'Publicación',d:'2008-10-20',t:'Registro Oficial N.º 449',s:'ref'},
 {k:'vi',l:'Entrada en vigor',d:'2008-10-20',t:'Desde su publicación en el Registro Oficial',s:'ref'},
 {k:'re',l:'Enmiendas de la Asamblea Nacional',d:'2015-12-21',t:'Registro Oficial, Suplemento N.º 653',s:'ref'},
 {k:'re',l:'Referéndum y consulta popular',d:'2018-02-04',t:'Enmiendas aprobadas en las urnas; su publicación está pendiente de verificación',s:'pend'},
 {k:'cc',l:'Control constitucional',d:'2018-08-01',t:'Sentencia N.º 018-18-SIN-CC: inconstitucionalidad por la forma de las enmiendas de 2015',s:'ref'}];
const KC={ap:'var(--ink)',rf:'#3d5bd8',pu:'var(--acc)',vi:'var(--ok)',re:'var(--ref)',cc:'#8a63e0',corte:'var(--mute)'};

/* ---------- cómo citar y reportar errores ---------- */
const SITE='https://cuentautmach-svg.github.io/lex-studium/',REPO='cuentautmach-svg/lex-studium';
const MESL=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const largo=dt=>`${dt.getDate()} de ${MESL[dt.getMonth()]} de ${dt.getFullYear()}`;
const isoLargo=s=>{const [y,m,d]=s.split('-').map(Number);return largo(new Date(y,m-1,d))};
/* Cita de la norma: solo con datos que Lex Studium tiene; lo demás queda marcado para completar con la fuente oficial */
function citaNorma(d){const sig=d.ab?` (${d.ab})`:'';
 if(d.org&&d.v&&d.v.consentimiento.fecha){const c=d.v.consentimiento;return{t:`${d.t}${sig}. Adoptado en ${d.pl} el ${isoLargo(d.ad)}. ${c.tipo.charAt(0).toUpperCase()+c.tipo.slice(1)} del Ecuador: ${isoLargo(c.fecha)}, según el depositario. [Publicación en el Registro Oficial: por completar].`,s:'ref',n:'La fecha de ratificación o adhesión está confirmada en el depositario; el lugar y la fecha de adopción son referencia por cotejar.'}}
 if(!d.org&&d.v&&d.v.publicacion&&d.v.publicacion.estado!=='pend'){const p=d.v.publicacion,u=d.v.ultima_reforma_conocida;
  return{t:`Ecuador. ${d.t}${sig}. ${roTxt(p.registro)}, ${isoLargo(p.fecha)}. ${u.estado==='ok'?`Última reforma: ${roTxt(u.registro)}, ${isoLargo(u.fecha)}.`:'[Última reforma: por completar con el Registro Oficial].'}`,s:p.estado,n:p.estado==='ok'?'Publicación confirmada en el sumario del Registro Oficial.':'Número y fecha del Registro Oficial: referencia por cotejar.'}}
 if(d.org)return{t:`${d.t}${sig}. Adoptado en ${d.pl} el ${isoLargo(d.ad)}. [Firma, ratificación o adhesión del Ecuador y su publicación: por completar con el depositario y el Registro Oficial].`,s:'ref',n:'Lugar y fecha de adopción: referencia por cotejar. La situación del Ecuador está pendiente de verificación.'};
 if(d.n===1)return{t:`Ecuador. ${d.t}. Registro Oficial n.º 449, 20 de octubre de 2008. [Última reforma: por completar con el Registro Oficial].`,s:'ref',n:'Número y fecha del Registro Oficial: referencia por cotejar. La última reforma está pendiente de verificación.'};
 return{t:`Ecuador. ${d.t}${sig}. Registro Oficial [tipo, número y fecha de publicación: por completar]. [Última reforma: por completar].`,s:'pend',n:'Lex Studium aún no ha verificado la publicación en el Registro Oficial de esta norma.'}}
const citaLex=d=>`Lex Studium. (s. f.). ${d.t}: ficha documental. Recuperado el ${largo(new Date())}, de ${SITE}#ficha-${d.id}`;
const reportUrl=d=>`https://github.com/${REPO}/issues/new?`+new URLSearchParams({template:'error-en-ficha.yml',title:`Error en ficha: ${d.ab||d.t}`,ficha:`${d.t} (${d.id}) · ${SITE}#ficha-${d.id}`});
async function copiar(txt,ok){try{await navigator.clipboard.writeText(txt);toast(ok)}catch(_){const t=document.createElement('textarea');t.value=txt;t.setAttribute('readonly','');t.style.cssText='position:fixed;opacity:0';document.body.appendChild(t);t.select();let done=false;try{done=document.execCommand('copy')}catch(e){}t.remove();toast(done?ok:'No se pudo copiar: selecciona el texto y cópialo a mano')}}
const MES=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const fmt=s=>{const [y,m,d]=s.split('-').map(Number);return `${d} ${MES[m-1]} ${y}`};
const host=u=>{try{return new URL(u).hostname.replace(/^www\d?\./,'')}catch(e){return ''}};

/* ---------- colour + random helpers ---------- */
const hash=s=>{let h=7;for(const ch of s)h=(h*31+ch.charCodeAt(0))%2147483647;return h||1};
const rnd=seed=>{let s=seed;return()=>(s=s*16807%2147483647)/2147483647};
const rgb=h=>{let x=h.slice(1);if(x.length===3)x=x.replace(/./g,c=>c+c);const n=parseInt(x,16);return[n>>16,n>>8&255,n&255]};
const hex=a=>'#'+a.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
const mix=(a,b,t)=>{const A=rgb(a),B=rgb(b);return hex(A.map((v,i)=>v+(B[i]-v)*t))};
const lum=h=>{const [r,g,b]=rgb(h);return(r*299+g*587+b*114)/1000};

/* ---------- data model ---------- */
let ALL=[],byId={};
function build(cat,ver){
 const nat=cat.normas.map(x=>{const m=x.title.match(/\(([A-ZÁÉÍÓÚÑ]{2,})\)\s*$/);const t=m?x.title.replace(/\s*\([^)]*\)\s*$/,''):x.title;
  return{id:'n'+x.n,n:x.n,ft:x.title,t,ab:m?m[1]:'',area:x.area,ty:x.type,desc:x.description,url:x.url,pdf:x.pdf,edition:x.edition,note:x.note,review:x.review,kind:/Jurisprudencia|Reglamento/.test(x.type)?'caja':'libro'}});
 const tr=TRE.map(x=>({id:'t-'+x.k,t:x.t,st:TST[x.k],ab:x.ab,area:'Internacional',ty:/^C\d/.test(x.ab)?'Convenio de la OIT':x.org==='HCCH'?'Convenio de La Haya':'Tratado multilateral',org:x.org,sub:x.sub,ad:x.ad,pl:x.pl,kw:x.kw,kind:'tratado',sit:'pend'}));
 ALL=[...nat,...tr];byId=Object.fromEntries(ALL.map(d=>[d.id,d]));
 /* datos verificados (biblioteca/verificacion.json): si faltan, la ficha conserva sus marcas de pendiente */
 const VN=ver?Object.fromEntries([...(ver.normas||[]),...(ver.tratados||[])].map(x=>[x.id,x])):{};
 ALL.forEach(d=>{const v=VN[d.id];if(v&&v.estado_ficha&&EST[v.estado_ficha.estado]){d.v=v;d.est=v.estado_ficha.estado}});
 /* posición dentro de su materia u organismo: da a cada libro una variante propia de tela y de ilustración */
 const cnt={};ALL.forEach(d=>{const k=d.org?'o:'+d.org:d.area;d.ai=cnt[k]=(cnt[k]??-1)+1});
}
const pal=d=>{const c0=d.org?ORGC[d.org]:AREA[d.area].c,c=d.ai?mix(c0,d.ai%2?'#000':'#fff',d.ai%2?.12:.07):c0,light=lum(c)>140;return{c,dk:mix(c,'#000',.45),dk2:mix(c,'#000',.7),lt:mix(c,'#fff',.25),lt2:mix(c,'#fff',.5),fg:light?'#1b150d':'#f5eedd',gold:light?'#1b150d':'#e6c57a',foil:light?'#1b150d':'#e9cf8e'}};

/* split a title into a small kicker and the main name, e.g. "Código del" / "Trabajo" */
function split(d){if(d.org)return{k:d.ty,n:d.t};const m=d.t.match(/^(Constitución de la|Código Orgánico(?: de la| del| de)?|Código(?: de la| del| de)?|Ley Orgánica(?: de las| de la| del| de los| de| para)?|Ley(?: de)?)\s+(.*)$/);
 if(m&&m[2])return{k:m[1],n:m[2].charAt(0).toUpperCase()+m[2].slice(1)};return{k:d.ty,n:d.t.charAt(0).toUpperCase()+d.t.slice(1)}}
const wrap=(s,max)=>{const out=[];let l='';for(const w of s.split(' ')){if((l+' '+w).trim().length>max&&l){out.push(l);l=w}else l=(l+' '+w).trim()}if(l)out.push(l);return out};

/* ---------- cover illustrations (each draws inside box b) ---------- */
const ART={
estado(b,R,p,id){const{x,y,w,h}=b;let g=`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#g${id})"/>`;const sx=x+w*.64,sy=y+h*.3,sr=w*.13;
 for(let i=6;i>0;i--)g+=`<circle cx="${sx}" cy="${sy}" r="${sr+i*7}" fill="none" stroke="${p.gold}" stroke-opacity="${(.05*i).toFixed(2)}"/>`;
 g+=`<circle cx="${sx}" cy="${sy}" r="${sr}" fill="${p.gold}"/>`;
 [[.52,p.lt,.2],[.62,p.c,.14],[.74,p.dk,.1]].forEach(([yy,col,amp],j)=>{let pts=`${x},${y+h} `;const n=5+j*2;for(let i=0;i<=n;i++){const px=x+i*w/n,py=y+h*yy-(i%2?R()*h*amp:R()*h*amp*.35)-(j===0&&i===2?h*.12:0);pts+=`${px.toFixed(1)},${py.toFixed(1)} `}g+=`<polygon points="${pts}${x+w},${y+h}" fill="${col}"/>`;if(j===0){}});
 const cx=x+w/2,cy=y+h+4;for(let r=0;r<5;r++){const rr=w*.18+r*9,n=9+r*3;for(let i=0;i<=n;i++){const a=Math.PI+Math.PI*i/n;g+=`<circle cx="${(cx+Math.cos(a)*rr).toFixed(1)}" cy="${(cy+Math.sin(a)*rr*.62).toFixed(1)}" r="2.1" fill="${r===0?p.gold:p.fg}" opacity="${r===0?1:.75}"/>`}}return g},
red(b,R,p){const{x,y,w,h}=b;let g=`<path d="M${x+w*.12} ${y+h*.42}L${x+w/2} ${y+h*.06}L${x+w*.88} ${y+h*.42}" fill="none" stroke="${p.gold}" stroke-width="2.4"/>`;
 const L=[[.38,.32],[.62,.32],[.28,.56],[.5,.56],[.72,.56],[.18,.82],[.38,.82],[.62,.82],[.82,.82]],E=[[0,1],[0,3],[1,3],[3,2],[3,4],[2,5],[2,6],[4,7],[4,8]];
 E.forEach(([a,c])=>g+=`<path d="M${x+w*L[a][0]} ${y+h*L[a][1]}L${x+w*L[c][0]} ${y+h*L[c][1]}" stroke="${p.fg}" stroke-opacity=".55" stroke-width="1.3"/>`);
 L.forEach(([a,c],i)=>g+=`<circle cx="${x+w*a}" cy="${y+h*c}" r="${i<2?11:i<5?9:7}" fill="${i<2?p.gold:i%2?p.lt:p.fg}" ${i>=5?`fill-opacity=".9"`:''}/>`);
 g+=`<circle cx="${x+w*.5}" cy="${y+h*.32}" r="26" fill="none" stroke="${p.fg}" stroke-opacity=".35"/>`;return g},
umbral(b,R,p,id){const{x,y,w,h}=b;const ax=x+w*.5,aw=w*.46,top=y+h*.12,bot=y+h*.9;let g=`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${p.dk}"/>`;
 g+=`<path d="M${ax-aw/2} ${bot}V${top+aw/2}A${aw/2} ${aw/2} 0 0 1 ${ax+aw/2} ${top+aw/2}V${bot}Z" fill="${p.dk2}"/>`;
 g+=`<polygon points="${ax-aw*.36},${top+aw*.3} ${ax+aw*.1},${top+aw*.2} ${x+w*.98},${y+h} ${x+w*.12},${y+h}" fill="url(#g${id})"/>`;
 for(let i=0;i<7;i++){const bx=ax-aw/2+aw*(i+1)/8;g+=`<path d="M${bx.toFixed(1)} ${top+(Math.abs(i-3)<2?0:8)}V${bot}" stroke="${p.fg}" stroke-opacity=".7" stroke-width="2.2"/>`}
 g+=`<path d="M${ax-aw/2} ${top+aw/2}H${ax+aw/2}" stroke="${p.fg}" stroke-opacity=".5" stroke-width="1.5"/><circle cx="${ax}" cy="${y+h*.62}" r="${w*.09}" fill="none" stroke="${p.gold}" stroke-width="2.4"/><path d="M${ax} ${y+h*.62-w*.05}v${w*.1}M${ax-w*.05} ${y+h*.62}h${w*.1}" stroke="${p.gold}" stroke-width="2"/>`;return g},
escala(b,R,p){const{x,y,w,h}=b;let g=`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${p.dk}"/>`;const cx=x+w/2;
 for(let i=0;i<9;i++){const t=i/9,ww=w*(.95-t*.6),yy=y+h*(.98-t*.5);g+=`<rect x="${(cx-ww/2).toFixed(1)}" y="${yy.toFixed(1)}" width="${ww.toFixed(1)}" height="${(h*.055).toFixed(1)}" fill="${mix(p.c,'#fff',.08+t*.35)}"/>`}
 const ty=y+h*.2,tw=w*.36;g+=`<polygon points="${cx-tw/2-6},${ty+8} ${cx},${ty-14} ${cx+tw/2+6},${ty+8}" fill="${p.lt2}"/>`;for(let i=0;i<5;i++)g+=`<rect x="${(cx-tw/2+i*tw/4.2).toFixed(1)}" y="${ty+10}" width="5" height="${h*.22}" fill="${p.lt2}"/>`;
 g+=`<rect x="${cx-7}" y="${ty+h*.1}" width="14" height="${h*.12}" fill="${p.gold}"/>`;return g},
cometa(b,R,p){const{x,y,w,h}=b;let g=`<circle cx="${x+w*.8}" cy="${y+h*.16}" r="${w*.1}" fill="${p.lt2}" fill-opacity=".7"/>`;const kx=x+w*.6,ky=y+h*.28,k=w*.17;
 g+=`<polygon points="${kx},${ky-k} ${kx+k*.75},${ky} ${kx},${ky+k*1.2} ${kx-k*.75},${ky}" fill="${p.fg}"/><path d="M${kx} ${ky-k}V${ky+k*1.2}M${kx-k*.75} ${ky}H${kx+k*.75}" stroke="${p.c}" stroke-width="1.4"/>`;
 g+=`<path d="M${kx} ${ky+k*1.2}C${kx-20} ${ky+k*2},${kx+16} ${ky+k*2.6},${kx-12} ${y+h*.8}" fill="none" stroke="${p.fg}" stroke-width="1.4" stroke-dasharray="3 3"/>`;
 [[.3,.88,13,24],[.46,.92,8,15]].forEach(([fx,fy,hr,bh])=>{const X=x+w*fx,Y=y+h*fy;g+=`<circle cx="${X}" cy="${Y-bh-hr}" r="${hr}" fill="${p.gold}"/><path d="M${X-hr} ${Y}V${Y-bh+hr/2}A${hr} ${hr} 0 0 1 ${X+hr} ${Y-bh+hr/2}V${Y}Z" fill="${p.fg}"/>`});
 g+=`<path d="M${x+w*.47} ${y+h*.8}L${kx-12} ${y+h*.8}" stroke="${p.fg}" stroke-width="1.2"/>`;for(let i=0;i<14;i++)g+=`<circle cx="${(x+R()*w).toFixed(1)}" cy="${(y+R()*h*.55).toFixed(1)}" r="${(1+R()*1.8).toFixed(1)}" fill="${p.fg}" opacity=".5"/>`;return g},
obra(b,R,p){const{x,y,w,h}=b;let g='';const gx=x+w*.82,gy=y+h*.3,gr=w*.32;
 for(let i=0;i<14;i++){const a=i/14*Math.PI*2;g+=`<rect x="${gx-5}" y="${gy-gr-9}" width="10" height="16" fill="${p.dk2}" transform="rotate(${(a*180/Math.PI).toFixed(1)} ${gx} ${gy})"/>`}
 g+=`<circle cx="${gx}" cy="${gy}" r="${gr}" fill="${p.dk2}"/><circle cx="${gx}" cy="${gy}" r="${gr*.4}" fill="${p.c}"/>`;
 g+=`<polygon points="${x},${y+h*.7} ${x+w},${y+h*.38} ${x+w},${y+h*.5} ${x},${y+h*.82}" fill="${p.fg}"/>`;
 for(let i=0;i<6;i++){const X=x+w*(.1+i*.15),Y=y+h*.97;g+=`<circle cx="${X}" cy="${Y-38}" r="6" fill="${p.dk2}"/><path d="M${X-7} ${Y}V${Y-24}A7 7 0 0 1 ${X+7} ${Y-24}V${Y}Z" fill="${p.dk2}"/><path d="M${X+6} ${Y-26}L${X+14} ${Y-40}" stroke="${p.dk2}" stroke-width="3"/>`}return g},
columnas(b,R,p){const{x,y,w,h}=b;let g=`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${p.dk}"/>`;const top=y+h*.16;
 g+=`<polygon points="${x+w*.06},${top+18} ${x+w/2},${top-14} ${x+w*.94},${top+18}" fill="${p.lt2}"/><rect x="${x+w*.06}" y="${top+20}" width="${w*.88}" height="8" fill="${p.lt}"/>`;
 const n=6;for(let i=0;i<n;i++){const cx=x+w*.14+i*(w*.72/(n-1)),cw=w*.075;g+=`<rect x="${(cx-cw/2).toFixed(1)}" y="${top+30}" width="${cw.toFixed(1)}" height="${(h*.56).toFixed(1)}" fill="url(#col${b.id})"/>`}
 for(let i=0;i<3;i++)g+=`<rect x="${x+w*(.04-i*.02)}" y="${top+30+h*.56+i*7}" width="${w*(.92+i*.04)}" height="7" fill="${mix(p.c,'#fff',.35-i*.08)}"/>`;return g},
barras(b,R,p){const{x,y,w,h}=b;let g='';for(let i=0;i<9;i++)g+=`<path d="M${x} ${y+h*(.1+i*.1)}H${x+w}" stroke="${p.fg}" stroke-opacity=".18"/>`;
 const n=5;for(let i=0;i<n;i++){const cx=x+w*(.16+i*.17),coins=3+Math.round(i*1.6+R()*2);for(let k=0;k<coins;k++){const cy=y+h*.94-k*9;g+=`<ellipse cx="${cx}" cy="${cy+3}" rx="${w*.07}" ry="4" fill="${p.dk}"/><ellipse cx="${cx}" cy="${cy}" rx="${w*.07}" ry="4" fill="${k===coins-1?p.gold:p.lt}"/>`}}
 g+=`<path d="M${x+w*.1} ${y+h*.62}L${x+w*.4} ${y+h*.48}L${x+w*.58} ${y+h*.52}L${x+w*.88} ${y+h*.2}" fill="none" stroke="${p.gold}" stroke-width="2.4"/><path d="M${x+w*.88} ${y+h*.2}l-12 2M${x+w*.88} ${y+h*.2}l-3 11" stroke="${p.gold}" stroke-width="2.4"/>`;return g},
puerto(b,R,p,id){const{x,y,w,h}=b;let g=`<rect x="${x}" y="${y}" width="${w}" height="${h*.6}" fill="url(#g${id})"/><rect x="${x}" y="${y+h*.6}" width="${w}" height="${h*.4}" fill="${p.dk}"/>`;
 for(let i=0;i<6;i++)g+=`<path d="M${x} ${y+h*(.64+i*.06)}h${w}" stroke="${p.lt}" stroke-opacity="${.35-i*.05}"/>`;
 const cols=[p.gold,p.lt2,p.fg,p.lt,p.dk2];for(let r=0;r<3;r++)for(let c=0;c<5-r;c++)g+=`<rect x="${x+w*.18+c*w*.13+r*w*.06}" y="${y+h*.52-r*h*.075}" width="${w*.12}" height="${h*.07}" fill="${cols[(r*2+c)%5]}" stroke="${p.dk2}" stroke-width=".8"/>`;
 g+=`<path d="M${x+w*.1} ${y+h*.6}L${x+w*.9} ${y+h*.6}L${x+w*.8} ${y+h*.68}L${x+w*.16} ${y+h*.68}Z" fill="${p.dk2}"/><path d="M${x+w*.86} ${y+h*.6}V${y+h*.12}H${x+w*.5}M${x+w*.86} ${y+h*.2}L${x+w*.6} ${y+h*.12}" stroke="${p.fg}" stroke-width="2" fill="none"/>`;return g},
paisaje(b,R,p,id){const{x,y,w,h}=b;let g=`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#g${id})"/><circle cx="${x+w*.3}" cy="${y+h*.22}" r="${w*.09}" fill="${p.lt2}"/>`;
 for(let j=0;j<4;j++){let d=`M${x} ${y+h}`;for(let i=0;i<=10;i++){const px=x+i*w/10,py=y+h*(.36+j*.12)+Math.sin(i*.9+j*1.7)*h*.05;d+=`L${px.toFixed(1)} ${py.toFixed(1)}`}g+=`<path d="${d}L${x+w} ${y+h}Z" fill="${mix(p.c,'#000',j*.14)}"/>`}
 g+=`<path d="M${x+w*.36} ${y+h}C${x+w*.42} ${y+h*.8},${x+w*.7} ${y+h*.78},${x+w*.62} ${y+h*.58}" fill="none" stroke="${p.lt2}" stroke-width="5" stroke-opacity=".7" stroke-linecap="round"/>`;
 const lx=x+w*.8,ly=y+h*.85;g+=`<path d="M${lx} ${ly}C${lx-30} ${ly-24},${lx-14} ${ly-62},${lx+10} ${ly-70}C${lx+18} ${ly-40},${lx+16} ${ly-14},${lx} ${ly}Z" fill="${p.gold}"/><path d="M${lx} ${ly}L${lx+6} ${ly-62}" stroke="${p.dk}" stroke-width="1.4"/>`;
 for(let i=1;i<5;i++)g+=`<path d="M${lx+1+i*1.2} ${ly-i*13}l${i%2?-9:9} -7" stroke="${p.dk}" stroke-width="1"/>`;return g},
circuito(b,R,p){const{x,y,w,h}=b;let g='';const cx=x+w/2,cy=y+h/2;for(let i=0;i<16;i++){const sx=cx+(R()-.5)*w*.2,sy=cy+(R()-.5)*h*.2,ex=x+R()*w,ey=y+R()*h,mx=R()<.5;g+=`<path d="M${sx.toFixed(1)} ${sy.toFixed(1)}${mx?`H${ex.toFixed(1)}V${ey.toFixed(1)}`:`V${ey.toFixed(1)}H${ex.toFixed(1)}`}" fill="none" stroke="#5fd0d8" stroke-opacity=".55" stroke-width="1.3"/><circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="3" fill="none" stroke="#5fd0d8" stroke-width="1.3"/>`}
 g+=`<rect x="${cx-w*.16}" y="${cy-w*.16}" width="${w*.32}" height="${w*.32}" rx="5" fill="${p.lt}" stroke="#5fd0d8" stroke-width="1.6"/><circle cx="${cx}" cy="${cy}" r="${w*.06}" fill="#5fd0d8"/>`;return g},
urna(b,R,p){const{x,y,w,h}=b;let g='';const bx=x+w*.22,by=y+h*.5,bw=w*.56,bh=h*.42;
 for(let i=0;i<4;i++){const px=x+w*(.28+i*.13),py=y+h*(.05+i*.07)+R()*10,a=(R()-.5)*30;g+=`<g transform="rotate(${a.toFixed(1)} ${px} ${py})"><rect x="${px-16}" y="${py-11}" width="32" height="22" fill="${p.fg}"/><path d="M${px-8} ${py}l5 5l11-11" fill="none" stroke="${p.c}" stroke-width="2.4"/></g>`}
 g+=`<polygon points="${bx},${by} ${bx+bw},${by} ${bx+bw-8},${by+bh} ${bx+8},${by+bh}" fill="${p.dk2}"/><polygon points="${bx-6},${by-14} ${bx+bw+6},${by-14} ${bx+bw},${by} ${bx},${by}" fill="${p.lt}"/><rect x="${bx+bw*.3}" y="${by-9}" width="${bw*.4}" height="4" fill="${p.dk2}"/>`;return g},
abierto(b,R,p){const{x,y,w,h}=b;let g='';const cx=x+w/2,by=y+h*.82;for(let i=0;i<24;i++){const a=-Math.PI*(i/23);g+=`<path d="M${cx} ${by}L${(cx+Math.cos(a)*w*.6).toFixed(1)} ${(by+Math.sin(a)*h*.75).toFixed(1)}" stroke="${p.gold}" stroke-opacity="${i%3?.18:.45}"/>`}
 for(let s of [-1,1])for(let i=0;i<5;i++)g+=`<path d="M${cx} ${by}C${cx+s*w*.12} ${by-h*(.1+i*.02)},${cx+s*w*.3} ${by-h*(.08+i*.02)},${cx+s*w*(.44-i*.01)} ${by-h*(.02+i*.035)}L${cx+s*w*(.44-i*.01)} ${by+4}C${cx+s*w*.3} ${by-4},${cx+s*w*.12} ${by-2},${cx} ${by+6}Z" fill="${mix('#f5eedd',p.c,i*.12)}" stroke="${p.dk}" stroke-width=".6"/>`;return g},
mercado(b,R,p){const{x,y,w,h}=b;let g='';const rx=x+w*.18,ry=y+h*.08,rw=w*.4,rh=h*.8;let zig='';for(let i=0;i<=8;i++)zig+=`L${rx+rw-i*rw/8} ${ry+rh+(i%2?6:0)}`;
 g+=`<path d="M${rx} ${ry}H${rx+rw}V${ry+rh}${zig}Z" fill="#f5eedd"/>`;for(let i=0;i<7;i++)g+=`<path d="M${rx+8} ${ry+16+i*15}H${rx+rw-(i%3?14:30)}" stroke="${p.dk}" stroke-width="2" stroke-opacity=".7"/>`;
 const bx=x+w*.52,by=y+h*.42;g+=`<path d="M${bx} ${by}H${bx+w*.36}L${bx+w*.32} ${y+h*.92}H${bx+w*.04}Z" fill="${p.dk2}"/><path d="M${bx+w*.1} ${by}V${by-14}A${w*.08} ${w*.08} 0 0 1 ${bx+w*.26} ${by-14}V${by}" fill="none" stroke="${p.dk2}" stroke-width="3"/>`;return g},
personas(b,R,p){const{x,y,w,h}=b;const cx=x+w/2,cy=y+h/2,r=Math.min(w,h)*.33;let g=`<circle cx="${cx}" cy="${cy}" r="${r*.55}" fill="${p.gold}"/><circle cx="${cx}" cy="${cy}" r="${r*1.32}" fill="none" stroke="${p.fg}" stroke-opacity=".25"/>`;
 const n=10;for(let i=0;i<n;i++){const a=i/n*Math.PI*2,X=cx+Math.cos(a)*r,Y=cy+Math.sin(a)*r,deg=a*180/Math.PI+90;g+=`<g transform="rotate(${deg.toFixed(1)} ${X.toFixed(1)} ${Y.toFixed(1)})"><circle cx="${X.toFixed(1)}" cy="${(Y-15).toFixed(1)}" r="6" fill="${p.fg}"/><path d="M${(X-7).toFixed(1)} ${(Y+12).toFixed(1)}V${(Y-2).toFixed(1)}A7 7 0 0 1 ${(X+7).toFixed(1)} ${(Y-2).toFixed(1)}V${(Y+12).toFixed(1)}Z" fill="${p.fg}"/></g>`}
 g+=`<circle cx="${cx}" cy="${cy}" r="${r*1.02}" fill="none" stroke="${p.fg}" stroke-width="2" stroke-dasharray="2 9"/>`;return g},
archivo(b,R,p){const{x,y,w,h}=b;let g='';for(let i=0;i<6;i++){const yy=y+h*(.15+i*.13),off=(i%3)*w*.18;g+=`<rect x="${x+w*.08}" y="${yy}" width="${w*.84}" height="${h*.2}" rx="3" fill="${mix('#efe7d4',p.c,.08*i)}" stroke="${p.dk}" stroke-width=".7"/><rect x="${x+w*.1+off}" y="${yy-8}" width="${w*.26}" height="10" rx="2" fill="${mix('#efe7d4',p.c,.08*i)}" stroke="${p.dk}" stroke-width=".7"/>`;for(let k=0;k<2;k++)g+=`<path d="M${x+w*.14} ${yy+10+k*7}H${x+w*(.6+R()*.25)}" stroke="${p.dk}" stroke-opacity=".5"/>`}return g},
globo(b,R,p){const{x,y,w,h}=b;const cx=x+w/2,cy=y+h*.5,r=Math.min(w,h)*.38;let g=`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${p.dk}" stroke="${p.gold}" stroke-width="1.6"/>`;
 for(let i=1;i<6;i++)g+=`<ellipse cx="${cx}" cy="${cy}" rx="${(r*Math.cos(i*Math.PI/12)).toFixed(1)}" ry="${r}" fill="none" stroke="${p.fg}" stroke-opacity=".3"/>`;
 for(let i=-2;i<=2;i++){const yy=cy+i*r*.36,ww=Math.sqrt(Math.max(0,r*r-(i*r*.36)**2));g+=`<path d="M${(cx-ww).toFixed(1)} ${yy.toFixed(1)}H${(cx+ww).toFixed(1)}" stroke="${p.fg}" stroke-opacity=".3"/>`}
 const pts=[[-.3,.25],[.35,-.3],[.2,.4],[-.15,-.45],[.5,.1]];pts.forEach(([a,c],i)=>{g+=`<path d="M${cx-r*.25} ${cy+r*.15}Q${cx+(a-.1)*r*.6} ${cy+(c-.6)*r} ${cx+a*r} ${cy+c*r}" fill="none" stroke="${p.gold}" stroke-width="1.4"/><circle cx="${cx+a*r}" cy="${cy+c*r}" r="3.2" fill="${p.gold}"/>`});
 g+=`<circle cx="${cx-r*.25}" cy="${cy+r*.15}" r="5" fill="${p.fg}"/>`;return g}};
const LAY={estado:'full',escala:'full',columnas:'full',puerto:'full',paisaje:'full',umbral:'band',obra:'band',red:'swiss',cometa:'swiss',barras:'swiss',circuito:'swiss',urna:'swiss',abierto:'swiss',mercado:'swiss',personas:'emblem',globo:'emblem',archivo:'swiss'};

let uid=0;
function coverSVG(d){
 const p=pal(d),art=d.org?'globo':AREA[d.area].art,lay=LAY[art],R=rnd(hash(d.id)),id=uid++,sp=split(d);
  const flip=d.ai%2===1&&!/urna|mercado/.test(art),A=bx=>{const g=ART[art](bx,R,p,id);return flip?`<g transform="matrix(-1 0 0 1 ${2*bx.x+bx.w} 0)">${g}</g>`:g};
 const defs=`<defs><linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${art==='umbral'?p.gold:p.lt}" stop-opacity="${art==='umbral'?.55:1}"/><stop offset="1" stop-color="${art==='umbral'?p.gold:p.c}" stop-opacity="${art==='umbral'?0:1}"/></linearGradient><linearGradient id="col${id}" x1="0" x2="1"><stop offset="0" stop-color="${p.lt}"/><stop offset=".45" stop-color="${p.lt2}"/><stop offset="1" stop-color="${p.c}"/></linearGradient><linearGradient id="sh${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.dk2}" stop-opacity="0"/><stop offset=".45" stop-color="${p.dk2}" stop-opacity=".82"/><stop offset="1" stop-color="${p.dk2}" stop-opacity=".96"/></linearGradient></defs>`;
 const nm=sp.n,len=nm.length,fs=len<=10?30:len<=18?24:len<=30?19:len<=48?15.5:13.5,lines=wrap(nm,Math.floor(168/(fs*.5))).slice(0,5);
 const T=(lx,ly,anchor='start',col=p.fg)=>`<text x="${lx}" y="${ly}" fill="${col}" font-family="Archivo,sans-serif" font-size="9.5" opacity=".85" text-anchor="${anchor}">${esc(sp.k)}</text>`+lines.map((l,i)=>`<text x="${lx}" y="${ly+fs+4+i*(fs*1.08)}" fill="${col}" font-family="Newsreader,Georgia,serif" font-size="${fs}" text-anchor="${anchor}" letter-spacing="-.3">${esc(l)}</text>`).join('');
 const textH=16+lines.length*fs*1.08;
 const ab=d.ab?`<text x="${lay==='emblem'?100:184}" y="${lay==='emblem'?252:30}" fill="${p.gold}" font-family="Archivo,sans-serif" font-weight="800" font-size="${d.ab.length>8?10:12}" text-anchor="${lay==='emblem'?'middle':'end'}" style="font-stretch:70%">${esc(d.ab)}</text>`:'';
 const mark=(col=p.fg)=>`<g fill="${col}" font-family="Archivo,sans-serif"><text x="16" y="30" font-size="8.5" font-weight="700">Lex Studium</text><text x="16" y="290" font-size="6.6" opacity=".75">Representación no oficial</text>${d.n?`<text x="184" y="290" font-size="6.6" opacity=".75" text-anchor="end">${AREA[d.area].code} ${String(d.n).padStart(2,'0')}</text>`:''}</g>`;
 let body='';
 if(lay==='full'){body=`<rect width="200" height="300" fill="${p.c}"/>${A({x:0,y:0,w:200,h:300,id})}<rect y="${290-textH-40}" width="200" height="${textH+50}" fill="url(#sh${id})"/>${T(16,300-textH-30)}${ab}${mark()}`}
 else if(lay==='band'){body=`<rect width="200" height="300" fill="${p.c}"/>${A({x:46,y:40,w:154,h:260,id})}<rect width="46" height="300" fill="${p.dk2}"/><text transform="translate(31 280) rotate(-90)" fill="${p.gold}" font-family="Newsreader,Georgia,serif" font-size="${Math.min(22,240/Math.max(8,nm.length*.48))}">${esc(nm.length>40?nm.slice(0,38)+'…':nm)}</text><text transform="translate(16 280) rotate(-90)" fill="${p.fg}" font-family="Archivo,sans-serif" font-size="8.5" opacity=".8">${esc(sp.k)}</text><g font-family="Archivo,sans-serif" fill="${p.fg}"><text x="58" y="30" font-size="8.5" font-weight="700">Lex Studium</text><text x="58" y="292" font-size="6.6" opacity=".8">Representación no oficial</text>${d.n?`<text x="190" y="292" font-size="6.6" opacity=".8" text-anchor="end">${AREA[d.area].code} ${String(d.n).padStart(2,'0')}</text>`:''}</g>${d.ab?`<text x="190" y="30" fill="${p.gold}" font-family="Archivo,sans-serif" font-weight="800" font-size="13" text-anchor="end" style="font-stretch:70%">${esc(d.ab)}</text>`:''}`}
 else if(lay==='emblem'){body=`<rect width="200" height="300" fill="${p.c}"/><rect x="9" y="9" width="182" height="282" fill="none" stroke="${p.gold}" stroke-width="1.2"/><rect x="13" y="13" width="174" height="274" fill="none" stroke="${p.gold}" stroke-width=".5"/>${A({x:20,y:34,w:160,h:150,id})}${lines.map((l,i)=>`<text x="100" y="${208+i*(Math.min(fs,17)*1.12)}" fill="${p.fg}" font-family="Newsreader,Georgia,serif" font-size="${Math.min(fs,17)}" text-anchor="middle">${esc(l)}</text>`).join('')}<g fill="${p.fg}" font-family="Archivo,sans-serif" text-anchor="middle"><text x="100" y="30" font-size="8.5" font-weight="700">Lex Studium${d.org?' · '+esc(d.org):''}</text><text x="100" y="280" font-size="6.6" opacity=".8">Representación no oficial</text></g>${ab}`}
 else{const ah=300-58-textH-34;body=`<rect width="200" height="300" fill="${p.c}"/>${T(16,50)}${A({x:14,y:300-ah-30,w:172,h:ah,id})}${ab}${mark()}`}
 return `<svg viewBox="0 0 200 300" role="img" aria-label="Portada ilustrada por Lex Studium, representación no oficial: ${esc(d.t)}">${defs}${body}</svg>`}
const cvr=d=>`<div class="cvr" style="--k:${pal(d).c}">${coverSVG(d)}</div>`;

/* ---------- spines ---------- */
/* el título del lomo cabe en tantas líneas como permite su ancho; si no, se corta en una palabra completa con «…» */
function fitSpine(t,w,h,box){let cap=0,len=0;for(const k of [1,1.2]){len=Math.max(6,Math.floor((h-(box?110:104))/(k>1?4.3:4.6)));const lines=Math.max(1,Math.floor((w-(box?16:8))/(k>1?10.5:12)));cap=len*lines;
  if(t.length<=cap&&t.split(' ').every(x=>x.length<=len))return[t,k>1]}
 const words=t.split(' ');let out='';for(const x of words){if((out+' '+x).trim().length>cap-1||x.length>len)break;out=(out+' '+x).trim()}
 return[(out||t.slice(0,len-1)).replace(/(?:[,;:]|\s+(?:y|de|del|la|las|el|los|e|para|por|con))+$/i,'')+'…',true]}
function spine(d,i){const p=pal(d),R=rnd(hash(d.id+'s')),box=d.kind==='caja';
 const w=box?62:d.kind==='tratado'?Math.round(30+R()*12):Math.round((/Código|Constitución/.test(d.t)?46:34)+R()*14),h=box?150:Math.round((d.kind==='tratado'?162:164)+R()*30);
 const st=R(),sp=split(d),label=d.ab||sp.n;
 const sig=!box&&/^[A-ZÁÉÍÓÚÑ0-9]{2,7}$/.test(d.ab||'')?d.ab:'';
 const deco=box?'<span class="win"></span>':st<.34&&sig?'<span class="lb"></span>':st<.6?`<span class="bl"></span>`:'';
 return `<button class="sp${box?' box':''}${!box&&R()<.06?' lean':''}" data-id="${d.id}" data-spine style="--c:${p.c};--c2:${p.dk2};--f:${p.fg};--foil:${p.foil};--w:${w}px;--h:${h}px;--i:${i}" aria-label="${esc(d.t)}">${deco}${sig?`<span class="ab">${esc(sig)}</span>`:''}${(f=>`<span class="tt${f[1]?' sm':''}">${esc(f[0])}</span>`)(fitSpine(d.st||(d.ab?sp.n:label),w,h,box))}<span class="cn">${d.n?AREA[d.area].code+'<br>'+String(d.n).padStart(2,'0'):esc(d.org)}</span></button>`}

/* ---------- state ---------- */
let favs=new Set(clean.favs(store.get('favs',[])));
let recent=clean.recent(store.get('recent',[]));
let ucols=clean.ucols(store.get('ucols',[]));
/* Versiones anteriores mostraban una colección de ejemplo («Examen de Procesal», id u1) que el usuario no creó.
   Se retira solo si sigue intacta; si el usuario la cambió (nombre o normas), se conserva como suya. */
{const i=ucols.findIndex(c=>c.id==='u1'&&c.n==='Examen de Procesal'&&c.ids.join()==='n4,n8,n1');if(i>=0){ucols.splice(i,1);store.set('ucols',ucols)}}
const S={area:'all',col:null,q:'',desde:'',hasta:'',orden:'pub-desc',exp:null,ambito:new Set,reformas:new Set,nivel:new Set,texto:new Set,fav:new Set,tipo:new Set};
const COL=[
 {id:'base',n:'Fundamentales del estudiante',d:'Cinco textos para tener siempre a mano.',ids:['n1','n2','n3','n4','n6']},
 {id:'organicos',n:'Los códigos orgánicos',d:'Las normas que ordenan el Estado, el proceso y la sanción.',ids:['n3','n4','n7','n8','n9','n10','n11','n12','n13','n14']},
 {id:'garantias',n:'Derechos y garantías',d:'Constitución, leyes de protección e instrumentos internacionales.',ids:['n1','n16','n30','n31','n32','t-cadh','t-pidcp','t-cdn']},
 {id:'empresa',n:'Empresa y contratación',d:'Producción, compañías, contratación pública y comercio electrónico.',ids:['n14','n25','n24','n29','n23','n10']},
 {id:'dip',n:'Derecho internacional privado',d:'Convenios de La Haya, integración andina y derecho de los tratados.',ids:['t-apost','t-sustr','t-cartagena','t-cvdt']}];

/* ---------- hall: the bookcase ---------- */
let layoutMode='';
/* Composición de la portada en escritorio: «cartela» (oficial desde la fase 1). Las composiciones anteriores se conservan como respaldo: ?composicion=actual o ?composicion=atril */
const COMP=(q=>q==='actual'||q==='atril'?q:'cartela')((new URLSearchParams(location.search).get('composicion')||'').toLowerCase());
if(COMP==='actual')delete document.documentElement.dataset.comp;else document.documentElement.dataset.comp=COMP;
function shelfRow(list,label,start){return `<div class="row"><div class="shelf" role="group" aria-label="Estante: ${esc(label)}" aria-describedby="shelfhint">${list.map((d,i)=>spine(d,start+i)).join('')}<span class="end" aria-hidden="true"></span></div><div class="glow"></div><div class="board"><span class="plate">${esc(label)}</span></div></div>`}
let sinDatos=false;
function renderHall(){if(sinDatos)return;
 const mode=innerWidth>=1100?'wide':innerWidth>=761?'mid':'phone';if(mode===layoutMode)return;layoutMode=mode;
 const order=Object.keys(AREA);const nat=ALL.filter(d=>d.n).sort((a,b)=>order.indexOf(a.area)-order.indexOf(b.area)||a.n-b.n),tr=ALL.filter(d=>d.org);
 const lab=g=>{const a=[...new Set(g.map(d=>d.area))];return a.length>1?a[0]+' — '+a[a.length-1]:a[0]};
 if(mode==='wide'){const per=Math.ceil(nat.length/5),sh=[0,1,2,3,4].map(i=>nat.slice(i*per,(i+1)*per));
  $('#bayL').innerHTML=sh.slice(0,3).map((g,i)=>shelfRow(g,lab(g),i*per)).join('');
  $('#bayR').innerHTML=sh.slice(3).map((g,i)=>shelfRow(g,lab(g),(i+3)*per)).join('')+shelfRow(tr,'Sala internacional',nat.length)}
 else if(mode==='mid'){const per=Math.ceil(nat.length/2);$('#bayL').innerHTML=shelfRow(nat.slice(0,per),lab(nat.slice(0,per)),0)+shelfRow(nat.slice(per),lab(nat.slice(per)),per)+shelfRow(tr,'Sala internacional',nat.length);$('#bayR').innerHTML=''}
 else{$('#bayL').innerHTML=shelfRow(nat,'Normas nacionales',0)+shelfRow(tr,'Sala internacional',nat.length);$('#bayR').innerHTML=''}
 rove($('#inicio'))}
/* Teclado en los estantes: una sola parada de tabulación por estante; flechas, Inicio y Fin recorren los libros */
function rove(root){root.querySelectorAll('.shelf').forEach(sh=>sh.querySelectorAll('.sp').forEach((b,i)=>b.tabIndex=i?-1:0))}
document.addEventListener('keydown',e=>{const s=e.target.closest&&e.target.closest('.shelf .sp');if(!s||e.altKey||e.ctrlKey||e.metaKey)return;
 const sh=s.parentElement,list=[...sh.querySelectorAll('.sp')],i=list.indexOf(s);let t=null;
 if(e.key==='ArrowRight')t=list[i+1];else if(e.key==='ArrowLeft')t=list[i-1];else if(e.key==='Home')t=list[0];else if(e.key==='End')t=list[list.length-1];
 else if(e.key==='ArrowDown'||e.key==='ArrowUp'){const all=[...(s.closest('#inicio,#results')||document).querySelectorAll('.shelf')],nx=all[all.indexOf(sh)+(e.key==='ArrowDown'?1:-1)];
  if(nx){const x=s.getBoundingClientRect().left;t=[...nx.querySelectorAll('.sp')].reduce((a,b)=>Math.abs(b.getBoundingClientRect().left-x)<Math.abs(a.getBoundingClientRect().left-x)?b:a)}}
 if(t){e.preventDefault();s.tabIndex=-1;t.tabIndex=0;t.focus({preventScroll:true});t.scrollIntoView({block:'nearest',inline:'nearest',behavior:reduce?'auto':'smooth'})}});
function renderDesk(){
 $('#quick').innerHTML=[['n1','Constitución'],['n3','COIP'],['n4','COGEP'],['n6','Código del Trabajo']].map(([id,l])=>`<button class="qk" data-open="${id}">${l}</button>`).join('')+'<button class="qk" data-go="#tratados">Tratados</button>';
 $('#count').innerHTML=`<span><b>${ALL.filter(d=>d.n).length}</b>normas nacionales</span><span><b>${TRE.length}</b>tratados en verificación</span><span><b>${Object.keys(AREA).length-1}</b>materias</span>`;
 const last=recent.find(id=>byId[id]);$('#cont').innerHTML=last?`<button class="cont" data-open="${last}">${cvr(byId[last])}<span>Seguir leyendo<br><b>${esc(byId[last].t)}</b></span></button>`:''}

/* hover tag */
const tip=$('#tip');
function showTip(el){const d=byId[el.dataset.id];if(!d)return;const r=el.getBoundingClientRect();tip.innerHTML=`<b>${esc(d.t)}</b>${esc(d.org?ORGN[d.org]:d.area+' · '+d.ty)}`;tip.style.transform=`translate3d(${Math.round(Math.min(innerWidth-140,Math.max(140,r.left+r.width/2)))}px,${Math.round(r.top-4)}px,0)`;tip.classList.add('on')}
document.addEventListener('pointerover',e=>{const s=e.target.closest('.hall .sp');if(s&&fine)showTip(s);else if(!e.target.closest('.tip'))tip.classList.remove('on')});
document.addEventListener('focusin',e=>{const s=e.target.closest('.hall .sp');if(s&&(fine||s.matches(':focus-visible')))showTip(s);else tip.classList.remove('on')});
addEventListener('scroll',()=>tip.classList.remove('on'),{passive:true});

/* ---------- stage: pull the book out of the shelf ---------- */
const stage=$('#stage');let cur=null,curSpine=null,busy=false;
const dims=()=>{const H=Math.round(Math.min(innerWidth<=760?innerHeight*.42:innerHeight*.62,470)),W=Math.round(H*2/3);return{W,H}};
function bookEl(d,spEl,W,H,T){const p=pal(d),sp=spEl?spEl.cloneNode(true):null;
 const el=document.createElement('div');el.className='bk';el.style.cssText=`--W:${W}px;--H:${H}px;--T:${T}px;--c:${p.c}`;
 el.innerHTML=`<div class="f front">${cvr(d)}<div class="inner"><small>Lex Studium · ${esc(d.org?ORGN[d.org]:d.area)}</small><span>${esc(d.t)}</span><small>${esc(d.ty)}</small></div></div><div class="f back"></div><div class="f spine"></div><div class="f pr"></div><div class="f pt"></div><div class="f pb"></div>`;
 const face=el.querySelector('.spine');if(sp){sp.classList.remove('out','lean');sp.removeAttribute('data-spine');sp.tabIndex=-1;const sw=parseFloat(spEl.style.getPropertyValue('--w')),sh=parseFloat(spEl.style.getPropertyValue('--h'));sp.style.transform=`scale(${T/sw},${H/sh})`;face.appendChild(sp)}else face.style.background=p.c;return el}
function info(d){const sp=split(d);return `<small>${esc(d.org?ORGN[d.org]:d.area)} · ${esc(d.ty)}</small><h2>${esc(d.t)}</h2>${d.desc?`<p>${esc(d.desc)}</p>`:''}<dl class="meta">${d.edition?`<dt>Edición</dt><dd>${esc(d.edition)}</dd>`:''}${d.url?`<dt>Fuente</dt><dd>${esc(host(d.url))}</dd>`:''}${d.ad?`<dt>Adopción</dt><dd>${fmt(d.ad)}, ${esc(d.pl)}</dd><dt>Ecuador</dt><dd>Situación pendiente de verificación</dd>`:''}</dl><div class="row2">${TEXTOS.includes(d.id)?`<a class="btn light" id="sread" href="lector.html?n=${d.id}">Leer la norma</a>`:''}<button class="btn${TEXTOS.includes(d.id)?' ghost':' light'}" id="sopen">Abrir la ficha <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button><button class="btn ghost" id="sback">Devolver al estante</button></div><div class="nav2"><button class="round" id="sprev" aria-label="Libro anterior"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 6l-6 6 6 6"/></svg></button><button class="round" id="snext" aria-label="Libro siguiente"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 6l6 6-6 6"/></svg></button></div>`}
let fly=null,phase='',queued=0,curZona='#inicio',cerrarTras=false;
/* el estante puede volver a pintarse con el libro fuera (cambio de ancho de la ventana): su lomo se busca de nuevo por el identificador */
const lomo=sp=>!sp||sp.isConnected?sp:document.querySelector(`${curZona} .sp[data-id="${CSS.escape(sp.dataset.id)}"]`);
/* El libro se anima con la Web Animations API sobre transform y opacity, que corren en el compositor. Fases: in (sale del estante),
   shown, swap (cambia de libro), out (vuelve), open (se abre la ficha). Cualquier fase de movimiento puede interrumpirse: se toma la
   transformación visible en ese instante y la animación siguiente parte de ahí, sin saltos. */
const EASE_OUT='cubic-bezier(.23,1,.32,1)',EASE_IO='cubic-bezier(.4,0,.2,1)';
const nowT=el=>{const t=getComputedStyle(el).transform;return t==='none'?'':t};
const halt=(...els)=>els.forEach(el=>el&&el.getAnimations().forEach(a=>a.cancel()));
const geo=f=>({left:parseFloat(f.style.left),top:parseFloat(f.style.top),width:parseFloat(f.style.width),height:parseFloat(f.style.height)});
function present(spEl){if(phase)return;phase='in';busy=true;cerrarTras=false;tip.classList.remove('on');const d=byId[spEl.dataset.id];cur=d;curSpine=spEl;curZona=spEl.closest('#results')?'#results':'#inicio';
 const {W,H}=dims();const sr=spEl.getBoundingClientRect();const s=sr.height/H;const T=Math.max(22,Math.min(80,sr.width/s));
 stage.hidden=false;$('#slot').style.cssText=`--W:${W}px;--H:${H}px`;$('#sinfo').innerHTML=info(d);
 const tr=$('#slot').getBoundingClientRect();const f=document.createElement('div');f.className='fly';f.style.cssText=`left:${tr.left}px;top:${tr.top}px;width:${W}px;height:${H}px`;
 const bk=bookEl(d,spEl,W,H,T);f.appendChild(bk);document.body.appendChild(f);fly=f;spEl.classList.add('out');
 requestAnimationFrame(()=>stage.classList.add('on'));
 const dx=sr.left+sr.width/2-(tr.left+W/2),dy=sr.top+sr.height/2-(tr.top+H/2);
 if(reduce){bk.style.transform='rotateY(-22deg) rotateX(3deg)';settle();return}
 f.animate([{transform:`translate(${dx}px,${dy}px) scale(${s})`},{transform:`translate(${dx}px,${dy-34}px) scale(${s*1.04})`,offset:.22},{transform:'translate(0,0) scale(1)'}],{duration:820,easing:EASE_OUT,fill:'both'});
 bk.animate([{transform:'rotateY(90deg)'},{transform:'rotateY(90deg)',offset:.2},{transform:'rotateY(-22deg) rotateX(3deg)'}],{duration:820,easing:EASE_OUT,fill:'both'}).finished.then(()=>{if(fly===f&&phase==='in')settle()},()=>{})}
/* El libro ya está en pantalla: ahora sí se vuelve inerte lo de abajo (recalcular el estilo de toda la página al empezar la animación la detenía) */
function settle(){phase='shown';busy=false;stage.classList.add('foco');syncInert();const b=$('#sopen');if(b&&!stage.hidden)b.focus({preventScroll:true});if(queued){const q=queued;queued=0;step(q)}}
function unstage(back=true){if(phase==='swap'){cerrarTras=true;return Promise.resolve()}
 if(!fly||phase==='out'||phase==='open')return Promise.resolve();
 const f=fly,bk=f.querySelector('.bk'),sp=curSpine=lomo(curSpine),from=phase;phase='out';busy=true;queued=0;stage.classList.remove('on','foco');tip.classList.remove('on');
 const done=()=>{f.remove();if(fly===f)fly=null;sp&&sp.classList.remove('out');stage.hidden=true;busy=false;phase='';syncInert();refocus(sp)};
 if(!back||reduce||!sp){halt(f,bk);done();return Promise.resolve()}
 const fa=f.getAnimations()[0],p=from==='in'&&fa?Math.min(1,(fa.currentTime||0)/820):1;
 const m0=nowT(f),b0=nowT(bk);halt(f,bk);
 const sr=sp.getBoundingClientRect(),fr=geo(f),W=fr.width,H=fr.height,s=sr.height/H;const dx=sr.left+sr.width/2-(fr.left+W/2),dy=sr.top+sr.height/2-(fr.top+H/2);
 const dur=Math.round(620*Math.max(.45,p));
 f.animate([{transform:m0||'translate(0,0) scale(1)'},{transform:`translate(${dx}px,${dy-34}px) scale(${s*1.04})`,offset:.78},{transform:`translate(${dx}px,${dy}px) scale(${s})`}],{duration:dur,easing:EASE_IO,fill:'both'});
 return bk.animate([{transform:b0||'rotateY(-22deg) rotateX(3deg)'},{transform:'rotateY(90deg)',offset:.75},{transform:'rotateY(90deg)'}],{duration:dur,easing:EASE_IO,fill:'both'}).finished.then(done,()=>{if(fly===f&&phase==='out')done()})}
/* Cambiar de libro: el actual sale desde donde esté (aunque siga llegando) y entra el siguiente. Si se pulsa varias veces seguidas,
   se acumulan los pasos y se presenta directamente el libro final. */
function step(dir){curSpine=lomo(curSpine);if(!curSpine||!fly||phase==='out'||phase==='open')return;
 if(phase==='swap'){queued+=dir;return}
 const f=fly,bk=f.querySelector('.bk');phase='swap';busy=true;queued=0;stage.classList.remove('foco');
 const m0=nowT(f),b0=nowT(bk);halt(f,bk);if(b0)bk.style.transform=b0;
 const all=[...$(curZona).querySelectorAll('.sp')],i=all.indexOf(curSpine),W=geo(f).width;curSpine.classList.remove('out');
 const go=()=>{f.remove();if(fly===f)fly=null;busy=false;phase='';
  if(cerrarTras){cerrarTras=false;queued=0;stage.classList.remove('on','foco');stage.hidden=true;syncInert();refocus(curSpine);return}
  const k=dir+queued;queued=0;const nx=all[((i+k)%all.length+all.length)%all.length];nx.scrollIntoView({block:'nearest',inline:'nearest'});present(nx)};
 if(reduce){go();return}
 f.animate([{transform:m0||'none',opacity:1},{transform:`${m0} translateX(${-dir*W*.6}px)`,opacity:0}],{duration:220,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'}).finished.then(go,()=>{if(fly===f&&phase==='swap')go()})}
function openFromStage(){if(!fly||!(phase==='in'||phase==='shown'))return;const d=cur,f=fly,bk=f.querySelector('.bk');phase='open';busy=true;queued=0;
 const front=f.querySelector('.front'),T=parseFloat(bk.style.getPropertyValue('--T'));
 const fin=()=>{f.remove();if(fly===f)fly=null;curSpine&&curSpine.classList.remove('out');stage.hidden=true;stage.classList.remove('on','foco');busy=false;phase='';openFicha.ret=curSpine;openFicha(d.id,null)};
 if(reduce){fin();return}
 const m0=nowT(f),b0=nowT(bk);halt(f,bk);if(b0)bk.style.transform=b0;
 stage.classList.remove('on','foco');
 front.animate([{transform:`translateZ(${T/2}px) rotateY(0)`},{transform:`translateZ(${T/2}px) rotateY(-150deg)`}],{duration:520,easing:'cubic-bezier(.65,0,.35,1)',fill:'forwards'});
 f.animate([{opacity:1,transform:m0||'none'},{opacity:1,offset:.6},{opacity:0,transform:`${m0} scale(1.06)`}],{duration:560,easing:'ease-in',fill:'forwards'}).finished.then(fin,()=>{if(fly===f&&phase==='open')fin()});
 /* La ficha se construye mientras el libro se abre: esa animación corre en el compositor, así que el trabajo del hilo principal no la frena */
 requestAnimationFrame(()=>preFicha(d.id))}
/* Con el libro en el escenario, la rueda y el gesto táctil no desplazan la página de fondo (sin tocar overflow del body, que obligaba a recalcular el layout) */
['wheel','touchmove'].forEach(t=>stage.addEventListener(t,e=>{if(!e.target.closest('.info'))e.preventDefault()},{passive:false}));
stage.addEventListener('click',e=>{if(e.target.closest('#sopen'))openFromStage();else if(e.target.closest('#sback')||e.target.closest('#sclose')||e.target===$('#scrim'))unstage();else if(e.target.closest('#sprev'))step(-1);else if(e.target.closest('#snext'))step(1)});
{let sx=0,sy=0;stage.addEventListener('pointerdown',e=>{sx=e.clientX;sy=e.clientY});stage.addEventListener('pointerup',e=>{const dx=e.clientX-sx,dy=e.clientY-sy;if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy))step(dx<0?1:-1);else if(dy>90&&Math.abs(dy)>Math.abs(dx))unstage()})}

/* ---------- search ---------- */
const hay=d=>norm(`${d.t} ${d.ab} ${d.area} ${d.ty} ${d.desc||''} ${d.kw||''} ${d.org||''} ${d.sub||''}`);
let si=0;
function suggest(){const q=norm($('#q').value.trim()),box=$('#sugg');if(!q){box.hidden=true;return}
 const r=ALL.filter(d=>hay(d).includes(q)).slice(0,6);si=0;
 box.innerHTML=(r.length?r.map((d,i)=>`<button type="button" class="sg${i?'':' on'}" id="sg${i}" tabindex="-1" data-open="${d.id}" role="option" aria-selected="${!i}" aria-label="${esc(d.t+', '+(d.org?ORGN[d.org]:d.area+' · '+d.ty))}">${cvr(d)}<div><b>${esc(d.t)}</b><span>${esc(d.org?ORGN[d.org]:d.area+' · '+d.ty)}</span></div></button>`).join(''):'<div class="sg">Sin coincidencias en la biblioteca.</div>')+`<button type="button" class="sg" data-all><div><b>Ver en el índice</b><span>Filtrar por «${esc($('#q').value.trim())}»</span></div></button>`;box.hidden=false;$('#q').setAttribute('aria-activedescendant',r.length?'sg0':'')}
$('#q').addEventListener('input',suggest);
$('#q').addEventListener('keydown',e=>{const it=$$('#sugg .sg[data-open]');if(!it.length)return;if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();si=(si+(e.key==='ArrowDown'?1:-1)+it.length)%it.length;it.forEach((x,i)=>{x.classList.toggle('on',i===si);x.setAttribute('aria-selected',i===si)});$('#q').setAttribute('aria-activedescendant','sg'+si)}});
new MutationObserver(()=>{const h=$('#sugg').hidden;$('#q').setAttribute('aria-expanded',!h);if(h)$('#q').removeAttribute('aria-activedescendant')}).observe($('#sugg'),{attributes:true,attributeFilter:['hidden']});
$('#sform').addEventListener('submit',e=>{e.preventDefault();const on=$('#sugg .sg.on[data-open]');if(on)openFicha(on.dataset.open,null)});
document.addEventListener('keydown',e=>{if(e.key==='/'&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)&&$('#ficha').hidden&&stage.hidden){e.preventDefault();alBuscador()}
 if(e.key==='Escape'){if(!stage.hidden)unstage();else if(!$('#ficha').hidden)closeFicha();else if(openRoom())closeRoom();$('#sugg').hidden=true}
 if(!stage.hidden&&(e.key==='ArrowRight'||e.key==='ArrowLeft'))step(e.key==='ArrowRight'?1:-1)});

/* ---------- collections + drawers ---------- */
function renderCols(){$('#cols').innerHTML=COL.map(c=>{const k=pal(byId[c.ids[0]]).c;return `<button class="colx" data-col="${c.id}" style="--k:${k}"><div class="fan">${c.ids.slice(0,3).map(id=>cvr(byId[id])).join('')}</div><div><h3>${esc(c.n)}</h3><p>${esc(c.d)}</p></div><span class="n">${c.ids.length} documentos</span></button>`}).join('')}
function renderCab(){const areas=Object.keys(AREA);$('#cab').innerHTML=areas.map(a=>{const n=ALL.filter(d=>d.area===a).length;return `<button class="dr" data-area="${a}" style="--k:${AREA[a].c}" aria-pressed="${S.area===a}"><span class="card-l">${esc(a==='Internacional'?'Sala internacional':a)}</span><small>${n} ${n===1?'documento':'documentos'} · ${AREA[a].code}</small><span class="handle" aria-hidden="true"></span></button>`}).join('')}

/* tarjeta con portada: «Relacionados» de la ficha y Mi espacio */
const card=d=>`<button class="card" data-open="${d.id}"><div class="cov"><div class="c3">${cvr(d)}</div></div><b>${esc(d.t)}</b><span>${esc(d.org?d.org+' · '+fmt(d.ad):d.area+' · '+d.ty)}</span>${d.est?`<em class="est e-${d.est}">${EST[d.est]}</em>`:''}</button>`;
/* ---------- índice normativo ----------
   Lista editorial de todos los documentos (propuesta A) con el expediente de cada norma (propuesta B): el expediente es una parte
   de la ficha (expediente(d)), y el panel lateral del escritorio muestra esa misma parte, no una copia. Consultas en la dirección:
   #indice?q=…&materia=…&tipo=…&nivel=…&reformas=…&texto=…&fav=1&ambito=…&desde=…&hasta=…&col=…&orden=…&exp=… */
const NIV={ok:'Revisada',ref:'Por cotejar',pend:'Pendiente'};
const esTr=d=>!!d.org,esPortal=d=>!!(d.v&&d.v.tipo==='portal');
const pubDe=d=>{if(esTr(d))return d.ad?{f:d.ad,s:'ref'}:null;const p=d.v&&d.v.publicacion;return p&&p.fecha?{f:p.fecha,r:p.registro,s:p.estado,u:p.fuente}:null};
const ultDe=d=>{const u=d.v&&d.v.ultima_reforma_conocida;return u&&u.registro?{f:u.fecha,r:u.registro,s:u.estado,u:u.fuente}:null};
/* reformas jurídicamente comprobadas y aprobadas: todavía no hay ninguna publicada (fase 2). El filtro y la fila aparecen solos cuando las haya. */
const compV=d=>d.v&&Array.isArray(d.v.reformas_comprobadas)?d.v.reformas_comprobadas:[];
const nivelDe=d=>esTr(d)?(d.v&&d.v.consentimiento&&d.v.consentimiento.fecha?d.v.consentimiento.estado:'pend'):esPortal(d)?null:(pubDe(d)?.s||'pend');
const textoUrl=d=>(d.v&&d.v.texto_disponible&&d.v.texto_disponible.url)||d.url||'';
const anio=s=>s?+s.slice(0,4):null;
const cap=s=>s?s.charAt(0).toUpperCase()+s.slice(1):'';
/* texto donde se busca: título, sigla, Registro Oficial (con y sin tipo de edición) y fechas en varias formas */
const hx=d=>d._hx||(d._hx=(()=>{const p=pubDe(d),u=ultDe(d),fe=s=>s?`${s} ${fmt(s)} ${anio(s)}`:'',ro=r=>r?`${r} ${roTxt(r)} ${r.replace(/^\D+\s*/,'')}`:'';
 return ' '+norm(`${d.t} ${d.ft||''} ${d.ab||''} ${d.ty} ${d.area} ${d.org||''} ${d.sub||''} ${d.kw||''} ${fe(p&&p.f)} ${ro(p&&p.r)} ${fe(u&&u.f)} ${ro(u&&u.r)} ${detV(d).map(x=>x.edicion+' '+fe(x.fecha)).join(' ')}`).replace(/[^a-z0-9ñ]+/g,' ')+' '})());
const coincide=(d,q)=>norm(q).replace(/[^a-z0-9ñ]+/g,' ').trim().split(' ').filter(Boolean).every(t=>/^\d+$/.test(t)?hx(d).includes(' '+t+' '):hx(d).includes(t));
/* facetas: dentro de una, cualquiera de las opciones; entre facetas, todas */
const FAC={
 ambito:{op:()=>[['nac','Normas nacionales'],['int','Instrumentos internacionales']],t:(d,v)=>v==='int'?esTr(d):!esTr(d)},
 reformas:{op:()=>[['det','Con reformas detectadas'],['cero','Ninguna detectada desde 2021'],...(ALL.some(d=>compV(d).length)?[['comp','Con reformas comprobadas']]:[])],
  t:(d,v)=>!esTr(d)&&!esPortal(d)&&!!d.v&&(v==='det'?detV(d).length>0:v==='cero'?detV(d).length===0:compV(d).length>0)},
 nivel:{op:()=>Object.entries(NIV),t:(d,v)=>nivelDe(d)===v},
 texto:{op:()=>[['lector','En el lector de Lex Studium'],['enlace','Con texto enlazado']],t:(d,v)=>v==='lector'?TEXTOS.includes(d.id):!!textoUrl(d)},
 fav:{op:()=>[['1','En mis favoritos']],t:d=>favs.has(d.id)},
 tipo:{op:()=>[...new Set(ALL.map(d=>d.ty))].map(t=>[t,t]),t:(d,v)=>d.ty===v}};
const FS=Object.keys(FAC);
const ORDEN=['pub-desc','pub-asc','ult-desc','det-desc','titulo'];
function base(d){const cs=S.col?new Set((COL.find(c=>c.id===S.col)||ucols.find(c=>c.id===S.col)||{ids:[]}).ids):null,y=anio(pubDe(d)?.f);
 return(S.area==='all'||d.area===S.area)&&(!cs||cs.has(d.id))&&(!S.q.trim()||coincide(d,S.q))&&(!S.desde||(y&&y>=+S.desde))&&(!S.hasta||(y&&y<=+S.hasta))}
const pasa=(d,sin)=>FS.every(f=>f===sin||!S[f].size||[...S[f]].some(v=>FAC[f].t(d,v)));
function filtrar(){const r=ALL.filter(d=>base(d)&&pasa(d)),fx=d=>pubDe(d)?.f||'',ux=d=>ultDe(d)?.f||'',tt=(a,b)=>a.t.localeCompare(b.t,'es');
 const o=S.orden,por=o==='pub-asc'?(a,b)=>(fx(a)||'9')<(fx(b)||'9')?-1:(fx(a)||'9')>(fx(b)||'9')?1:tt(a,b):o==='pub-desc'?(a,b)=>fx(b)<fx(a)?-1:fx(b)>fx(a)?1:tt(a,b)
  :o==='ult-desc'?(a,b)=>ux(b)<ux(a)?-1:ux(b)>ux(a)?1:tt(a,b):o==='det-desc'?(a,b)=>detV(b).length-detV(a).length||tt(a,b):tt;
 return r.sort(por)}
/* filas */
const vh=t=>`<span class="vh">${t}</span>`;
const marca=(s,html)=>`<span class="ixd ${s}">${vh(NIV[s]+': ')}<span>${html}</span></span>`;
const tiempo=s=>`<time datetime="${s}">${fmt(s)}</time>`;
const celda=(l,html,c='')=>`<div class="ixc${c?' '+c:''}"><span class="ixl">${l}</span>${html}</div>`;
const fuera=(u,t)=>`<a href="${esc(u)}" target="_blank" rel="noopener">${t}${vh(' (se abre en otra pestaña)')} ↗</a>`;
function fila(d){const sel=d.id===S.exp&&conExp(),p=pubDe(d),u=ultDe(d),n=detV(d).length,cid=compV(d).length,meta=[d.ab,d.ty,d.org||d.area].filter(Boolean).join(' · ');
 const tit=`<div class="ixn"><a href="#ficha-${d.id}" data-open="${d.id}" data-exp${sel?' aria-current="true"':''}>${esc(d.t)}</a><small>${esc(meta)}</small></div>`;
 if(esTr(d)){const v=d.v||{},c=v.consentimiento||{},e=v.entrada_en_vigor_ecuador||{},fu=(v.fuentes&&v.fuentes[0]&&v.fuentes[0].url)||SRC[d.org][1];
  return `<li class="ixr${sel?' sel':''}">${tit}${celda('Adopción',p?marca('ref',tiempo(p.f)):marca('pend','Pendiente'))}
  ${celda('Ratificación o adhesión de Ecuador',c.fecha?marca(c.estado,`${esc(cap(c.tipo))} ${tiempo(c.fecha)}`):marca('pend','Pendiente de verificación'))}
  ${celda('Entrada en vigor para Ecuador',e.fecha?marca(e.estado,tiempo(e.fecha)):marca('pend','Pendiente de verificación'))}
  <div class="ixt"><span class="ixl">Depositario</span><span class="ixm">${esc(DEP[d.org]?d.org:'Por verificar')}</span>${fuera(fu,'Registro')}</div></li>`}
 const tx=TEXTOS.includes(d.id),url=textoUrl(d);
 return `<li class="ixr${sel?' sel':''}">${tit}
  ${celda('Publicación',esPortal(d)?'<span class="ixm">No aplica: portal o colección</span>':p?marca(p.s,`${esc(p.r)} ${tiempo(p.f)}`):marca('pend','Pendiente'))}
  ${celda('Última reforma conocida',esPortal(d)?'<span class="ixm">No aplica</span>':u?marca(u.s,`${esc(u.r)} ${tiempo(u.f)}`):marca('pend','No identificada'))}
  ${celda('Reformas posteriores',esPortal(d)||!d.v?'<span class="ixm">No aplica</span>':(n?`<b>${n}</b> ${n===1?'detectada':'detectadas'}`:'Ninguna detectada')+(cid?`<br><b>${cid}</b> ${cid===1?'comprobada':'comprobadas'}`:''),'ixdet'+(n?'':' cero'))}
  <div class="ixt"><span class="ixl">Texto</span>${tx?`<a href="lector.html?n=${d.id}">Leer</a>`:''}${url?fuera(url,tx?'Otra fuente':'Texto enlazado'):''}</div></li>`}
const CAB={nac:['Norma','Publicación','Última reforma conocida','Reformas posteriores','Texto'],int:['Instrumento','Adopción','Ratificación o adhesión','Vigor para Ecuador','Depositario']};
function grupo(k,lista){if(!lista.length)return'';const porAnio=S.orden.startsWith('pub');let cuerpo='';
 if(porAnio){let g=null,act=[];const vaciar=()=>{if(act.length)cuerpo+=`${g!==null?`<h4 class="ixy">${g||'Sin fecha de publicación'}</h4>`:''}<ol class="ixol">${act.map(fila).join('')}</ol>`;act=[]};
  for(const d of lista){const y=anio(pubDe(d)?.f)||0;if(y!==g){vaciar();g=y}act.push(d)}vaciar()}
 else cuerpo=`<ol class="ixol">${lista.map(fila).join('')}</ol>`;
 const tit=k==='nac'?'Normas nacionales':'Instrumentos internacionales',nota=k==='int'?'<p>Sus fechas siguen criterios propios: adopción, firma, ratificación o adhesión y entrada en vigor, según el depositario. No se les aplican las reformas ni la vigencia de las leyes nacionales.</p>':'';
 return `<section class="ixgrp" aria-labelledby="ixg-${k}"><h3 id="ixg-${k}">${tit} <small>${lista.length}</small></h3>${nota}<div class="ixhead" aria-hidden="true">${CAB[k].map(x=>`<span>${x}</span>`).join('')}</div>${cuerpo}</section>`}
const mqExp=matchMedia('(min-width:1360px)'),mqRail=matchMedia('(min-width:1100px)');
const conExp=()=>mqExp.matches;
let vivoT=0;
function renderIndice(){const r=filtrar(),out=$('#results');
 $('#ccount').innerHTML=`<b>${r.length}</b> de ${ALL.length} documentos`;
 $('#ixgrid').classList.toggle('conexp',conExp());
 clearTimeout(vivoT);vivoT=setTimeout(()=>{$('#ixvivo').textContent=`${r.length} ${r.length===1?'documento coincide':'documentos coinciden'} con la consulta.`},600);
 const nf=activos();$('#ixfn').textContent=nf?' · '+nf:'';$('#ixver').textContent=r.length?`Ver ${r.length} ${r.length===1?'resultado':'resultados'}`:'Sin resultados';
 const col=S.col&&(COL.find(c=>c.id===S.col)||ucols.find(c=>c.id===S.col));$('#active').hidden=!col;if(col)$('#active').innerHTML=`Colección: <b>${esc(col.n)}</b> <button class="chip" data-clearcol>Quitar</button>`;
 contar();
 if(!r.length){const soloFav=S.fav.size&&nf===1;out.innerHTML=`<div class="empty ixvacio"><p>${soloFav?'Aún no tienes favoritos. Abre una ficha y pulsa «Guardar».':'Nada coincide con esta consulta.'}</p>${soloFav?'':'<button type="button" class="btn ghost" data-ixclear>Quitar los filtros</button>'}</div>`}
 else out.innerHTML=grupo('nac',r.filter(d=>!esTr(d)))+grupo('int',r.filter(esTr))+`<p class="ixleg" aria-hidden="true"><span class="ixd ok">Revisada</span><span class="ixd ref">Por cotejar</span><span class="ixd pend">Pendiente</span></p>`;
 renderExp();urlIndice()}
/* cuántos documentos daría cada opción con el resto de la consulta */
function contar(){const b=ALL.filter(base);for(const f of FS)$$(`#ixf input[data-f="${f}"]`).forEach(i=>{const n=b.filter(d=>pasa(d,f)&&FAC[f].t(d,i.value)).length;const s=i.parentElement.querySelector('small');if(s)s.textContent=n;i.disabled=!n&&!i.checked&&f!=="fav"})}
const activos=()=>FS.reduce((n,f)=>n+S[f].size,0)+(S.q.trim()?1:0)+(S.desde?1:0)+(S.hasta?1:0)+(S.area!=='all'?1:0)+(S.col?1:0);
function renderFilters(){const lab=(f,v,t)=>`<label class="ixo"><input type="checkbox" data-f="${f}" value="${esc(v)}"${f==='fav'?' id="onlyfav"':''}>${f==='nivel'?`<span class="ixd ${v}">${t}</span>`:`<span>${esc(t)}</span>`}<small></small></label>`;
 for(const fs of $$('#ixf fieldset[data-f]')){const f=fs.dataset.f,extra=f==='texto'?FAC.fav.op().map(([v,t])=>lab('fav',v,t)).join(''):'';fs.querySelectorAll('label').forEach(l=>l.remove());fs.insertAdjacentHTML('beforeend',FAC[f].op().map(([v,t])=>lab(f,v,t)).join('')+extra)}
 $('#cmat').innerHTML='<option value="all">Todas las materias</option>'+Object.keys(AREA).map(a=>`<option value="${esc(a)}">${esc(a)} (${ALL.filter(d=>d.area===a).length})</option>`).join('');
 colocarFiltros();syncForm()}
function syncForm(){const f=$('#ixf');f.q.value=S.q;f.desde.value=S.desde;f.hasta.value=S.hasta;$('#cmat').value=S.area;$('#sort').value=S.orden;
 $$('#ixf input[data-f]').forEach(i=>i.checked=S[i.dataset.f].has(i.value))}
/* la consulta en la dirección: se reemplaza (no apila entradas) mientras se filtra; Atrás vuelve a la vista anterior con sus filtros */
function consulta(){const u=new URLSearchParams();if(S.q.trim())u.set('q',S.q.trim());if(S.area!=='all')u.set('materia',S.area);
 for(const f of FS)if(S[f].size)u.set(f,[...S[f]].join(','));if(S.desde)u.set('desde',S.desde);if(S.hasta)u.set('hasta',S.hasta);if(S.col)u.set('col',S.col);
 if(S.orden!=='pub-desc')u.set('orden',S.orden);if(S.exp&&conExp())u.set('exp',S.exp);const s=u.toString();return 'indice'+(s?'?'+s:'')}
function leerConsulta(raw){const u=new URLSearchParams(raw||''),lista=k=>new Set((u.get(k)||'').split(',').filter(Boolean)),y=k=>/^\d{4}$/.test(u.get(k)||'')?u.get(k):'';
 S.q=(u.get('q')||'').slice(0,120);const a=u.get('materia');S.area=a&&AREA[a]?a:'all';for(const f of FS){const ok=new Set(FAC[f].op().map(x=>x[0]).concat(f==='reformas'?['comp']:[]));S[f]=new Set([...lista(f)].filter(v=>ok.has(v)))}
 S.desde=y('desde');S.hasta=y('hasta');const c=u.get('col');S.col=c&&(COL.some(x=>x.id===c)||ucols.some(x=>x.id===c))?c:null;
 const o=u.get('orden');S.orden=ORDEN.includes(o)?o:'pub-desc';const e=u.get('exp');S.exp=e&&byId[e]?e:S.exp}
let urlT=0;
function urlIndice(){if(vista!=='catalogo'||!$('#ficha').hidden)return;clearTimeout(urlT);urlT=setTimeout(()=>{if(vista!=='catalogo'||!$('#ficha').hidden)return;const h='#'+consulta();if(location.hash!==h)history.replaceState(history.state,'',h)},200)}
/* panel del expediente (escritorio ancho): la misma parte de la ficha, con las acciones de la ficha */
function renderExp(){const el=$('#ixe');if(!conExp()){el.innerHTML='';return}const d=S.exp&&byId[S.exp];
 if(!d){el.innerHTML=`<div class="ixe0"><h3>Expediente</h3><p>Elige una norma de la lista para ver aquí su publicación, su última reforma conocida, su línea de tiempo y sus fuentes oficiales, sin perder tu consulta.</p><dl class="dl">${Object.entries(v0niv()).map(([k,t])=>`<dt>${bd(k,NIV[k])}</dt><dd>${esc(t)}</dd>`).join('')}</dl></div>`;return}
 const tx=TEXTOS.includes(d.id),p=pubDe(d),on=favs.has(d.id);
 el.innerHTML=`<h3 class="exph" id="exph" tabindex="-1">${esc(d.t)}</h3><p class="exps">${esc([d.ab,d.ty,d.org?ORGN[d.org]:d.area].filter(Boolean).join(' · '))}</p>
  <div class="ixea">${tx?`<a class="btn" href="lector.html?n=${d.id}">Leer</a>`:''}<button type="button" class="btn${tx?' ghost':''}" data-open="${d.id}">Ficha completa</button><button type="button" class="btn ghost" data-cita="${d.id}">Citar</button><button type="button" class="btn ghost fav" data-favx="${d.id}" aria-pressed="${on}"><span>${on?'Guardado':'Guardar'}</span></button>${p&&p.u?`<a class="btn ghost" href="${esc(p.u)}" target="_blank" rel="noopener">Fuente oficial${vh(' (se abre en otra pestaña)')} ↗</a>`:''}</div>
  ${expediente(d,true)}`;el.scrollTop=0}
const v0niv=()=>({ok:'El número y la fecha constan en la edición oficial, en un facsímil oficial o en el depositario.',ref:'Dato de una compilación o de un documento en un portal oficial, por cotejar.',pend:'No se pudo verificar.'});
function elegir(id,foco){S.exp=id;clearTimeout(vivoT);const vv=$('#ixvivo');if(vv&&byId[id])vv.textContent='Expediente: '+byId[id].t;$$('#results .ixr').forEach(li=>{const a=li.querySelector('.ixn a'),on=a.dataset.open===id;li.classList.toggle('sel',on);if(on)a.setAttribute('aria-current','true');else a.removeAttribute('aria-current')});renderExp();urlIndice();if(foco)$('#exph')?.focus({preventScroll:true})}
function toggleFav(id,b){const on=!favs.has(id);on?favs.add(id):favs.delete(id);store.set('favs',[...favs]);if(b){b.setAttribute('aria-pressed',on);b.querySelector('span').textContent=on?'Guardado':'Guardar';b.classList.remove('pop');void b.offsetWidth;b.classList.add('pop')}toast(on?'Guardado en favoritos':'Quitado de favoritos');renderReads();if(hechas.has('catalogo'))renderIndice()}
/* filtros: en escritorio, en la columna; en tableta y teléfono, en una hoja (<dialog>) fuera de la sección */
function colocarFiltros(){const f=$('#ixf'),sh=$('#ixsheet');if(mqRail.matches){if(sh.open)sh.close();$('#ixrail').append(f)}else if(f.parentElement!==sh)sh.append(f)}
mqRail.addEventListener('change',()=>{if(hechas.has('catalogo'))colocarFiltros()});
mqExp.addEventListener('change',()=>{if(hechas.has('catalogo'))renderIndice()});
{const f=$('#ixf'),sh=$('#ixsheet');let qT=0;
 const cambio=()=>{if(hechas.has('catalogo'))renderIndice()};
 f.addEventListener('submit',e=>{e.preventDefault();if(document.activeElement===f.q&&!mqRail.matches)f.q.blur()});
 f.addEventListener('input',e=>{const t=e.target;
  if(t.name==='q'){S.q=t.value;clearTimeout(qT);qT=setTimeout(cambio,90);return}
  if(t.name==='desde'||t.name==='hasta'){const v=t.value.replace(/\D/g,'').slice(0,4);if(v!==t.value)t.value=v;if(v.length===4||!v){S[t.name]=v;cambio()}return}
  if(t.dataset.f){S[t.dataset.f][t.checked?'add':'delete'](t.value);cambio();return}
  if(t.id==='cmat'){S.area=t.value;S.col=null;cambio()}});
 $('#sort').addEventListener('change',e=>{S.orden=e.target.value;cambio()});
 $('#ixcopy').onclick=()=>copiar(location.origin+location.pathname+'#'+consulta(),'Enlace de la consulta copiado');
 const limpiar=()=>{S.q='';S.desde='';S.hasta='';S.area='all';S.col=null;for(const k of FS)S[k]=new Set;syncForm();cambio()};
 $('#ixclear').onclick=limpiar;$('#results').addEventListener('click',e=>{if(e.target.closest('[data-ixclear]'))limpiar()});
 $('#ixfb').onclick=()=>{colocarFiltros();sh.showModal()};
 $('#ixx').onclick=$('#ixver').onclick=()=>sh.close();
 sh.addEventListener('click',e=>{if(e.target===sh)sh.close()});
 sh.addEventListener('close',()=>{sh.style.translate='';$('#ixfb').focus({preventScroll:true})});
 /* arrastrar la hoja hacia abajo para cerrarla (teléfono): sigue al dedo y, al soltar, se cierra o vuelve desde donde está */
 let y0=0,dy=0,t0=0,arr=false;const asa=$('#ixf .ixsh');
 asa.addEventListener('pointerdown',e=>{if(mqRail.matches||matchMedia('(min-width:761px)').matches||e.target.closest('button'))return;arr=true;y0=e.clientY;dy=0;t0=performance.now();sh.style.transition='none';asa.setPointerCapture(e.pointerId)});
 asa.addEventListener('pointermove',e=>{if(!arr)return;dy=Math.max(0,e.clientY-y0);sh.style.translate=`0 ${dy}px`});
 const soltar=()=>{if(!arr)return;arr=false;const v=dy/Math.max(1,performance.now()-t0);sh.style.transition='';if(dy>90||v>.6)sh.close();else sh.style.translate=''};
 asa.addEventListener('pointerup',soltar);asa.addEventListener('pointercancel',soltar);
 /* flechas arriba y abajo recorren las normas de la lista */
 $('#results').addEventListener('keydown',e=>{if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key)||!e.target.closest('.ixn'))return;const it=$$('#results .ixn a'),i=it.indexOf(e.target);if(i<0)return;e.preventDefault();
  const j=e.key==='Home'?0:e.key==='End'?it.length-1:Math.min(it.length-1,Math.max(0,i+(e.key==='ArrowDown'?1:-1)));it[j].focus();it[j].scrollIntoView({block:'nearest'})});
}
/* Mientras dura una transición de vista, el navegador dirige todos los toques a <html> (así lo define la especificación) y se
   perdían: una segunda pestaña tocada enseguida o un cambio de opinión a mitad del círculo del tema. Ahora el toque termina la
   transición en el acto y se entrega al control que hay debajo; si entretanto llega un toque más nuevo, gana el más nuevo. */
let vtActiva=null,repTok=0;
function transicion(fn){const vt=document.startViewTransition(fn);vtActiva=vt;vt.finished.finally(()=>{if(vtActiva===vt)vtActiva=null});return vt}
document.addEventListener('click',e=>{
 if(!vtActiva||e.target!==document.documentElement){if(e.isTrusted)repTok++;return}
 e.preventDefault();e.stopPropagation();const x=e.clientX,y=e.clientY,t=++repTok,vt=vtActiva;vt.skipTransition();
 vt.finished.finally(()=>requestAnimationFrame(()=>{if(t!==repTok)return;const c=document.elementFromPoint(x,y)?.closest('a[href],button,[role=button],label,input,select,textarea');
  if(c&&!c.disabled){if(c.matches('input,select,textarea'))c.focus();else c.click()}}))},true);
const swap=fn=>{if(document.startViewTransition&&!reduce)transicion(fn);else fn()};

/* ---------- international room ---------- */
/* las definiciones de los actos (firma, ratificación…) están en index.html: son fijas y así se ven desde la primera pintura */
let T={org:'all',sub:'all',sit:'all'};
function renderTreatyUI(){const orgs=['all',...new Set(TRE.map(t=>t.org))];$('#orgs').innerHTML=orgs.map(o=>`<button class="chip" data-org="${o}" aria-pressed="${o===T.org}" style="--k:${ORGC[o]||'#888'}">${o==='all'?'Todos los organismos':`<i></i>${esc(o)}`}</button>`).join('');
 $('#tmat').innerHTML='<option value="all">Todas</option>'+[...new Set(TRE.map(t=>t.sub))].map(s=>`<option>${esc(s)}</option>`).join('');
 const n=ALL.filter(d=>d.org).length;$('#tsit').innerHTML=`<option value="all">Todas</option><option value="pend">Pendiente de verificación (${n})</option><option value="rat" disabled>Ratificado o adherido (0 verificados)</option><option value="firm" disabled>Firmado sin ratificar (0 verificados)</option><option value="den" disabled>Denunciado (0 verificados)</option>`}
function renderTreaties(){$$('#orgs .chip').forEach(b=>b.setAttribute('aria-pressed',b.dataset.org===T.org));
 const r=ALL.filter(d=>d.org&&(T.org==='all'||d.org===T.org)&&(T.sub==='all'||d.sub===T.sub)&&(T.sit==='all'||d.sit===T.sit));
 $('#tgrid').innerHTML=r.map(d=>`<button class="card" data-open="${d.id}"><div class="cov"><div class="c3">${cvr(d)}</div></div><b>${esc(d.t)}</b><span>${esc(d.org)} · ${esc(d.sub)} · adoptado el ${fmt(d.ad)}</span><span class="dots"><span>Firma</span><span>Ratif./adhesión</span><span>Vigor</span></span><span>Ecuador: por verificar</span></button>`).join('')||'<div class="empty">Ningún tratado coincide.</div>'}
$('#orgs').addEventListener('click',e=>{const b=e.target.closest('[data-org]');if(!b)return;T.org=b.dataset.org;globo?.fijar(orgGlobo());swap(renderTreaties)});
$('#tmat').addEventListener('change',e=>{T.sub=e.target.value;asegurar('tratados');renderTreaties()});
$('#tsit').addEventListener('change',e=>{T.sit=e.target.value;asegurar('tratados');renderTreaties()});
/* globo de la Sala internacional: módulo aparte (js/biblioteca/globo.js), cargado al construir la vista */
let globo=null,globoP=null;
const orgGlobo=()=>T.org==='all'?null:T.org;
function cargarGlobo(){if(globoP)return globoP;
 const colores=Object.fromEntries(Object.entries(ORGC).map(([k,c])=>[k,{arco:c==='#3B4060'?'#9aa3d6':mix(c,'#fff',.25),punto:mix(c,'#fff',.3)}]));
 return globoP=import('./biblioteca/globo.js').then(m=>{globo=m.montarGlobo($('#globe'),{colores,reducido:()=>reduce,fino:fine});globo?.fijar(orgGlobo());return globo}).catch(()=>null)}
/* señalar un organismo en los filtros lo ilumina en el globo; el elegido queda resaltado */
const orgSenalado=e=>{const b=e.target.closest&&e.target.closest('[data-org]');return b&&b.dataset.org!=='all'?b.dataset.org:null};
$('#orgs').addEventListener('pointerover',e=>globo?.resaltar(orgSenalado(e)));
$('#orgs').addEventListener('pointerleave',()=>globo?.resaltar(null));
$('#orgs').addEventListener('focusin',e=>{if(e.target.matches(':focus-visible'))globo?.resaltar(orgSenalado(e))});
$('#orgs').addEventListener('focusout',()=>globo?.resaltar(null));

/* ---------- my readings ---------- */
/* lo que el lector guarda por norma: dónde se quedó la lectura, marcadores, subrayados y notas */
const pidLab=etiquetaId;
function renderLector(){const o=k=>{const v=store.get(k,{});return v&&typeof v==='object'&&!Array.isArray(v)?v:{}};
 const lec=o('lectura'),pag=o('lecturapag'),bm=o('marcadores'),sb=o('subrayados'),na=o('notasart');
 const ids=TEXTOS.filter(id=>byId[id]&&(lec[id]||pag[id]||(bm[id]||[]).length||(sb[id]||[]).length||Object.keys(na[id]||{}).length));
 const n=(x,a,b)=>x?`${x} ${x===1?a:b}`:'';
 $('#enlector').innerHTML=ids.length?ids.map(id=>{const d=byId[id],k=new Set((sb[id]||[]).map(h=>h&&h.k)).size,det=[n((bm[id]||[]).length,'marcador','marcadores'),n(k,'subrayado','subrayados'),n(Object.keys(na[id]||{}).length,'nota','notas')].filter(Boolean).join(' · ');
  const p=typeof lec[id]==='string'&&PID.test(lec[id])?lec[id]:'';
  return `<div class="nt">${cvr(d)}<div><b>${esc(d.t)}</b><p>${p?`Ibas en ${esc(pidLab(p))}`:pag[id]?`Ibas en la página ${+pag[id]} del original`:'Sin lectura en curso'}${det?` · ${det}`:''}</p></div><a class="btn" href="lector.html?n=${id}${p?'#'+p:pag[id]?'&vista=original#pagina-'+(+pag[id]):''}">Continuar</a></div>`}).join(''):`<div class="empty">Lo que leas, marques, subrayes o anotes en el lector aparecerá aquí. Ya puedes leer ${TEXTOS.filter(id=>byId[id]).map(id=>`<a href="lector.html?n=${id}">${esc(byId[id].ab||byId[id].t)}</a>`).join(', ')}.</div>`}
function renderReads(){renderLector();const rec=recent.filter(id=>byId[id]);const show=rec.length?rec:['n1','n3','n4'];
 $('#rtitle').textContent=rec.length?'Consultados recientemente':'Para empezar';$('#recent').innerHTML=show.map(id=>card(byId[id])).join('');
 $('#favs').innerHTML=favs.size?[...favs].filter(id=>byId[id]).map(id=>card(byId[id])).join(''):'<div class="empty" style="flex:1">Guarda una norma desde su ficha y aparecerá aquí.</div>';
 $('#ucols').innerHTML=ucols.length?ucols.map(c=>`<div class="uc"><div class="ms">${c.ids.filter(id=>byId[id]).slice(0,4).map(id=>cvr(byId[id])).join('')}</div><b>${esc(c.n)} <small style="color:var(--mute);font-weight:400">· ${c.ids.length}</small></b><button data-col="${c.id}">Ver</button><button data-delcol="${c.id}" aria-label="Eliminar ${esc(c.n)}">Eliminar</button></div>`).join(''):'<p style="color:var(--mute);font-size:14px">Todavía no tienes colecciones.</p>';renderDesk()}
$('#newc').addEventListener('submit',e=>{e.preventDefault();const n=$('#newcn').value.trim().slice(0,80);if(!n)return;ucols.push({id:'u'+Date.now(),n,ids:[]});store.set('ucols',ucols);$('#newcn').value='';renderReads();toast(`Colección «${n}» creada`)});

/* ---------- verificación ---------- */
const EST={ok:'Verificada',act:'Necesita actualización',pend:'Información pendiente'};
const ORD={2:'Segundo',3:'Tercer',4:'Cuarto',5:'Quinto',6:'Sexto',7:'Séptimo',8:'Octavo',9:'Noveno'};
/* «S 180» → «Suplemento del Registro Oficial n.º 180»; «2S 52» → «Segundo Suplemento del Registro Oficial n.º 52» */
const roTxt=r=>{const m=/^(RO|EC|EE|(\d)?S)\s+(\d+)(.*)$/.exec(r||'');if(!m)return r||'';const [,k,o,n,x]=m;
 return (k==='RO'?'Registro Oficial':k==='EC'?'Edición Constitucional del Registro Oficial':k==='EE'?'Edición Especial del Registro Oficial':(o?ORD[o]+' Suplemento':'Suplemento')+' del Registro Oficial')+' n.º '+n+x};
const fmtc=s=>s&&s.length===10?fmt(s):(s||'');
const estTag=d=>d.est?`<span class="tag est e-${d.est}"><i></i>${EST[d.est]}</span>`:'';
const detV=d=>d.v&&d.v.reformas_posteriores_detectadas?d.v.reformas_posteriores_detectadas.filter(x=>x.tipo!=='fe de erratas'):[];

/* ---------- ficha ---------- */
const bd=(s,txt)=>`<span class="bd ${s}">${txt||(s==='ref'?'Referencia, por cotejar':s==='ok'?'Revisado':'Pendiente de verificación')}</span>`;
const PV='Pendiente de verificación';
/* ---------- expediente: publicación, reformas, vigencia y derogación, línea de tiempo y fuentes oficiales ----------
   Lo usan la ficha (sección «Expediente») y el panel del índice. Cada concepto va aparte: publicación, última reforma conocida
   (la que consta en el texto consultado), reformas detectadas (un sumario oficial nombra la norma; contenido sin comprobar),
   reformas comprobadas (cotejadas y aprobadas: todavía ninguna), vigencia y derogación. Los tratados siguen sus propios criterios. */
const TRV='Para los tratados no se aplican los criterios de reforma y vigencia de las leyes nacionales. Enmiendas, protocolos, reservas, declaraciones y denuncias constan en el registro del depositario.';
function expFilas(d){const v=d.v||{},fila=(k,val,s,nota)=>[k,val,s,nota||''];
 if(esTr(d)){const c=v.consentimiento||{},e=v.entrada_en_vigor_ecuador||{},r=v.registro_oficial,f=v.firma||{};
  return[fila('Adopción',`${fmt(d.ad)}, ${d.pl}`,'ref'),fila('Firma de Ecuador',f.fecha?fmt(f.fecha):PV,f.fecha?f.estado:'pend'),
   fila('Ratificación o adhesión',c.fecha?`${cap(c.tipo)}: ${fmt(c.fecha)}`:PV,c.fecha?c.estado:'pend',c.nota),
   fila('Entrada en vigor internacional',v.entrada_en_vigor_general?fmt(v.entrada_en_vigor_general):PV,v.entrada_en_vigor_general?'ok':'pend'),
   fila('Entrada en vigor para Ecuador',e.fecha?fmt(e.fecha):PV,e.fecha?e.estado:'pend',e.nota),
   fila('Depositario',DEP[d.org]||PV,DEP[d.org]?'ref':'pend'),
   fila('Publicación en el Registro Oficial',r&&r.registro?`${roTxt(r.registro)}, ${fmt(r.fecha)}`:PV,r&&r.registro?r.estado:'pend',r&&r.nota)]}
 if(esPortal(d))return[fila('Tipo de recurso','Portal o colección de normas',''),fila('Publicación y reformas','No aplican a un portal',''  ,v.nota)];
 if(!v.publicacion)return[fila('Publicación original',PV,'pend')];
 const p=v.publicacion,u=v.ultima_reforma_conocida||{},t=v.texto_disponible||{},det=detV(d),cp=compV(d),vg=v.vigencia||{};
 return[fila('Publicación original',`${roTxt(p.registro)}, ${fmt(p.fecha)}`,p.estado,p.nota),
  fila('Última reforma conocida',u.registro?`${roTxt(u.registro)}, ${fmt(u.fecha)}`:'No identificada',u.registro?u.estado:'pend',[u.segun?`Según el ${u.segun}.`:'',u.nota].filter(Boolean).join(' ')),
  fila('Reformas posteriores detectadas',det.length?`${det.length} desde 2021`:'Ninguna detectada en los sumarios de 2021 a 2026','',det.length?'Un sumario oficial nombra la norma; su contenido no está comprobado ni incorporado al texto.':'No significa que la norma no tenga reformas: la vigilancia no cubre los años anteriores a 2021 ni las leyes cuyo sumario no la nombra.'),
  fila('Reformas comprobadas',cp.length?`${cp.length}`:'Ninguna aprobada todavía',''),
  fila('Vigencia','No confirmada para todo el articulado','','Ningún portal oficial ecuatoriano publica textos consolidados con valor oficial.'),
  fila('Derogación o inconstitucionalidad',vg.texto||PV,vg.estado||'pend'),
  fila('Texto consultado',t.tipo?`${cap(t.tipo)}${t.corte?', corte '+fmtc(t.corte):''}`:PV,t.tipo?'ref':'pend',t.desactualizado?'Es anterior a la última reforma conocida.':''),
  ...(v.discrepancias&&v.discrepancias.length?[fila('Discrepancias entre fuentes',v.discrepancias.join(' '),'pend')]:[])]}
function expEventos(d){const v=d.v||{};let ev=[];
 if(esTr(d)){const c=v.consentimiento||{},e=v.entrada_en_vigor_ecuador||{},r=v.registro_oficial,f=v.firma||{};
  ev=[{k:'ap',l:'Adopción',d:d.ad,t:d.pl,s:'ref'},f.fecha&&{k:'rf',l:'Firma de Ecuador',d:f.fecha,t:ORGN[d.org],s:f.estado},c.fecha&&{k:'rf',l:cap(c.tipo)+' de Ecuador',d:c.fecha,t:'Depósito del instrumento',s:c.estado},
   v.entrada_en_vigor_general&&{k:'vi',l:'Entrada en vigor internacional',d:v.entrada_en_vigor_general,t:'Según el depositario',s:'ok'},e.fecha&&{k:'vi',l:'Entrada en vigor para Ecuador',d:e.fecha,t:'Según el depositario',s:e.estado},
   r&&r.registro&&{k:'pu',l:'Publicación en el Registro Oficial',d:r.fecha,t:roTxt(r.registro),s:r.estado}]}
 else if(v.publicacion){const p=v.publicacion,u=v.ultima_reforma_conocida||{},t=v.texto_disponible||{};
  ev=[...(d.n===1?CRE:[{k:'pu',l:'Publicación original',d:p.fecha,t:roTxt(p.registro),s:p.estado}]),
   t.corte&&t.corte.length===10&&{k:'corte',l:'Corte del texto consultado',d:t.corte,t:'Hasta aquí llega el texto enlazado',c:'corte'},
   u.registro&&{k:'re',l:'Última reforma conocida',d:u.fecha,t:roTxt(u.registro),s:u.estado},
   ...detV(d).map(x=>({k:x.tipo.startsWith('sentencia')?'cc':'re',l:x.tipo==='enmienda'?'Enmienda detectada':x.tipo.startsWith('sentencia')?'Sentencia detectada':'Reforma detectada',d:x.fecha,t:x.edicion,s:'ok',sb:'Edición revisada',sm:'Contenido no comprobado ni incorporado al texto',c:'det'}))]}
 return ev.filter(e=>e&&e.d).sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:(a.k==='corte'?0:1)-(b.k==='corte'?0:1))}
function expLinea(d,panel){const ev=expEventos(d);if(!ev.length)return'';const y0=+ev[0].d.slice(0,4),y1=Math.max(2027,+ev[ev.length-1].d.slice(0,4)+1),paso=Math.max(1,Math.ceil((y1-y0)/5)),
 pos=s=>{const[y,m,dd]=s.split('-').map(Number);return((y+(m-1)/12+dd/365-y0)/(y1-y0)*100).toFixed(2)},anios=[];for(let y=y0;y<y1;y+=paso)anios.push(y);
 const escala=panel?'':`<div class="scale" aria-hidden="true">${anios.map(y=>`<span class="y" style="left:${pos(y+'-01-01')}%">${y}</span>`).join('')}${ev.map(e=>`<span class="dt" style="left:${pos(e.d)}%;--k:${KC[e.k]}"></span>`).join('')}</div>`;
 return `<h3>Línea de tiempo</h3>${panel?'':'<p class="expnota">Aprobación, publicación, vigencia y reforma son fechas distintas: cada una tiene su color.</p>'}${escala}<div class="ladder">${ev.map(e=>`<div class="ev${e.c?' '+e.c:''}" style="--k:${KC[e.k]}"><time datetime="${e.d}">${fmt(e.d)}</time><span class="k"></span><div><em>${esc(e.l)}</em><b>${esc(e.t)}</b>${e.sm?`<small>${esc(e.sm)}</small>`:''}${e.s?bd(e.s,e.sb):''}</div></div>`).join('')}</div>
 <p class="expnota">${esTr(d)?esc(TRV):'Punto lleno: dato de la publicación o del texto consultado; su marca dice el nivel de verificación de la cita. Punto hueco: reforma posterior detectada en un sumario oficial, con su contenido sin comprobar. Ninguna reforma tiene todavía comprobación jurídica publicada.'}</p>`}
function expFuentes(d,h='Fuentes oficiales y texto consultado'){const v=d.v||{},L=[];
 if(esTr(d)){(v.fuentes||[]).forEach(f=>L.push([f.tipo==='depositario'?'Registro del depositario':cap(f.tipo||'Fuente'),f.url,ORGN[d.org]]));if(!L.length)L.push([SRC[d.org][0],SRC[d.org][1],'Fuente del depositario'])}
 else{const p=v.publicacion,u=v.ultima_reforma_conocida,t=v.texto_disponible;
  if(p&&p.fuente)L.push([roTxt(p.registro),p.fuente,'Registro Oficial · publicación original']);
  if(u&&u.fuente)L.push([roTxt(u.registro),u.fuente,'Registro Oficial · última reforma conocida']);
  detV(d).forEach(x=>L.push([x.edicion,x.url,`Registro Oficial · ${x.tipo} detectada, ${fmt(x.fecha)}`]));
  (v.fuentes||[]).forEach(f=>f&&f.url&&L.push([cap(f.tipo||'Fuente oficial'),f.url,'']));
  if(t&&t.url)L.push(['Texto consultado',t.url,cap(t.tipo||'')])}
 return L.length?`<h3>${h}</h3><ul class="fof">${L.map(([n,u,s])=>`<li><span>${esc(n)}</span>${fuera(u,esc(host(u)||'Abrir'))}${s?`<small>${esc(s)}</small>`:''}</li>`).join('')}</ul>`:''}
function expediente(d,panel){return `<div class="exp"><dl class="dl">${expFilas(d).map(([k,val,s,n])=>`<dt>${esc(k)}</dt><dd><span>${esc(val)}</span>${s?bd(s):''}${n?`<small>${esc(n)}</small>`:''}</dd>`).join('')}</dl>${expLinea(d,panel)}${panel?expFuentes(d):''}</div>`}
function rows(d){if(d.org){const v=d.v||{};return[['Nombre',d.t,'ref'],['Organismo',ORGN[d.org],'ref'],['Materia',d.sub,''],['Tipo',d.ty,''],['Lugar de adopción',d.pl,'ref'],['Reservas y declaraciones',PV,'pend'],...(v.nota?[['Nota de verificación',v.nota,'']]:[])]}
 const base=[['Nombre registrado',d.t,''],['Nombre abreviado',d.ab||'Sin sigla registrada',''],['Materia',d.area,''],['Tipo',d.ty,''],['Número en el catálogo',`${AREA[d.area].code} ${String(d.n).padStart(2,'0')}`,'']];
 if(d.v&&(d.v.publicacion||esPortal(d)))return[...base,...(d.n===1?[['Aprobación','24 jul 2008, Asamblea Constituyente','ref']]:[]),
   ['Edición o reforma indicada por la fuente',d.edition||'La fuente no la indica',d.edition?'ref':'pend'],['Entrada en vigor',PV,'pend'],
   ['Enlace a la fuente',host(d.url)||PV,d.url?'ok':'pend'],['Revisión del enlace',d.review||PV,d.review?'ok':'pend']];
 if(d.n===1)return[...base,['Aprobación','24 jul 2008, Asamblea Constituyente','ref'],['Publicación','20 oct 2008, Registro Oficial N.º 449','ref'],['Entrada en vigor','20 oct 2008','ref'],['Última reforma verificada',PV,'pend'],['Vigencia',PV,'pend'],['Enlace a la fuente',host(d.url),'ok'],['Revisión del enlace',d.review||PV,d.review?'ok':'pend']];
 return[...base,['Edición o reforma indicada por la fuente',d.edition||'La fuente no la indica',d.edition?'ref':'pend'],['Aprobación y publicación',PV,'pend'],['Entrada en vigor',PV,'pend'],['Registro Oficial',PV,'pend'],['Estado',PV,'pend'],['Enlace a la fuente',host(d.url)||PV,d.url?'ok':'pend'],['Revisión del enlace',d.review||PV,d.review?'ok':'pend']]}
function facts(d){if(d.org)return[['Organismo',d.org,ORGN[d.org]],['Adopción',fmt(d.ad),d.pl],d.v&&d.v.consentimiento.fecha?[d.v.consentimiento.tipo==='adhesión'?'Adhesión de Ecuador':'Ratificación de Ecuador',fmt(d.v.consentimiento.fecha),'Según el depositario']:['Situación para Ecuador','Por verificar','Ante el depositario'],['Depositario',d.org==='CAN'?'Por verificar':d.org,DEP[d.org]?'Ver el expediente':'']];
  if(d.est)return[['Verificación',EST[d.est],'Ver el expediente'],['Edición indicada',d.edition||'No indicada','Según la fuente'],['Texto completo',d.pdf?'PDF disponible':'En la fuente',host(d.pdf||d.url)],['Enlace revisado',d.review||'—','Catálogo Lex Studium']];
 return[['Edición indicada',d.edition||'No indicada','Según la fuente'],['Tipo',d.ty,d.area],['Texto completo',d.pdf?'PDF disponible':'En la fuente',host(d.pdf||d.url)],['Enlace revisado',d.review||'—','Catálogo Lex Studium']]}
function renderFicha(id){const d=byId[id],p=pal(d),sp=split(d);
 const rel=d.n===1?['n16','n17','t-cadh','t-pidcp','n4']:ALL.filter(x=>x.id!==d.id&&(x.area===d.area||(d.org&&x.org===d.org))).slice(0,6).map(x=>x.id);
 const srcs=d.org?[[SRC[d.org][0],SRC[d.org][1],'Fuente del depositario. El estado de Ecuador debe consultarse ahí.'],['Cancillería del Ecuador','https://www.cancilleria.gob.ec','Política exterior y tratados suscritos por Ecuador.']]:[[[39,40,41].includes(d.n)?'Portal oficial':'Ficha de la fuente',d.url,d.note]];
 const note=store.get('note.'+id,'');
 $('#ficha').innerHTML=`<div class="fbar"><button class="btn ghost" id="fback"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>Biblioteca</button><span class="crumb">${esc(d.org?'Sala internacional · '+d.org:d.area+' · '+d.ty)}</span></div>
 <div class="fhead" style="--k:${p.c}"><div class="fh"><div class="cov3" id="fcover">${cvr(d)}</div><div class="hd"><div class="kick">${esc(sp.k)}${d.n?' · '+AREA[d.area].code+' '+String(d.n).padStart(2,'0'):''}</div><h1>${esc(d.t)}</h1>
 <div class="tags"><span class="tag" style="--k:${p.c}"><i></i>${esc(d.org?d.sub:d.area)}</span><span class="tag">${esc(d.ty)}</span>${d.ab?`<span class="tag">${esc(d.ab)}</span>`:''}${estTag(d)}</div></div>
 ${d.desc?`<p class="desc">${esc(d.desc)}</p>`:'<span></span>'}
 <div class="fa"><button class="btn ghost fav" id="favb" aria-pressed="${favs.has(id)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3h12v18l-6-4-6 4z"/></svg><span>${favs.has(id)?'Guardado':'Guardar'}</span></button>${TEXTOS.includes(id)?`<a class="btn" href="lector.html?n=${id}">Leer aquí</a>`:''}${d.url?`<a class="btn${TEXTOS.includes(id)?' ghost':''}" href="${esc(d.pdf||d.url)}" target="_blank" rel="noopener"${TEXTOS.includes(id)?' title="Texto de otra fuente, fuera de Lex Studium"':''}>${TEXTOS.includes(id)?'Otra fuente':d.pdf?'Abrir PDF':'Leer'}</a>`:`<a class="btn" href="#s-fuentes">Fuentes</a>`}<a class="btn ghost" href="#s-notas">Notas</a><select id="addcol" aria-label="Añadir a una colección"><option value="">Añadir a una colección…</option>${ucols.map(c=>`<option value="${c.id}">${esc(c.n)}${c.ids.includes(id)?' ✓':''}</option>`).join('')}</select></div></div></div>
 <div class="facts">${facts(d).map(([a,b,c])=>`<div class="fact"><small>${esc(a)}</small><b>${esc(b)}</b><small>${esc(c)}</small></div>`).join('')}</div>
 <div class="fbody"><nav class="toc" aria-label="Índice de la ficha"><a href="#s-exp">Expediente</a><a href="#s-datos">Identificación</a><a href="#s-fuentes">Fuentes y texto</a><a href="#s-cita">Cómo citar</a><a href="#s-notas">Mis notas</a><a href="#s-rel">Relacionados</a></nav><article class="fm">
 <div class="legend"><span>Estado de cada dato:</span>${bd('ok','Revisado: comprobado en la fuente oficial')}${bd('ref')}${bd('pend')}</div>
 <section id="s-exp"><h2>Expediente</h2>${expediente(d)}</section>
 <section id="s-datos"><h2>Identificación</h2>${d.est?`<p class="vmot"><b>${EST[d.est]}.</b> ${esc(d.v.estado_ficha.motivo)} <a href="metodologia.html#verificacion">Cómo verificamos</a></p>`:''}<dl class="dl">${rows(d).map(([k,v,s])=>`<dt>${esc(k)}</dt><dd><span>${esc(v)}</span>${s?bd(s):''}</dd>`).join('')}</dl></section>
 <section id="s-fuentes"><h2>Fuentes y texto</h2>${expFuentes(d,d.org?'Depositario':'Ediciones oficiales y texto consultado')}<h3 class="srch">Dónde leerla</h3><div class="srcs">${srcs.map(([n,u,t])=>`<div class="src"><h3>${esc(n)}</h3><span class="host">${esc(host(u))}</span><p>${esc(t||'')}</p><a class="btn ghost" href="${esc(u)}" target="_blank" rel="noopener">Abrir la fuente ↗</a></div>`).join('')}${d.pdf?`<div class="src"><h3>Documento PDF</h3><span class="host">${esc(host(d.pdf))}</span><p>Archivo enlazado por el catálogo. Algunos portales no permiten mostrarlo dentro de otra página.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn" href="${esc(d.pdf)}" target="_blank" rel="noopener">Abrir PDF ↗</a><button class="btn ghost" id="viewpdf">Mostrar aquí</button></div></div>`:''}</div><div id="viewer"></div></section>
  ${(c=>`<section id="s-cita"><h2>Cómo citar</h2><p class="cita-intro">Cita la norma por su publicación oficial. Cita Lex Studium solo si usas algo propio de esta ficha, como su resumen o su cronología.</p><div class="citas">
   <div class="cita"><h3>La norma <small>fuente oficial</small></h3><p class="ctx" id="cnorma">${esc(c.t)}</p><p class="cnote">${bd(c.s)} ${esc(c.n)} Completa lo que está entre corchetes y adapta el orden al estilo que pida tu facultad.</p><button class="btn ghost" type="button" data-copy="cnorma" data-ok="Cita de la norma copiada">Copiar cita de la norma</button></div>
   <div class="cita"><h3>Lex Studium <small>esta ficha</small></h3><p class="ctx" id="clex">${esc(citaLex(d))}</p><p class="cnote">Formato APA 7.ª edición para páginas web, con la fecha de hoy como fecha de consulta.</p><button class="btn ghost" type="button" data-copy="clex" data-ok="Cita de la ficha copiada">Copiar cita de la ficha</button></div></div></section>`)(citaNorma(d))}
 <section id="s-notas"><h2>Mis notas</h2><textarea class="notes" id="notes" placeholder="Artículos clave, dudas o conexiones con otras normas">${esc(note)}</textarea><div class="saved" id="saved">${note?'Guardado en este navegador':''}</div></section>
 <section id="s-rel"><h2>Relacionados</h2><div class="rel">${rel.map(x=>card(byId[x])).join('')}</div></section>
  <p class="report">¿Ves un dato incorrecto o un enlace roto? <a href="${esc(reportUrl(d))}" target="_blank" rel="noopener">Reportar un error en esta ficha</a> <span>(se abre en GitHub; necesitas una cuenta gratuita)</span> · <a href="metodologia.html">Cómo revisamos los datos</a></p></article></div>`;
 $('#fback').onclick=closeFicha;
  $$('#ficha [data-copy]').forEach(b=>b.onclick=()=>copiar($('#'+b.dataset.copy).textContent,b.dataset.ok));
 $('#favb').onclick=e=>toggleFav(id,e.currentTarget);
 $('#addcol').onchange=e=>{const c=ucols.find(x=>x.id===e.target.value);if(!c)return;if(!c.ids.includes(id))c.ids.push(id);store.set('ucols',ucols);toast(`Añadido a «${c.n}»`);renderReads();e.target.value=''};
 const vp=$('#viewpdf');if(vp)vp.onclick=()=>{$('#viewer').innerHTML=`<div class="viewer"><iframe src="${esc(d.pdf)}" title="PDF: ${esc(d.t)}" loading="lazy"></iframe><p>Si el visor queda en blanco, el portal no permite mostrar su archivo aquí: usa «Abrir PDF». Zoom, búsqueda y páginas son los del visor de tu navegador.</p></div>`;vp.remove()};
 let nt;$('#notes').oninput=e=>{clearTimeout(nt);nt=setTimeout(()=>{store.set('note.'+id,e.target.value);$('#saved').textContent='Guardado en este navegador'},400)};
 $$('#ficha .toc a,#ficha .fa a[href^="#"]').forEach(a=>a.onclick=e=>{e.preventDefault();const t=$('#ficha '+a.getAttribute('href'));t&&t.scrollIntoView({behavior:reduce?'auto':'smooth'})})}
function openFicha(id,src,push=true){if(!byId[id])return;if($('#ficha').hidden||preId===id)fichaReturn=openFicha.ret||document.activeElement;openFicha.ret=null;$('#sugg').hidden=true;recent=[id,...recent.filter(x=>x!==id)].slice(0,12);store.set('recent',recent);
 if(push)history.pushState({f:id},'','#ficha-'+id);
 const go=()=>{const f=$('#ficha');if(preId!==id)renderFicha(id);preId=null;f.style.removeProperty('opacity');f.style.removeProperty('will-change');f.inert=false;f.hidden=false;f.scrollTop=0;{const sc=openFicha.sec&&$('#'+openFicha.sec);openFicha.sec=null;if(sc)sc.scrollIntoView({block:'start',behavior:'instant'})}document.body.style.overflow='hidden';syncInertSoon(420);const h=$('#ficha h1');if(h){h.tabIndex=-1;h.focus({preventScroll:true})}};
 const sv=src&&src.querySelector('svg');
 if(document.startViewTransition&&!reduce&&sv){sv.style.viewTransitionName='book';const vt=document.startViewTransition(()=>{sv.style.viewTransitionName='';go();const f=$('#fcover svg');if(f)f.style.viewTransitionName='book'});vt.finished.finally(()=>{const f=$('#fcover svg');if(f)f.style.viewTransitionName=''})}
 else{go();$('#ficha').classList.remove('enter');void $('#ficha').offsetWidth;$('#ficha').classList.add('enter')}}
/* Ficha preparada de antemano (desde el escenario): se construye invisible e inerte mientras el libro se abre, y go() solo la muestra */
let preId=null;
function preFicha(id){const f=$('#ficha');if(!byId[id]||!f.hidden)return;renderFicha(id);preId=id;f.inert=true;f.style.opacity='0';f.style.willChange='opacity';f.hidden=false}
/* Al cerrar, la ficha sale con una transición de opacidad en el compositor; el trabajo pesado (listas, inert) se hace en el siguiente fotograma, mientras se ve la salida */
function hideFicha(){$('#ficha').hidden=true;preId=null;document.body.style.overflow=openRoom()?'hidden':'';
 later(()=>{syncInert();if(!$('#ficha').hidden||!stage.hidden)return;
  if(!refocus(fichaReturn)){const r=openRoom(),h=r?r.querySelector('h1'):$(TITULO[vista]);if(h){h.tabIndex=-1;h.focus({preventScroll:true})}}
  if(vista==='espacio'){renderReads();renderNotes()}})}
/* ---------- capas: lo que queda debajo de un diálogo abierto se vuelve inerte (ni foco ni lector de pantalla) ---------- */
let fichaReturn=null,roomReturn=null;
/* inert sobre toda la página obliga a recalcular el estilo de miles de elementos: se aplica cuando termina la animación de entrada */
let inertT=0;function syncInertSoon(ms){clearTimeout(inertT);if(reduce){syncInert();return}inertT=setTimeout(syncInert,ms)}
const later=fn=>requestAnimationFrame(()=>setTimeout(fn,0));
function syncInert(){clearTimeout(inertT);const top=!stage.hidden?stage:!$('#ficha').hidden?$('#ficha'):openRoom()||null;
 [$('header.top'),$('main'),$('footer.foot'),$('nav.tabs'),$('#ficha'),...salas()].forEach(el=>{if(el)el.inert=!!top&&el!==top})}
function refocus(el){if(el&&el.isConnected&&!el.closest('[hidden]')&&!el.closest('[inert]')){el.focus({preventScroll:true});return true}return false}
function closeFicha(){if(history.state&&history.state.f)history.back();else{history.replaceState(null,'','#'+consulta());hideFicha();irA('catalogo',{animar:false,foco:false})}}
/* Comunidad en pausa: para reactivarla, poner true, quitar «hidden» de los enlaces [data-community] y usar 5 columnas en .tabs (móvil). */
const COMMUNITY_ENABLED=false;
const ROOMS=COMMUNITY_ENABLED?{'comunidad':'#r-comunidad'}:{};
/* salas superpuestas: solo las secciones .room hijas directas de <body>; ningún otro elemento con esa clase cuenta como sala abierta */
const salas=()=>$$('body>.room'),openRoom=()=>salas().find(r=>!r.hidden);
function showRoom(sel){const was=openRoom(),ae=document.activeElement;salas().forEach(r=>{if('#'+r.id===sel){if(r.hidden){r.hidden=false;r.scrollTop=0;r.classList.remove('enter');void r.offsetWidth;r.classList.add('enter');if(sel==='#r-espacio')renderSpace();else loadDocs()}}else r.hidden=true});document.body.style.overflow=sel||!$('#ficha').hidden?'hidden':'';
 const now=openRoom();if(now&&now!==was){now.inert=false;if(was)syncInert();else{roomReturn=ae;syncInertSoon(420)}const h=now.querySelector('h1');if(h){h.tabIndex=-1;h.focus({preventScroll:true})}}
 else if(!now&&was)later(()=>{syncInert();if($('#ficha').hidden&&stage.hidden&&!openRoom()&&!refocus(roomReturn))$('#mebtn').focus({preventScroll:true})})}
/* ---------- vistas independientes: Sala, Catálogo, Tratados y Mi espacio ----------
   Una sola vista está en el documento; las demás quedan ocultas: sin estilo, maquetación, pintura ni animaciones. Cada una se
   construye la primera vez que se abre y recuerda dónde se dejó (también al recargar o al volver del lector). El cambio usa la
   API View Transitions: la vista nueva entra por el lado hacia el que se navega y las barras superior e inferior quedan quietas. */
const VISTAS=['sala','catalogo','tratados','espacio'];
const VH=new Map(Object.entries({'':'sala',inicio:'sala',colecciones:'sala',materias:'sala',catalogo:'catalogo',indice:'catalogo',tratados:'tratados','mi-espacio':'espacio',lecturas:'espacio',espacio:'espacio'}));
const HASH_VISTA={sala:'#inicio',catalogo:'#indice',tratados:'#tratados',espacio:'#mi-espacio'};
const TITULO={sala:'#inicio h1',catalogo:'#catalogo h2',tratados:'#tratados h2',espacio:'#pname'};
let vista=null,listo=false,navTok=0;const posVista={sala:0,catalogo:0,tratados:0,espacio:0};
const hashDe=s=>{s=String(s||'').replace(/^#/,'');try{return decodeURIComponent(s)}catch{return s}};
const enVista=id=>{const el=id&&document.getElementById(id);return el?el.closest('[data-vista]'):null};
const sinQ=h=>String(h).split('?')[0];
const vistaDe=h=>{h=sinQ(h);return VH.get(h)||enVista(h)?.dataset.vista||null};
/* una sección dentro de la vista: colecciones, materias o un apartado de Mi espacio */
const anclaDe=h=>(h=sinQ(h))==='lecturas'?'e-lecturas':h==='colecciones'||h==='materias'||(!VH.has(h)&&enVista(h))?h:null;
/* el desplazamiento lo lleva cada vista: el navegador no debe restaurar uno ajeno al volver atrás */
try{history.scrollRestoration='manual';const t=performance.getEntriesByType('navigation')[0]?.type;
 if(t==='reload'||t==='back_forward'){const g=JSON.parse(sessionStorage.getItem('lexv2.vistas')||'{}');for(const v of VISTAS)if(Number.isFinite(g[v])&&g[v]>=0)posVista[v]=g[v]}}catch{}
addEventListener('pagehide',()=>{if(vista)posVista[vista]=scrollY;try{sessionStorage.setItem('lexv2.vistas',JSON.stringify(posVista))}catch{}});
function marcarNav(v){const h=HASH_VISTA[v];$$('header.top a[href^="#"]:not([data-skip]),nav.tabs a').forEach(a=>{if(a.getAttribute('href')===h)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')})}
function construir(v){if(v==='catalogo'||v==='tratados')asegurar(v);else if(v==='espacio')renderSpace()}
function aplicar(v){const sala=$('#inicio');if(!sala.hidden&&v!=='sala')sala.classList.add('asentado');
 const entra=v==='tratados'&&$('#tratados').hidden;
 $$('[data-vista]').forEach(s=>{const on=s.dataset.vista===v;if(s.hidden===on)s.hidden=!on});delete root.dataset.vistaInicial;if(entra)globo?.entrar();marcarNav(v);if(listo)construir(v)}
function enfocar(v,sel){const el=$(typeof sel==='string'?sel:TITULO[v]);if(!el)return;if(typeof sel!=='string'&&!el.hasAttribute('tabindex'))el.tabIndex=-1;el.focus({preventScroll:true})}
/* ancla: sección a la que ir dentro de la vista; arriba: al principio; si no, donde se dejó */
function irA(v,{ancla=null,arriba=false,animar=true,foco=true}={}){if(!VISTAS.includes(v))v='sala';const de=vista;
 const mover=suave=>{const t=ancla&&document.getElementById(ancla),b=suave&&!reduce?'smooth':'instant';
  if(t){asegurar(ancla);t.scrollIntoView({block:'start',behavior:b})}else if(arriba||!suave)scrollTo({top:arriba?0:posVista[v],behavior:b})};
 if(v===de){if(ancla||arriba)mover(true);return}
 if(de)posVista[de]=scrollY;vista=v;
 const cambio=()=>{aplicar(v);mover(false);if(foco)enfocar(v,foco)};
 if(animar&&de&&!reduce&&document.startViewTransition&&document.visibilityState==='visible'){const tok=++navTok;
  root.dataset.nav=VISTAS.indexOf(v)>VISTAS.indexOf(de)?'adelante':'atras';
  transicion(cambio).finished.finally(()=>{if(tok===navTok)delete root.dataset.nav})}
 else cambio()}
/* los enlaces a una vista no saltan por la página: cambian de vista, con su entrada en el historial */
function navegar(h,opc){const v=vistaDe(h)||'sala',ancla=anclaDe(h),misma=v===vista;
 if(!misma)history.pushState({i:(history.state&&history.state.i||0)+1},'','#'+h);else if(ancla&&location.hash!=='#'+h)history.replaceState(history.state,'','#'+h);
 irA(v,{ancla,arriba:misma&&!ancla,...opc})}
const alCatalogo=()=>navegar(consulta(),{arriba:true});
/* la consulta de la dirección pasa al índice; sin consulta (#indice, #catalogo) se conserva la que había y se escribe en la dirección */
function ixDesdeURL(){const raw=location.hash.split('?')[1];if(raw===undefined){if(hechas.has('catalogo'))urlIndice();return}
 const antes=consulta();leerConsulta(raw);if(hechas.has('catalogo')){syncForm();if(consulta()!==antes)renderIndice()}}
function alBuscador(){if(vista!=='sala')navegar('inicio',{arriba:true,foco:'#q'});else $('#q').focus()}
document.addEventListener('click',e=>{if(e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
 const a=e.target.closest&&e.target.closest('a[href^="#"]');if(!a||a.hasAttribute('data-jump')||a.hasAttribute('data-skip')||a.closest('#ficha,#stage,.room'))return;
 const h=hashDe(a.getAttribute('href')),v=vistaDe(h);if(!v)return;e.preventDefault();navegar(h)});
/* al apoyar el dedo (o el puntero) en una pestaña, la vista se construye ya: al soltarlo solo queda mostrarla */
document.addEventListener('pointerdown',e=>{const a=e.target.closest&&e.target.closest('nav.tabs a,header.top a');if(!a)return;const v=vistaDe(hashDe(a.getAttribute('href')));if(v&&v!==vista&&v!=='espacio')construir(v)},{passive:true});
/* atrás y adelante, enlaces externos con #, o la dirección escrita a mano. Se llama dos veces por paso (popstate y hashchange):
   la vista se fija al empezar el cambio, así que la segunda no hace nada */
function route(){const h=hashDe(location.hash);if(h.startsWith('ficha-')&&byId[h.slice(6)]){openFicha(h.slice(6),null,false);return}
 const conFicha=!$('#ficha').hidden;if(conFicha)hideFicha();if(!stage.hidden)unstage(false);
 showRoom(ROOMS[h]||'');if(ROOMS[h])return;
 const v=vistaDe(h);if(v){irA(v,{ancla:anclaDe(h),animar:!conFicha,foco:!conFicha});if(v==='catalogo')ixDesdeURL()}}
/* «← Biblioteca» vuelve atrás solo si la entrada anterior es de esta página (i cuenta los pasos dados dentro de ella); si no, a la Sala */
function closeRoom(){if(history.state&&history.state.i)history.back();else{history.replaceState(null,'',location.pathname+location.search);route()}}
addEventListener('popstate',route);addEventListener('hashchange',route);

/* ---------- clicks ---------- */
document.addEventListener('click',e=>{if(e.target.closest('#stage'))return;
 if(e.target.closest('[data-skip]')){e.preventDefault();alBuscador();return}
 if(e.target.closest('[data-rclose]')){closeRoom();return}
 const jm=e.target.closest('[data-jump]');if(jm){e.preventDefault();const t=document.querySelector(jm.getAttribute('href'));t&&t.scrollIntoView({behavior:reduce?'auto':'smooth',block:'start'});return}
 const g=e.target.closest('[data-go]');if(g){navegar(hashDe(g.dataset.go));return}
 if(e.target.closest('[data-all]')){S.q=$('#q').value;$('#sugg').hidden=true;if(hechas.has('catalogo'))syncForm();catalogo();alCatalogo();return}
 const cl=e.target.closest('[data-col]');if(cl){S.col=cl.dataset.col;S.area='all';if(hechas.has('catalogo'))syncForm();catalogo();alCatalogo();return}
 if(e.target.closest('[data-clearcol]')){S.col=null;catalogo();return}
 const dc=e.target.closest('[data-delcol]');if(dc){if(dc.dataset.sure){ucols=ucols.filter(x=>x.id!==dc.dataset.delcol);store.set('ucols',ucols);renderReads();toast('Colección eliminada')}else{dc.dataset.sure=1;dc.textContent='¿Seguro?';dc.style.color='var(--acc)'}return}
 const ar=e.target.closest('[data-area]');if(ar){S.area=S.area===ar.dataset.area&&ar.classList.contains('dr')?'all':ar.dataset.area;S.col=null;if(hechas.has('catalogo'))syncForm();catalogo();if(ar.classList.contains('dr'))alCatalogo();return}
 const sp=e.target.closest('[data-spine]');if(sp){present(sp);return}
 const fx=e.target.closest('[data-favx]');if(fx){toggleFav(fx.dataset.favx,fx);return}
 const ci=e.target.closest('[data-cita]');if(ci){openFicha.sec='s-cita';openFicha(ci.dataset.cita,null);return}
 const o=e.target.closest('[data-open]');if(!o)return;if(o.tagName==='A'){if(e.metaKey||e.ctrlKey||e.shiftKey||e.button)return;e.preventDefault()}
 if(o.hasAttribute('data-exp')&&vista==='catalogo'&&conExp()){elegir(o.dataset.open);return}
 openFicha(o.dataset.open,o.classList.contains('card')?o.querySelector('.c3'):null)});
document.addEventListener('click',e=>{if(!e.target.closest('#sform'))$('#sugg').hidden=true},true);
/* Inclinación de las portadas del catálogo. Un solo elemento activo; se lee su rectángulo una vez al entrar y la transformación se
   escribe en requestAnimationFrame con un suavizado exponencial que depende del tiempo transcurrido, no del número de fotogramas
   (igual de fluido a 60, 90 o 120 Hz). Solo la portada activa tiene will-change; al salir vuelve a su sitio con una transición CSS. */
{let el=null,rect=null,tx=0,ty=0,cx=0,cy=0,raf=0,last=0;
 const frame=t=>{raf=0;if(!el)return;const dt=last?Math.min(64,t-last):16;last=t;const k=1-Math.exp(-dt/70);cx+=(tx-cx)*k;cy+=(ty-cy)*k;
  el.style.transform=`rotateX(${cy.toFixed(2)}deg) rotateY(${cx.toFixed(2)}deg)`;if(Math.abs(tx-cx)>.02||Math.abs(ty-cy)>.02)raf=requestAnimationFrame(frame);else last=0};
 const leave=()=>{if(!el)return;const x=el;el=null;rect=null;if(raf){cancelAnimationFrame(raf);raf=0}last=0;x.style.transition='';x.style.transform='';setTimeout(()=>{if(x!==el)x.style.willChange=''},500)};
 document.addEventListener('pointermove',e=>{if(!fine||reduce||e.pointerType!=='mouse')return;const c=e.target.closest&&e.target.closest('.card .c3');
  if(c!==el){leave();if(!c)return;el=c;rect=c.getBoundingClientRect();c.style.willChange='transform';c.style.transition='none';cx=cy=0}
  if(!el)return;
  tx=((e.clientX-rect.left)/rect.width-.5)*16;ty=-((e.clientY-rect.top)/rect.height-.5)*12;if(!raf)raf=requestAnimationFrame(frame)},{passive:true});
 document.documentElement.addEventListener('pointerleave',leave);addEventListener('scroll',()=>{if(el)rect=el.getBoundingClientRect()},{passive:true})}

/* ---------- theme ---------- */
/* El tema se elige en Mi espacio › Preferencias: claro, oscuro o el del sistema (sin lexv2.theme). el script de cabecera (scripts/cabecera.js) lo aplica antes de pintar;
   aquí se repite por si ese script faltara, y se cambia con un círculo que se abre desde el botón pulsado. */
const root=document.documentElement;const th=clean.theme(store.get('theme',null));if(th)root.dataset.theme=th;
function ponerTema(v){if(v){root.dataset.theme=v;store.set('theme',v)}else{delete root.dataset.theme;try{localStorage.removeItem('lexv2.theme')}catch(_){}}self.lexBarra?.(v);syncPrefs()}
/* temaUlt: la última elección. Si se elige otra antes de que el navegador aplique la anterior, la transición pendiente aplica la última */
let temaTok=0,temaUlt=null;
function cambiarTema(v,b){const oscuro=t=>t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;
 const actual=temaUlt??(root.dataset.theme||'');temaUlt=v;if(actual===v)return;
 /* sin cambio visible (p. ej. de «Sistema» a su mismo color) no hay círculo */
 if(oscuro(actual)===oscuro(v)||!document.startViewTransition||reduce||!root.animate||!b){ponerTema(v);return}
 /* El círculo se anima con WAAPI sobre el pseudoelemento de la transición: no se escriben variables en :root,
    que obligarían a recalcular el estilo de toda la página antes de capturar la instantánea. */
 const q=b.getBoundingClientRect(),x=q.left+q.width/2,y=q.top+q.height/2,r=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y)),tok=++temaTok;root.classList.add('tvt');
 const vt=transicion(()=>ponerTema(temaUlt));
 vt.ready.then(()=>root.animate({clipPath:[`circle(0px at ${x}px ${y}px)`,`circle(${r}px at ${x}px ${y}px)`]},{duration:600,easing:'cubic-bezier(.4,0,.2,1)',pseudoElement:'::view-transition-new(root)'})).catch(()=>{});
 vt.finished.finally(()=>{if(tok===temaTok)root.classList.remove('tvt')})}
/* otra pestaña cambió el tema: esta lo sigue sin animación */
addEventListener('storage',e=>{if(e.key==='lexv2.theme'||e.key===null){temaUlt=null;const t=clean.theme(store.get('theme',null));if(t)root.dataset.theme=t;else delete root.dataset.theme;self.lexBarra?.(t);syncPrefs()}});

/* ---------- cuenta local: perfil, notas, preferencias, copia ---------- */
const AV_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>';
let prof=clean.profile(store.get('profile',{}));
const initials=n=>n.trim().split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase();
function renderAvatar(){const n=(prof.name||'').trim();$$('[data-av]').forEach(a=>{a.innerHTML=safeImg(prof.avatar)?`<img src="${esc(safeImg(prof.avatar))}" alt="">`:n?esc(initials(n)):AV_ICON});$('#mebtn').setAttribute('aria-label',n?`Mi espacio de ${n}`:'Mi espacio')}
function renderProfile(){const n=(prof.name||'').trim();$('#pname').textContent=n||'Tu espacio de estudio';
 $('#pmeta').textContent=[prof.inst,prof.sem,prof.interest].filter(Boolean).join(' · ')||'Completa tu perfil para personalizar este espacio.';
 $('#pbio').textContent=prof.bio||'';$('#pbio').hidden=!prof.bio;
 $('#phead').style.setProperty('--cv',safeImg(prof.cover)?`url("${safeImg(prof.cover)}")`:'');
 const f=$('#pform');['name','inst','sem','interest','bio'].forEach(k=>f.elements[k].value=prof[k]||'');renderAvatar()}
function saveProf(next,msg){next=clean.profile(next);try{localStorage.setItem('lexv2.profile',JSON.stringify(next));prof=next;renderProfile();toast(msg);return true}catch(e){toast('No hay espacio suficiente en este navegador para esa imagen');return false}}
$('#pform').addEventListener('submit',e=>{e.preventDefault();const f=e.target,n={...prof};['name','inst','sem','interest','bio'].forEach(k=>n[k]=f.elements[k].value.trim());if(saveProf(n,'Perfil guardado'))$('#pstat').textContent='Guardado en este navegador.'});
function shrink(file,mw,mh,q){return new Promise((ok,ko)=>{const u=URL.createObjectURL(file),img=new Image();img.onload=()=>{const r=Math.min(mw/img.width,mh/img.height,1),c=document.createElement('canvas');c.width=Math.round(img.width*r);c.height=Math.round(img.height*r);c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(u);ok(c.toDataURL('image/jpeg',q))};img.onerror=()=>{URL.revokeObjectURL(u);ko()};img.src=u})}
$('#avin').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{saveProf({...prof,avatar:await shrink(f,400,400,.86)},'Foto actualizada')}catch(_){toast('No se pudo leer esa imagen')}});
$('#cvin').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{saveProf({...prof,cover:await shrink(f,1600,640,.8)},'Portada actualizada')}catch(_){toast('No se pudo leer esa imagen')}});
$('#noimg').onclick=()=>{const n={...prof};delete n.avatar;delete n.cover;saveProf(n,'Imágenes quitadas')};
function renderNotes(){const items=ALL.map(d=>[d,store.get('note.'+d.id,'')]).filter(([,t])=>t&&t.trim());
 $('#mynotes').innerHTML=items.length?items.map(([d,t])=>`<div class="nt">${cvr(d)}<div><b>${esc(d.t)}</b><p>${esc(t.trim().slice(0,220))}</p></div><button class="btn ghost" data-open="${d.id}">Abrir ficha</button></div>`).join(''):'<div class="empty">Escribe una nota en la ficha de cualquier norma y aparecerá aquí.</div>'}
function syncPrefs(){const t=root.dataset.theme||'';$$('#pth button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===t));const m=store.get('motion','');$$('#pmo button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===m))}
function applyMotion(){const m=store.get('motion','')==='reduce'?'reduce':'';if(m)root.dataset.motion=m;else delete root.dataset.motion;reduce=sysReduce||m==='reduce';globo?.refrescar()}
$('#pth').onclick=e=>{const b=e.target.closest('button');if(b)cambiarTema(b.dataset.v,b)};
$('#pmo').onclick=e=>{const b=e.target.closest('button');if(!b)return;store.set('motion',b.dataset.v);applyMotion();syncPrefs()};
const myKeys=()=>{try{return Object.keys(localStorage).filter(k=>k.startsWith('lexv2.'))}catch(e){return[]}};
$('#dexp').onclick=()=>{const o={app:'Lex Studium',version:1,fecha:new Date().toISOString(),datos:Object.fromEntries(myKeys().map(k=>[k.slice(6),localStorage.getItem(k)]))};const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(o,null,1)],{type:'application/json'}));a.download='lex-studium-mis-datos.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);toast('Copia descargada')};
$('#dimp').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(f.size>8e6){toast('El archivo es demasiado grande para ser una copia de Lex Studium');return}
 try{const o=JSON.parse(await f.text());if(!o||o.app!=='Lex Studium'||!o.datos||typeof o.datos!=='object'||Array.isArray(o.datos))throw 0;
  /* Solo se aceptan claves conocidas y valores con la forma esperada; todo lo demás se descarta sin ejecutarse ni guardarse. */
  const ok=[];let skip=0;for(const [k,raw] of Object.entries(o.datos)){let v;try{v=typeof raw==='string'?JSON.parse(raw):undefined}catch(_){v=undefined}const c=v===undefined?undefined:cleanEntry(k,v);if(c===undefined){skip++;continue}ok.push(['lexv2.'+k,JSON.stringify(c)])}
  if(!ok.length)throw 0;ok.forEach(([k,v])=>localStorage.setItem(k,v));
  toast(`Copia importada: ${ok.length} ${ok.length===1?'dato':'datos'}${skip?`, ${skip} descartados por no ser válidos`:''}`);setTimeout(()=>location.reload(),1400)}
 catch(_){toast('Ese archivo no es una copia válida de Lex Studium')}});
const sure=(b,fn)=>{if(b.dataset.sure){fn();delete b.dataset.sure;b.textContent=b.dataset.t}else{b.dataset.t=b.textContent;b.dataset.sure=1;b.textContent='¿Seguro?';setTimeout(()=>{if(b.dataset.sure){delete b.dataset.sure;b.textContent=b.dataset.t}},4000)}};
$('#dhist').onclick=e=>sure(e.currentTarget,()=>{recent=[];store.set('recent',[]);renderReads();toast('Historial borrado')});
$('#dall').onclick=e=>sure(e.currentTarget,()=>{myKeys().forEach(k=>localStorage.removeItem(k));store.set('migrated',true);toast('Datos borrados');setTimeout(()=>location.reload(),700)});
function renderSpace(){renderProfile();renderReads();renderNotes();syncPrefs()}
/* Migración única desde la versión anterior (lexData, mismo sitio) */
function migrate(){if(store.get('migrated',false))return;let old=null;try{old=JSON.parse(localStorage.getItem('lexData')||'null')}catch(e){}
 if(old&&typeof old==='object'){const p=old.profile||{};if(!store.get('profile',null)&&Object.keys(p).length){prof={name:p.name&&p.name!=='Estudiante'?p.name:'',inst:p.institution||'',sem:p.semester||'',interest:p.interest||'',bio:p.bio||'',avatar:p.avatar||'',cover:p.cover||''};prof=clean.profile(prof);try{localStorage.setItem('lexv2.profile',JSON.stringify(prof))}catch(e){}}
  const before=favs.size;(old.savedLaws||[]).forEach(t=>{const d=ALL.find(x=>x.ft===t);if(d)favs.add(d.id)});if(favs.size!==before)store.set('favs',[...favs])}
 store.set('migrated',true)}

/* ---------- comunidad: material publicado en materiales/ ---------- */
const MREPO='cuentautmach-svg/lex-studium',MTYPES=/\.(pdf|docx?|pptx?|xlsx?|odt|ods|odp|txt|md|epub|zip|png|jpe?g|webp)$/i;
const EXTC={PDF:'#a3302a',DOC:'#2b4f9e',DOCX:'#2b4f9e',ODT:'#2b4f9e',PPT:'#b45a1d',PPTX:'#b45a1d',ODP:'#b45a1d',XLS:'#2f7a4a',XLSX:'#2f7a4a',ODS:'#2f7a4a'};
let docs=null,docsBusy=false;
$('#propose').href=`https://github.com/${MREPO}/issues/new?`+new URLSearchParams({title:'Propuesta de material: ',body:'**Título del material:**\n\n**Materia:**\n\n**Autor o autora:**\n\n**Enlace al archivo:**\n\n- [ ] El material es mío o tengo permiso para compartirlo.\n- [ ] No contiene datos personales de terceros.'});
const fsize=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(0)+' KB':(n/1048576).toFixed(1)+' MB';
const niceName=p=>p.split('/').pop().replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').trim();
function renderDocs(){if(!docs)return;const q=norm($('#dq').value.trim());const r=docs.filter(x=>!q||norm(x.path).includes(q));
 $('#dst').textContent=docs.length?`${r.length} de ${docs.length} ${docs.length===1?'archivo':'archivos'}`:'';
 $('#docs').innerHTML=r.length?r.map(x=>{const ext=x.path.split('.').pop().toUpperCase(),dir=x.path.split('/').slice(1,-1).join(' · '),u=x.path.split('/').map(encodeURIComponent).join('/');
  return `<div class="doc" style="--k:${EXTC[ext]||'#6b6e7c'}"><span class="ext">${esc(ext)}</span><b>${esc(niceName(x.path))}</b><small>${esc([dir,fsize(x.size||0)].filter(Boolean).join(' · '))}</small><div class="acts"><a class="btn ghost" href="${u}" target="_blank" rel="noopener">Abrir</a><a class="btn ghost" href="${u}" download>Descargar</a></div></div>`}).join('')
  :`<div class="empty" style="grid-column:1/-1">${docs.length?'No hay material con esa búsqueda.':'Todavía no hay material publicado. Cuando la administración publique el primero, aparecerá aquí.'}</div>`}
async function loadDocs(force){if(docsBusy||(docs&&!force))return renderDocs();docsBusy=true;
 try{const c=sessionStorage.getItem('lexv2.docs');if(c&&!force){docs=JSON.parse(c);renderDocs();return}}catch(e){}
 $('#dst').textContent='Consultando el material publicado…';$('#docs').innerHTML='';
 try{const r=await fetch(`https://api.github.com/repos/${MREPO}/git/trees/main?recursive=1`,{headers:{Accept:'application/vnd.github+json'}});if(!r.ok)throw new Error('GitHub respondió '+r.status);const j=await r.json();
  docs=(j.tree||[]).filter(x=>x.type==='blob'&&x.path.startsWith('materiales/')&&MTYPES.test(x.path)&&!/^(_|README\.)/i.test(x.path.split('/').pop())).map(x=>({path:x.path,size:x.size})).sort((a,b)=>a.path.localeCompare(b.path,'es'));
  try{sessionStorage.setItem('lexv2.docs',JSON.stringify(docs))}catch(e){}renderDocs()}
 catch(err){docs=null;$('#dst').textContent='';$('#docs').innerHTML=`<div class="empty" style="grid-column:1/-1">No se pudo consultar el material ahora (${esc(err.message)}). <button class="btn ghost" id="dretry" style="margin-top:12px">Reintentar</button><br><small>También puedes verlo en <a href="https://github.com/${MREPO}/tree/main/materiales" target="_blank" rel="noopener">la carpeta de GitHub</a>.</small></div>`;$('#dretry').onclick=()=>loadDocs(true)}
 finally{docsBusy=false}}
$('#dq').addEventListener('input',renderDocs);
applyMotion();

/* ---------- boot ---------- */
/* Secciones bajo el pliegue. Se construyen en orden cuando se acercan a la vista, cuando el navegador queda en reposo
   o cuando una acción las necesita (enlace, filtro, colección). Así la primera pintura solo arma el vestíbulo. */
const SECC={colecciones:renderCols,materias:renderCab,catalogo:()=>{renderFilters();renderIndice()},
 tratados:()=>{renderTreatyUI();renderTreaties();cargarGlobo()}};
const hechas=new Set();
/* cada sección se construye sola y cuando hace falta: Colecciones y Materias al acercarse a la vista; Catálogo y Tratados al abrir su
   vista o al apoyar el dedo en su pestaña. Nada se construye de antemano para una vista que no se ha abierto. */
function asegurar(id){if(!listo||!SECC[id]||hechas.has(id))return;hechas.add(id);secIO.unobserve($('#'+id));SECC[id]()}
const pausa=()=>window.scheduler&&scheduler.yield?scheduler.yield():new Promise(r=>setTimeout(r,0));
/* al acercarse, una sección por tarea: el navegador puede pintar y responder entre una y otra */
const cola=new Set();let drenando=false;
async function drenar(){if(drenando)return;drenando=true;while(cola.size){const k=cola.values().next().value;cola.delete(k);asegurar(k);await pausa()}drenando=false}
const secIO=new IntersectionObserver(es=>{es.forEach(e=>{if(e.isIntersecting)cola.add(e.target.id)});drenar()},{rootMargin:'900px 0px'});
const catalogo=()=>hechas.has('catalogo')?renderIndice():asegurar('catalogo');
function diferir(){['colecciones','materias'].forEach(k=>{if(!hechas.has(k))secIO.observe($('#'+k))})}
let rt;addEventListener('resize',()=>{clearTimeout(rt);rt=setTimeout(()=>{renderHall()},150)});
/* la vista de la dirección se fija antes de que lleguen los datos: un enlace a otra vista no enseña antes la Sala */
aplicar(vista=vistaDe(hashDe(location.hash))||'sala');
Promise.all([fetch('biblioteca/catalogo.json').then(r=>{if(!r.ok)throw new Error(r.status);return r.json()}),fetch('biblioteca/verificacion.json').then(r=>r.ok?r.json():null).catch(()=>null),cargarTextos()]).then(async([cat,ver,tx])=>{TEXTOS=tx;build(cat,ver);if(vista==='catalogo'){const raw=location.hash.split('?')[1];if(raw!==undefined)leerConsulta(raw)}migrate();renderHall();renderDesk();renderAvatar();listo=true;root.classList.add('datos');construir(vista);
 const h=hashDe(location.hash),an=anclaDe(h),y=posVista[vista];
 /* tras el primer fotograma, con las secciones ya medidas: la sección pedida o el punto donde se dejó la vista */
 if(an||y)requestAnimationFrame(()=>requestAnimationFrame(()=>{const t=an&&document.getElementById(an);if(t){asegurar(an);t.scrollIntoView({block:'start',behavior:'instant'})}else scrollTo({top:y,behavior:'instant'})}));
 await pausa();diferir();if(h.startsWith('ficha-')||ROOMS[h])route()}).catch(err=>{sinDatos=true;root.classList.add('datos');$('#bayL').innerHTML=`<p style="color:#f1e7d3;padding:24px">No se pudo cargar el catálogo (${esc(err.message)}). Abre la página desde un servidor local.</p>`});

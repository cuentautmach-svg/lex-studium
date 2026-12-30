/* Lex Studium · fichas: el modelo de datos del catálogo (materias, organismos, tratados), las portadas tipográficas y el
   contenido documental de cada ficha (registro, ficha técnica, cita). Módulo puro: no toca el DOM al importarse ni al
   llamarse, así la biblioteca (js/biblioteca.js) y el generador de páginas por norma (scripts/paginas-normas.mjs) producen
   exactamente el mismo contenido con el mismo código. */
import {esc} from './util.js';
/* ---------- materias: cloth colour, cover art, call-number code ---------- */
export const AREA={
 'Constitucional':{c:'#5E1F25',art:'estado',code:'CON'},
 'Civil':{c:'#24453A',art:'red',code:'CIV'},
 'Penal':{c:'#23201D',art:'umbral',code:'PEN'},
 'Procesal':{c:'#1E2A45',art:'escala',code:'PRO'},
 'Judicial':{c:'#3B4855',art:'escala',code:'JUD'},
 'Niñez':{c:'#2F5560',art:'cometa',code:'NIÑ'},
 'Laboral':{c:'#7A4B2A',art:'obra',code:'LAB'},
 'Administrativo':{c:'#6E2A33',art:'columnas',code:'ADM'},
 'Público':{c:'#2B4466',art:'columnas',code:'PÚB'},
 'Contratación':{c:'#B39C76',art:'columnas',code:'CTR'},
 'Financiero':{c:'#1F3D31',art:'barras',code:'FIN'},
 'Tributario':{c:'#4A5233',art:'barras',code:'TRI'},
 'Mercantil':{c:'#A67C4E',art:'puerto',code:'MER'},
 'Ambiental':{c:'#3E5A3A',art:'paisaje',code:'AMB'},
 'Tecnología':{c:'#3A3936',art:'circuito',code:'TEC'},
 'Electoral':{c:'#4A1A22',art:'urna',code:'ELE'},
 'Educación':{c:'#2E3A5C',art:'abierto',code:'EDU'},
 'Consumidor':{c:'#8C6A2E',art:'mercado',code:'CNS'},
 'Derechos':{c:'#7B2E3A',art:'personas',code:'DER'},
 'General':{c:'#55524C',art:'archivo',code:'GEN'},
 'Internacional':{c:'#1F3350',art:'globo',code:'INT'}};
export const ORGC={ONU:'#2B4A6E',OEA:'#5E2430',OIT:'#6E4126',CAN:'#22463A',HCCH:'#2A3048'};
/* versión clara de cada tela de organismo: para la Sala internacional nocturna y el globo */
export const ORGL={ONU:'#9dbde6',OEA:'#e19aa4',OIT:'#e0a77c',CAN:'#8fcba9',HCCH:'#bfc3e6'};

/* treaties: proposed additions, Ecuador's status still to be verified with each depositary */
export const TRE=[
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
export const TST={cadh:'Convención Americana',belem:'Belém do Pará',pidcp:'Civiles y Políticos',pidesc:'Económicos, Sociales y Culturales',cdn:'Derechos del Niño',cedaw:'Discriminación contra la mujer',cvdt:'Derecho de los Tratados',c169:'Pueblos indígenas y tribales',c87:'Libertad sindical',cartagena:'Acuerdo de Cartagena',apost:'Convenio de la Apostilla',sustr:'Sustracción de menores'};
export const ORGN={ONU:'Naciones Unidas',OEA:'Organización de los Estados Americanos',OIT:'Organización Internacional del Trabajo',CAN:'Comunidad Andina',HCCH:'Conferencia de La Haya de Derecho Internacional Privado'};
export const DEP={ONU:'Secretario General de las Naciones Unidas',OEA:'Secretaría General de la OEA',OIT:'Director General de la OIT',HCCH:'Ministerio de Asuntos Exteriores de los Países Bajos'};
export const SRC={ONU:['Colección de Tratados de las Naciones Unidas','https://treaties.un.org'],OEA:['Tratados multilaterales de la OEA','https://www.oas.org/es/sla/ddi/tratados_multilaterales_interamericanos.asp'],OIT:['NORMLEX (OIT)','https://normlex.ilo.org'],HCCH:['Tablas de estado de la HCCH','https://www.hcch.net'],CAN:['Comunidad Andina','https://www.comunidadandina.org']};

/* Constitution timeline: reference data, flagged until checked against the Registro Oficial */
export const CRE=[
 {k:'ap',l:'Aprobación',d:'2008-07-24',t:'Asamblea Constituyente, Montecristi',s:'ref'},
 {k:'rf',l:'Referéndum aprobatorio',d:'2008-09-28',t:'El texto se aprueba en las urnas',s:'ref'},
 {k:'pu',l:'Publicación',d:'2008-10-20',t:'Registro Oficial N.º 449',s:'ref'},
 {k:'vi',l:'Entrada en vigor',d:'2008-10-20',t:'Desde su publicación en el Registro Oficial',s:'ref'},
 {k:'re',l:'Enmiendas de la Asamblea Nacional',d:'2015-12-21',t:'Registro Oficial, Suplemento N.º 653',s:'ref'},
 {k:'re',l:'Referéndum y consulta popular',d:'2018-02-04',t:'Enmiendas aprobadas en las urnas; su publicación está pendiente de verificación',s:'pend'},
 {k:'cc',l:'Control constitucional',d:'2018-08-01',t:'Sentencia N.º 018-18-SIN-CC: inconstitucionalidad por la forma de las enmiendas de 2015',s:'ref'}];
export const KC={ap:'var(--ink)',rf:'var(--rfc)',pu:'var(--acc)',vi:'var(--ok)',re:'var(--ref)',cc:'var(--cc)'};
/* ---------- cómo citar y reportar errores ---------- */
export const SITE='https://cuentautmach-svg.github.io/lex-studium/',REPO='cuentautmach-svg/lex-studium';
export const MESL=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
export const largo=dt=>`${dt.getDate()} de ${MESL[dt.getMonth()]} de ${dt.getFullYear()}`;
export const isoLargo=s=>{const [y,m,d]=s.split('-').map(Number);return largo(new Date(y,m-1,d))};
/* Cita de la norma: solo con datos que Lex Studium tiene; lo demás queda marcado para completar con la fuente oficial */
export function citaNorma(d){const sig=d.ab?` (${d.ab})`:'';
 if(d.org&&d.v&&d.v.consentimiento.fecha){const c=d.v.consentimiento;return{t:`${d.t}${sig}. Adoptado en ${d.pl} el ${isoLargo(d.ad)}. ${c.tipo.charAt(0).toUpperCase()+c.tipo.slice(1)} del Ecuador: ${isoLargo(c.fecha)}, según el depositario. [Publicación en el Registro Oficial: por completar].`,s:'ref',n:'La fecha de ratificación o adhesión está confirmada en el depositario; el lugar y la fecha de adopción son referencia por cotejar.'}}
 if(!d.org&&d.v&&d.v.publicacion&&d.v.publicacion.estado!=='pend'){const p=d.v.publicacion,u=d.v.ultima_reforma_conocida;
  return{t:`Ecuador. ${d.t}${sig}. ${roTxt(p.registro)}, ${isoLargo(p.fecha)}. ${u.estado==='ok'?`Última reforma: ${roTxt(u.registro)}, ${isoLargo(u.fecha)}.`:'[Última reforma: por completar con el Registro Oficial].'}`,s:p.estado,n:p.estado==='ok'?'Publicación confirmada en el sumario del Registro Oficial.':'Número y fecha del Registro Oficial: referencia por cotejar.'}}
 if(d.org)return{t:`${d.t}${sig}. Adoptado en ${d.pl} el ${isoLargo(d.ad)}. [Firma, ratificación o adhesión del Ecuador y su publicación: por completar con el depositario y el Registro Oficial].`,s:'ref',n:'Lugar y fecha de adopción: referencia por cotejar. La situación del Ecuador está pendiente de verificación.'};
 if(d.n===1)return{t:`Ecuador. ${d.t}. Registro Oficial n.º 449, 20 de octubre de 2008. [Última reforma: por completar con el Registro Oficial].`,s:'ref',n:'Número y fecha del Registro Oficial: referencia por cotejar. La última reforma está pendiente de verificación.'};
 return{t:`Ecuador. ${d.t}${sig}. Registro Oficial [tipo, número y fecha de publicación: por completar]. [Última reforma: por completar].`,s:'pend',n:'Lex Studium aún no ha verificado la publicación en el Registro Oficial de esta norma.'}}
export const citaLex=(d,url)=>`Lex Studium. (s. f.). ${d.t}: ficha documental. Recuperado el ${largo(new Date())}, de ${url||SITE+'#ficha-'+d.id}`;
export const reportUrl=d=>`https://github.com/${REPO}/issues/new?`+new URLSearchParams({template:'error-en-ficha.yml',title:`Error en ficha: ${d.ab||d.t}`,ficha:`${d.t} (${d.id}) · ${SITE}#ficha-${d.id}`});
export const MES=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
export const fmt=s=>{const [y,m,d]=s.split('-').map(Number);return `${d} ${MES[m-1]} ${y}`};
export const host=u=>{try{return new URL(u).hostname.replace(/^www\d?\./,'')}catch(e){return ''}};
/* ---------- colour + random helpers ---------- */
export const hash=s=>{let h=7;for(const ch of s)h=(h*31+ch.charCodeAt(0))%2147483647;return h||1};
export const rnd=seed=>{let s=seed;return()=>(s=s*16807%2147483647)/2147483647};
export const rgb=h=>{let x=h.slice(1);if(x.length===3)x=x.replace(/./g,c=>c+c);const n=parseInt(x,16);return[n>>16,n>>8&255,n&255]};
export const hex=a=>'#'+a.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
export const mix=(a,b,t)=>{const A=rgb(a),B=rgb(b);return hex(A.map((v,i)=>v+(B[i]-v)*t))};
export const lum=h=>{const [r,g,b]=rgb(h);return(r*299+g*587+b*114)/1000};
/* ---------- data model ---------- */
export let ALL=[],byId={};
export function build(cat,ver){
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
export const pal=d=>{const c0=d.org?ORGC[d.org]:AREA[d.area].c,c=d.ai?mix(c0,d.ai%2?'#000':'#fff',d.ai%2?.12:.07):c0,light=lum(c)>100,[r,g,b]=rgb(c),rojo=r>g*1.5&&r>b*1.3;
 /* piel clara (becerro, arena): título estampado en tinta; piel oscura: dorado. Tejuelo negro sobre piel roja y granate sobre el resto */
 return{c,dk:mix(c,'#000',.45),dk2:mix(c,'#000',.7),lt:mix(c,'#fff',.25),lt2:mix(c,'#fff',.5),fg:light?'#1b150d':'#f5eedd',gold:light?'#1b150d':'#e6c57a',foil:light?'#2a1d10':'#dcc07e',lab:rojo||light?'#1d1714':'#5a1a1f'}};
/* split a title into a small kicker and the main name, e.g. "Código del" / "Trabajo" */
export function split(d){if(d.org)return{k:d.ty,n:d.t};const m=d.t.match(/^(Constitución de la|Código Orgánico(?: de la| del| de)?|Código(?: de la| del| de)?|Ley Orgánica(?: de las| de la| del| de los| de| para)?|Ley(?: de)?)\s+(.*)$/);
 if(m&&m[2])return{k:m[1],n:m[2].charAt(0).toUpperCase()+m[2].slice(1)};return{k:d.ty,n:d.t.charAt(0).toUpperCase()+d.t.slice(1)}}
export const wrap=(s,max)=>{const out=[];let l='';for(const w of s.split(' ')){if((l+' '+w).trim().length>max&&l){out.push(l);l=w}else l=(l+' '+w).trim()}if(l)out.push(l);return out};
/* ---------- portadas: una colección tipográfica de Lex Studium ----------
   Tela del color de su materia con una trama tono sobre tono propia de la familia de materias, filete dorado, tejuelo con el
   título y la marca «Representación no oficial». Sin ilustraciones ni símbolos institucionales. */
export const TRAMA={estado:'rombos',escala:'lineas',columnas:'lineas',puerto:'ondas',paisaje:'ondas',umbral:'liso',obra:'puntos',red:'rombos',cometa:'puntos',barras:'lineas',circuito:'reticula',urna:'puntos',abierto:'reticula',mercado:'rombos',personas:'puntos',globo:'meridianos',archivo:'liso'};
export const DIB={
 rombos:t=>`<path d="M0 6 6 0 12 6 6 12Z" fill="none" stroke="${t}" stroke-width=".7"/>`,
 lineas:t=>`<path d="M3 0v12M9 0v12" stroke="${t}" stroke-width=".6"/>`,
 puntos:t=>`<circle cx="3" cy="3" r=".9" fill="${t}"/><circle cx="9" cy="9" r=".9" fill="${t}"/>`,
 reticula:t=>`<path d="M0 .5h12M.5 0v12" stroke="${t}" stroke-width=".6"/>`,
 ondas:t=>`<path d="M0 6q3-3.5 6 0t6 0" fill="none" stroke="${t}" stroke-width=".7"/>`,
 meridianos:t=>`<path d="M6 0q-4 6 0 12M0 6h12" fill="none" stroke="${t}" stroke-width=".6"/>`};
export let uid=0;
export function coverSVG(d){
 const p=pal(d),id=uid++,sp=split(d),tr=TRAMA[d.org?'globo':AREA[d.area].art]||'liso',light=p.foil!=='#dcc07e',oro='#e3c682',tinta=p.foil;
 const nm=sp.n,len=nm.length,fs=len<=10?24:len<=16?21:len<=26?18:len<=40?15.5:13.5,lines=wrap(nm,Math.floor(128/(fs*.52))).slice(0,5);
 const kick=d.org?d.ty:sp.k,lh=fs*1.12,alto=26+lines.length*lh+(d.ab?18:0),y0=Math.round(150-alto/2);
 const trama=DIB[tr]?`<pattern id="t${id}" width="12" height="12" patternUnits="userSpaceOnUse">${DIB[tr](light?'rgba(40,25,10,.16)':'rgba(255,240,210,.07)')}</pattern>`:'';
 const cod=d.n?`${AREA[d.area].code} ${String(d.n).padStart(2,'0')}`:esc(d.org||'');
 return `<svg viewBox="0 0 200 300" role="img" aria-label="Portada de Lex Studium, representación no oficial: ${esc(d.t)}"><defs>${trama}</defs>`
  +`<rect width="200" height="300" fill="${p.c}"/>${trama?`<rect width="200" height="300" fill="url(#t${id})"/>`:''}`
  +`<rect x="11" y="11" width="178" height="278" fill="none" stroke="${tinta}" stroke-width=".9" opacity=".75"/><rect x="15" y="15" width="170" height="270" fill="none" stroke="${tinta}" stroke-width=".4" opacity=".6"/>`
  +`<text x="100" y="42" fill="${tinta}" font-family="Archivo,sans-serif" font-weight="600" font-size="7.5" letter-spacing="2.2" text-anchor="middle">LEX STUDIUM</text>`
  +`<rect x="26" y="${y0}" width="148" height="${Math.round(alto)}" fill="${p.lab}"/><rect x="29.5" y="${y0+3.5}" width="141" height="${Math.round(alto)-7}" fill="none" stroke="${oro}" stroke-width=".7"/>`
  +`<text x="100" y="${y0+19}" fill="${oro}" font-family="Archivo,sans-serif" font-weight="600" font-size="6.6" letter-spacing="1.6" text-anchor="middle">${esc(kick.toUpperCase())}</text>`
  +lines.map((l,i)=>`<text x="100" y="${(y0+24+fs*.92+i*lh).toFixed(1)}" fill="${oro}" font-family="Newsreader,Georgia,serif" font-weight="500" font-size="${fs}" text-anchor="middle">${esc(l)}</text>`).join('')
  +(d.ab?`<text x="100" y="${(y0+alto-10).toFixed(1)}" fill="${oro}" font-family="Archivo,sans-serif" font-weight="700" font-size="8" letter-spacing="2" text-anchor="middle" opacity=".9">${esc(d.ab)}</text>`:'')
  +`<g fill="${tinta}" font-family="Archivo,sans-serif" text-anchor="middle"><text x="100" y="262" font-size="7" letter-spacing="1.6" font-weight="600">${cod}</text><text x="100" y="276" font-size="5.6" letter-spacing=".6" opacity=".85">Representación no oficial</text></g></svg>`}
export const cvr=d=>`<div class="cvr" style="--k:${pal(d).c}">${coverSVG(d)}</div>`;
/* ---------- verificación ---------- */
export const EST={ok:'Verificada',act:'Necesita actualización',pend:'Información pendiente'};
export const ORD={2:'Segundo',3:'Tercer',4:'Cuarto',5:'Quinto',6:'Sexto',7:'Séptimo',8:'Octavo',9:'Noveno'};
/* «S 180» → «Suplemento del Registro Oficial n.º 180»; «2S 52» → «Segundo Suplemento del Registro Oficial n.º 52» */
export const roTxt=r=>{const m=/^(RO|EC|EE|(\d)?S)\s+(\d+)(.*)$/.exec(r||'');if(!m)return r||'';const [,k,o,n,x]=m;
 return (k==='RO'?'Registro Oficial':k==='EC'?'Edición Constitucional del Registro Oficial':k==='EE'?'Edición Especial del Registro Oficial':(o?ORD[o]+' Suplemento':'Suplemento')+' del Registro Oficial')+' n.º '+n+x};
export const fmtc=s=>s&&s.length===10?fmt(s):(s||'');
export const estTag=d=>d.est?`<span class="tag est e-${d.est}"><i></i>${EST[d.est]}</span>`:'';
export const detV=d=>d.v&&d.v.reformas_posteriores_detectadas?d.v.reformas_posteriores_detectadas.filter(x=>x.tipo!=='fe de erratas'):[];
export const bd=(s,txt)=>`<span class="bd ${s}">${txt||(s==='ref'?'Referencia, por cotejar':s==='ok'?'Revisado':'Pendiente de verificación')}</span>`;
export const PV='Pendiente de verificación';
export function rows(d){if(d.org&&d.v){const v=d.v,c=v.consentimiento,e=v.entrada_en_vigor_ecuador,r=v.registro_oficial;
  return[['Nombre',d.t,'ref'],['Organismo',ORGN[d.org],'ref'],['Materia',d.sub,''],['Tipo',d.ty,''],['Adopción',`${fmt(d.ad)}, ${d.pl}`,'ref'],['Depositario',DEP[d.org]||PV,DEP[d.org]?'ref':'pend'],
   ['Firma de Ecuador',v.firma&&v.firma.fecha?fmt(v.firma.fecha):PV,v.firma&&v.firma.fecha?v.firma.estado:'pend'],
   ['Ratificación o adhesión',c.fecha?`${c.tipo.charAt(0).toUpperCase()+c.tipo.slice(1)}: ${fmt(c.fecha)}`:PV,c.fecha?c.estado:'pend'],
   ...(c.nota?[['Nota de verificación',c.nota,'']]:[]),
   ['Entrada en vigor general',v.entrada_en_vigor_general?fmt(v.entrada_en_vigor_general):PV,v.entrada_en_vigor_general?'ok':'pend'],
   ['Entrada en vigor para Ecuador',e.fecha?fmt(e.fecha):PV+(e.nota?'. '+e.nota:''),e.fecha?e.estado:'pend'],
   ['Reservas y declaraciones',PV,'pend'],
   ['Publicación en el Registro Oficial',r&&r.registro?`${roTxt(r.registro)}, ${fmt(r.fecha)}. ${r.nota||''}`:PV,r&&r.registro?r.estado:'pend']]}
 if(d.org)return[['Nombre',d.t,'ref'],['Organismo',ORGN[d.org],'ref'],['Materia',d.sub,''],['Tipo',d.ty,''],['Adopción',`${fmt(d.ad)}, ${d.pl}`,'ref'],['Depositario',DEP[d.org]||PV,DEP[d.org]?'ref':'pend'],['Firma de Ecuador',PV,'pend'],['Ratificación o adhesión',PV,'pend'],['Depósito del instrumento',PV,'pend'],['Entrada en vigor para Ecuador',PV,'pend'],['Reservas y declaraciones',PV,'pend'],['Publicación en el Registro Oficial',PV,'pend']];
 const base=[['Nombre registrado',d.t,''],['Nombre abreviado',d.ab||'Sin sigla registrada',''],['Materia',d.area,''],['Tipo',d.ty,''],['Número en el catálogo',`${AREA[d.area].code} ${String(d.n).padStart(2,'0')}`,'']];
 if(d.v&&d.v.publicacion){const v=d.v,p=v.publicacion,u=v.ultima_reforma_conocida,t=v.texto_disponible||{},det=detV(d).filter(x=>!(u.incorporada&&t.corte)||x.fecha>t.corte);
  return[...base,...(d.n===1?[['Aprobación','24 jul 2008, Asamblea Constituyente','ref']]:[]),
   ['Publicación original',`${roTxt(p.registro)}, ${fmt(p.fecha)}`,p.estado],
   [u.incorporada?'Última reforma incorporada':'Última reforma conocida',u.registro?`${roTxt(u.registro)}, ${fmt(u.fecha)}${u.segun?' ('+(u.incorporada?'en la ':'según ')+u.segun+')':''}`:PV,u.estado],
   ...(v.ultima_busqueda_documental?[['Última búsqueda documental',fmt(v.ultima_busqueda_documental),'ok']]:[]),
   ['Reformas posteriores al texto enlazado',det.length?det.map(x=>`${x.tipo.charAt(0).toUpperCase()+x.tipo.slice(1)}: ${x.edicion}, ${fmt(x.fecha)}`).join(' · '):'Ninguna detectada en los sumarios de 2021 a 2026',det.length?'ok':'ref'],
   ['Vigencia',v.vigencia.ficha||(v.vigencia.estado==='pend'?v.vigencia.texto:'Sin derogación expresa detectada en los sumarios de 2021 a 2026'),v.vigencia.estado],
   ['Texto enlazado',`${t.tipo||''}${t.corte?', corte '+fmtc(t.corte):''}`,t.tipo?'ref':'pend'],
   ...(v.discrepancias&&v.discrepancias.length?[['Discrepancias entre fuentes',v.discrepancias.join(' '),'pend']]:[]),
   ['Edición o reforma indicada por la fuente',d.edition||'La fuente no la indica',d.edition?'ref':'pend'],['Entrada en vigor',PV,'pend'],
   ['Enlace a la fuente',host(d.url)||PV,d.url?'ok':'pend'],['Revisión del enlace',d.review||PV,d.review?'ok':'pend']]}
 if(d.n===1)return[...base,['Aprobación','24 jul 2008, Asamblea Constituyente','ref'],['Publicación','20 oct 2008, Registro Oficial N.º 449','ref'],['Entrada en vigor','20 oct 2008','ref'],['Última reforma verificada',PV,'pend'],['Estado','Vigente','ref'],['Enlace a la fuente',host(d.url),'ok'],['Revisión del enlace',d.review||PV,d.review?'ok':'pend']];
 return[...base,['Edición o reforma indicada por la fuente',d.edition||'La fuente no la indica',d.edition?'ref':'pend'],['Aprobación y publicación',PV,'pend'],['Entrada en vigor',PV,'pend'],['Registro Oficial',PV,'pend'],['Estado',PV,'pend'],['Enlace a la fuente',host(d.url)||PV,d.url?'ok':'pend'],['Revisión del enlace',d.review||PV,d.review?'ok':'pend']]}
export function timeline(){const V1=byId.n1.v||{},U1=V1.ultima_reforma_conocida||{},C1=U1.incorporada&&V1.texto_disponible?V1.texto_disponible.corte:null;
 const EV=[...CRE,...detV(byId.n1).map(x=>({k:'re',l:x.tipo==='enmienda'?'Enmienda publicada':'Reforma publicada',d:x.fecha,t:C1&&x.fecha<=C1?`${x.edicion}: incorporada en la compilación propia no oficial de Lex Studium`:`${x.edicion}: el sumario la nombra; su contenido está por documentar`,s:'ok'}))],y0=2008,y1=2027,pos=s=>{const[y,m,dd]=s.split('-').map(Number);return((y+(m-1)/12+dd/365-y0)/(y1-y0)*100).toFixed(2)};
 return `<section id="s-crono" aria-labelledby="h-crono"><h2 id="h-crono">Cronología</h2><p class="lead">Aprobación, publicación, vigencia y reforma son fechas distintas: cada una tiene su color.</p><div class="scale" aria-hidden="true">${[2008,2012,2016,2020,2024].map(y=>`<span class="y" style="left:${pos(y+'-01-01')}%">${y}</span>`).join('')}${EV.map(e=>`<span class="dt" style="left:${pos(e.d)}%;--k:${KC[e.k]}"></span>`).join('')}</div><div class="ladder">${EV.map(e=>`<div class="ev" style="--k:${KC[e.k]}"><time datetime="${e.d}">${fmt(e.d).replace(/ /g,'\u00a0')}</time><span class="k"></span><div><em>${esc(e.l)}</em><b>${esc(e.t)}</b>${bd(e.s)}</div></div>`).join('')}${C1?`<div class="ev" style="--k:var(--ref)"><time>después del ${fmt(C1).replace(/ /g,'\u00a0')}</time><span class="k"></span><div><em>Reformas posteriores</em><b>Ninguna detectada en los sumarios del Registro Oficial${V1.ultima_busqueda_documental?' hasta el '+fmt(V1.ultima_busqueda_documental):''}; la vigencia no está certificada integralmente</b>${bd('ref')}</div></div>`:`<div class="ev" style="--k:var(--pend)"><time>después de\u00a02018</time><span class="k"></span><div><em>Otras reformas posteriores</em><b>Por documentar con el Registro Oficial</b>${bd('pend')}</div></div>`}</div></section>`}
export function facts(d){if(d.org)return[['Organismo',d.org,ORGN[d.org]],['Adopción',fmt(d.ad),d.pl],d.v&&d.v.consentimiento.fecha?[d.v.consentimiento.tipo==='adhesión'?'Adhesión de Ecuador':'Ratificación de Ecuador',fmt(d.v.consentimiento.fecha),'Según el depositario']:['Situación para Ecuador','Por verificar','Ante el depositario'],['Depositario',d.org==='CAN'?'Por verificar':d.org,DEP[d.org]?'Ver ficha técnica':'']];
 if(d.n===1)return[['Estado','Vigente','Referencia por cotejar'],['Publicación','20 oct 2008','Registro Oficial N.º 449'],d.est?['Verificación',EST[d.est],'Ver ficha técnica']:['Última reforma','Por verificar','Ver cronología'],['Enlace revisado',d.review,host(d.url)]];
 if(d.est)return[['Verificación',EST[d.est],'Ver ficha técnica'],['Edición indicada',d.edition||'No indicada','Según la fuente'],['Texto completo',d.pdf?'PDF disponible':'En la fuente',host(d.pdf||d.url)],['Enlace revisado',d.review||'—','Catálogo Lex Studium']];
 return[['Edición indicada',d.edition||'No indicada','Según la fuente'],['Tipo',d.ty,d.area],['Texto completo',d.pdf?'PDF disponible':'En la fuente',host(d.pdf||d.url)],['Enlace revisado',d.review||'—','Catálogo Lex Studium']]}

/* ---------- ficha: piezas comunes a la biblioteca y a las páginas por norma ----------
   Mismo contenido que la ficha técnica de siempre, ordenado para leerlo de un vistazo: qué es la norma (cabecera), cuatro datos
   clave con su marca (registro), su estado de verificación y la ficha técnica agrupada. Ningún dato nuevo: solo se reordena. */
export const cap=s=>s?s.charAt(0).toUpperCase()+s.slice(1):'';
export const signatura=d=>d.n?`${AREA[d.area].code} ${String(d.n).padStart(2,'0')}`:'';
const MARCA={ok:'Revisado',ref:'Referencia, por cotejar',pend:PV};
/* punto de color de la marca, con su nombre para lectores de pantalla */
export const marca=s=>MARCA[s]?`<i class="m ${s}" title="${MARCA[s]}"></i><span class="vh">${MARCA[s]}: </span>`:'';
/* enlace propio de cada norma (páginas generadas en normas/<nombre>/ por scripts/paginas-normas.mjs) */
export const urlNorma=(d,mapa)=>mapa&&mapa[d.id]?`${SITE}normas/${mapa[d.id]}/`:`${SITE}#ficha-${d.id}`;
/* cuatro datos clave: los mismos de la ficha técnica, con la misma marca */
export function registro(d){const v=d.v;
 if(!d.org&&v&&v.publicacion){const p=v.publicacion,u=v.ultima_reforma_conocida||{},t=v.texto_disponible||{};
  return[['Publicación',p.fecha?fmt(p.fecha):'Por verificar',roTxt(p.registro),p.estado],
   [u.incorporada?'Última reforma incorporada':'Última reforma conocida',u.fecha?fmt(u.fecha):'Por verificar',u.registro?roTxt(u.registro):'Ver la ficha técnica',u.estado||'pend'],
   ['Texto enlazado',t.corte?'Corte '+fmtc(t.corte):'Por verificar',t.tipo?cap(t.tipo.replace(/\s*\(.*$/,'')):'',t.tipo?'ref':'pend'],
   ['Verificación',EST[d.est]||PV,'Ver la ficha técnica','']]}
 if(d.org&&v&&v.consentimiento){const c=v.consentimiento;
  return[['Adopción',fmt(d.ad),d.pl,'ref'],
   [c.fecha?cap(c.tipo)+' del Ecuador':'Situación para Ecuador',c.fecha?fmt(c.fecha):'Por verificar',c.fecha?'Según el depositario':'Ante el depositario',c.fecha?c.estado:'pend'],
   ['Entrada en vigor general',v.entrada_en_vigor_general?fmt(v.entrada_en_vigor_general):'Por verificar','Fecha general del tratado',v.entrada_en_vigor_general?'ok':'pend'],
   ['Verificación',EST[d.est]||PV,'Ver la ficha técnica','']]}
 return facts(d).map(([a,b,c])=>[a,b,c,''])}
/* la ficha técnica, por grupos (las mismas filas de rows(), en el mismo orden dentro de cada grupo) */
const GRUPO={'Nombre':'id','Nombre registrado':'id','Nombre abreviado':'id','Organismo':'id','Materia':'id','Tipo':'id','Número en el catálogo':'id','Adopción':'id','Depositario':'id',
 'Aprobación':'pub','Publicación original':'pub','Publicación':'pub','Aprobación y publicación':'pub','Registro Oficial':'pub','Última reforma incorporada':'pub','Última reforma conocida':'pub','Última reforma verificada':'pub','Última búsqueda documental':'pub','Reformas posteriores al texto enlazado':'pub',
 'Vigencia':'vig','Entrada en vigor':'vig','Estado':'vig',
 'Texto enlazado':'txt','Discrepancias entre fuentes':'txt','Edición o reforma indicada por la fuente':'txt','Enlace a la fuente':'txt','Revisión del enlace':'txt'};
const GN={id:'Identificación',pub:'Publicación y reformas',vig:'Vigencia',txt:'Texto y fuente',ec:'Firma, ratificación y vigencia'};
export function grupos(d){const orden=d.org?['id','ec']:['id','pub','vig','txt'],g=Object.fromEntries(orden.map(k=>[k,[]]));
 rows(d).forEach(r=>{const k=g[GRUPO[r[0]]]?GRUPO[r[0]]:orden[orden.length-1];g[k].push(r)});
 return orden.filter(k=>g[k].length).map(k=>[GN[k],g[k]])}
export function fuentes(d){return d.org?[[SRC[d.org][0],SRC[d.org][1],'Fuente del depositario. El estado de Ecuador debe consultarse ahí.'],['Cancillería del Ecuador','https://www.cancilleria.gob.ec','Política exterior y tratados suscritos por Ecuador.']]
 :[[[39,40,41].includes(d.n)?'Portal oficial':'Ficha de la fuente',d.url,d.note]]}
export function relacionados(d){if(d.n===1)return['n16','n17','t-cadh','t-pidcp','n4'];
 const r=ALL.filter(x=>x.id!==d.id&&(x.area===d.area||(d.org&&x.org===d.org))).slice(0,6);
 if(r.length<3)r.push(...ALL.filter(x=>x.id!==d.id&&!r.includes(x)&&x.ty===d.ty).slice(0,6-r.length));
 return r.map(x=>x.id)}
/* iconos de la ficha (trazo fino, color del texto) */
export const IC=(d,w=2)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const I_ATRAS=IC('<path d="M19 12H5M11 6l-6 6 6 6"/>',2.2),I_MARCA=IC('<path d="M6 3h12v18l-6-4-6 4z"/>'),I_LEER=IC('<path d="M3 5.5C5.5 4 8.5 4 12 6c3.5-2 6.5-2 9-.5V19c-2.5-1.5-5.5-1.5-9 .5-3.5-2-6.5-2-9-.5z"/><path d="M12 6v13.5"/>',1.8),
 I_MAS=IC('<path d="M12 5v14M5 12h14"/>'),I_COMP=IC('<path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',1.9);
/* --- marcado (raiz: prefijo de las rutas del sitio; '' en la biblioteca, '../../' en normas/<nombre>/) --- */
export const estadoHTML=(d,raiz='')=>d.est&&d.v&&d.v.estado_ficha?`<div class="fest e-${d.est}"><b>${EST[d.est]}</b><p>${esc(d.v.estado_ficha.motivo)}</p><p class="fl"><a href="#s-datos">Ficha técnica</a><a href="${raiz}metodologia.html#verificacion">Cómo verificamos</a></p></div>`:'';
export function cabeceraHTML(d,acciones,raiz=''){const ey=[signatura(d),d.org||d.area,d.org?d.sub:d.ty].filter(Boolean);
 return `<header class="fhead" style="--k:${pal(d).c}"><div class="fh"><div class="cov3" id="fcover">${cvr(d)}</div>`
  +`<div class="hd"><p class="ey">${ey.map(x=>`<span>${esc(x)}</span>`).join('')}</p><h1>${esc(d.t)}</h1>`
  +(d.ab||d.desc?`<p class="sub">${d.ab?`<abbr>${esc(d.ab)}</abbr>`:''}${esc(d.desc||(d.org?ORGN[d.org]:''))}</p>`:'')
  +(d.n===1?`<p class="vig">${marca('ref')}Vigente · referencia por cotejar</p>`:'')+`</div>`
  +`${estadoHTML(d,raiz)}<div class="fa">${acciones}</div></div></header>`}
export const registroHTML=d=>`<div class="reg"><div class="facts">${registro(d).map(([a,b,c,s])=>`<div class="fact"><small>${esc(a)}</small><b>${esc(b)}</b>${c?`<span class="sb">${MARCA[s]?`<i class="m ${s}" title="${MARCA[s]}" aria-hidden="true"></i>`:''}<span>${MARCA[s]?`<span class="vh">${MARCA[s]}: </span>`:''}${esc(c)}</span></span>`:''}</div>`).join('')}</div></div>`;
export const tecnicaHTML=d=>`<section id="s-datos" aria-labelledby="h-datos"><h2 id="h-datos">Ficha técnica</h2>`
 +`<p class="legend"><span>Cada dato lleva su marca:</span>${bd('ok','Revisado: comprobado en la fuente oficial')}${bd('ref')}${bd('pend')}</p>`
 +grupos(d).map(([t,rs])=>`<div class="grp"><h3>${esc(t)}</h3><dl class="dl">${rs.map(([k,v,s])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd><dd class="mk">${s?bd(s):''}</dd>`).join('')}</dl></div>`).join('')+`</section>`;
export const fuentesHTML=(d,{visor=false}={})=>`<section id="s-fuentes" aria-labelledby="h-fuentes"><h2 id="h-fuentes">Fuente y texto completo</h2><div class="srcs">`
 +fuentes(d).filter(f=>f[1]).map(([n,u,t])=>`<div class="src"><span class="host">${esc(host(u))}</span><h3>${esc(n)}</h3>${t?`<p>${esc(t)}</p>`:''}<div class="acc"><a class="btn ghost" href="${esc(u)}" target="_blank" rel="noopener">Abrir la fuente ↗</a></div></div>`).join('')
 +(d.pdf?`<div class="src"><span class="host">${esc(host(d.pdf))}</span><h3>Documento PDF</h3><p>Archivo enlazado por el catálogo. Algunos portales no permiten mostrarlo dentro de otra página.</p><div class="acc"><a class="btn ghost" href="${esc(d.pdf)}" target="_blank" rel="noopener">Abrir el PDF ↗</a>${visor?'<button class="btn ghost" id="viewpdf" type="button">Mostrar aquí</button>':''}</div></div>`:'')
 +`</div>${visor?'<div id="viewer"></div>':''}</section>`;
export function citasHTML(d,url,{lex=true}={}){const c=citaNorma(d);
 return `<section id="s-cita" aria-labelledby="h-cita"><h2 id="h-cita">Cómo citar</h2><p class="lead">Cita la norma por su publicación oficial. Cita Lex Studium solo si usas algo propio de esta ficha, como su resumen o su cronología.</p><div class="citas">`
  +`<div class="cita"><h3>La norma · fuente oficial</h3><p class="ctx" id="cnorma">${esc(c.t)}</p><p class="cnote">${bd(c.s)} ${esc(c.n)} Completa lo que está entre corchetes y adapta el orden al estilo que pida tu facultad.</p>${lex?'<button class="btn ghost" type="button" data-copy="cnorma" data-ok="Cita de la norma copiada">Copiar la cita</button>':''}</div>`
  +(lex?`<div class="cita"><h3>Lex Studium · esta ficha</h3><p class="ctx" id="clex">${esc(citaLex(d,url))}</p><p class="cnote">Formato APA 7.ª edición para páginas web, con la fecha de hoy como fecha de consulta.</p><button class="btn ghost" type="button" data-copy="clex" data-ok="Cita de la ficha copiada">Copiar la cita</button></div>`:'')
  +`</div></section>`}

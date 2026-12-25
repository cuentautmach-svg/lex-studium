/* Paso 5 · PDF propio de una compilación de Lex Studium (identidad visual de la biblioteca).

   Uso:  node scripts/compilacion/pdf.mjs <norma> [--version N] [--publico]
   Por defecto genera el PDF del BORRADOR, en el repositorio privado:
     lee     lex-studium-interno/borradores/<norma>/texto.json (o v/<N>.json), fuentes.json, informe.json, historial.json
     escribe lex-studium-interno/borradores/<norma>/<norma>-lex-v<N>.pdf (y borra los PDF de versiones anteriores, que se
             regeneran con --version N en lex-studium-interno/trabajo/pdf)
     Cada página lleva «BORRADOR DE COMPILACIÓN · VIGENCIA NO VERIFICADA · NO DIFUNDIR» (cabecera y marca de agua).
   Con --publico genera el PDF de una versión APROBADA ya copiada por publicar.py a biblioteca/compilaciones/<norma>/;
     se niega si la versión no consta como aprobada (revisor y fecha).
   Cada artículo muestra por separado: autenticidad del texto, reformas, vigencia, derogación y jurisprudencia.
   Tipografías: Newsreader y Archivo (licencia OFL, scripts/compilacion/fuentes). Requiere Playwright (Chromium)
   accesible por NODE_PATH o node_modules; no instala nada. */
import { readFile, readdir, unlink, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { corto, cuerpo } from '../../js/nucleo/etiquetas.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../..');
const args = process.argv.slice(2);
const norma = args[0];
const PUBLICO = args.includes('--publico');
if (!norma || !/^(n\d{1,3}|t-[a-z0-9]{2,12})$/.test(norma)) { console.error('Uso: node scripts/compilacion/pdf.mjs <norma> [--version N] [--publico]'); process.exit(2); }
const dentro = (p, base) => !path.relative(base, p).startsWith('..') && !path.isAbsolute(path.relative(base, p));
const INTERNO = path.resolve(process.env.LEX_INTERNO || path.join(RAIZ, '..', 'lex-studium-interno'));
if (dentro(INTERNO, RAIZ)) { console.error('LEX_INTERNO no puede estar dentro del repositorio público'); process.exit(1); }
const DIR = PUBLICO ? path.join(RAIZ, 'biblioteca/compilaciones', norma) : path.join(INTERNO, 'borradores', norma);
const leer = async f => JSON.parse(await readFile(path.join(DIR, f), 'utf8'));
const hist = await leer('historial.json');
const ultima = hist.vigente ?? hist.versiones.at(-1).version;   /* «vigente»: la versión publicada en uso (publicar.py --restaurar) */
const vi = args.indexOf('--version');
const version = vi > -1 ? Number(args[vi + 1]) : ultima;
const T = await leer(version === ultima ? 'texto.json' : `v/${version}.json`);
const F = await leer('fuentes.json');
const I = await leer('informe.json');
const C = T.compilacion;
const APROBADA = C.estado_revision === 'aprobada' && C.revisado_por && C.aprobado_el;
if (PUBLICO && !APROBADA) { console.error(`${norma} v${version}: no consta como aprobada (revisado_por y aprobado_el); no se genera PDF público.`); process.exit(1); }
const BORRADOR = !APROBADA;
const AVISO = C.borrador || 'BORRADOR DE COMPILACIÓN · VIGENCIA NO VERIFICADA · NO DIFUNDIR';
if (!C.dimensiones) { console.error(`${norma} v${version}: formato anterior al modelo por dimensiones; vuelve a compilar.`); process.exit(1); }

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fecha = f => { const [a, m, d] = f.split('-').map(Number); return `${d} de ${MES[m - 1]} de ${a}`; };

/* ---------- tipografías (OFL, en el repositorio) ---------- */
const dirF = path.join(AQUI, 'fuentes');
let css_fuentes = '', con_fuentes = true;
for (const [fam, peso, estilo] of [['newsreader', 400, 'normal'], ['newsreader', 400, 'italic'], ['newsreader', 600, 'normal'], ['newsreader', 700, 'normal'],
  ['archivo', 400, 'normal'], ['archivo', 600, 'normal'], ['archivo', 700, 'normal']]) {
  const r = path.join(dirF, `${fam}-latin-${peso}-${estilo}.woff2`);
  if (!existsSync(r)) { con_fuentes = false; continue; }
  css_fuentes += `@font-face{font-family:'${fam === 'newsreader' ? 'Newsreader' : 'Archivo'}';font-style:${estilo};font-weight:${peso};src:url(data:font/woff2;base64,${(await readFile(r)).toString('base64')}) format('woff2')}`;
}
if (!con_fuentes) console.warn(`Aviso: faltan tipografías en ${dirF}; se usa una serif del sistema.`);

/* ---------- estado de cada parte: cinco dimensiones, nunca mezcladas ---------- */
const TX = { original_comprobado: ['ok', 'Texto original comprobado'], reformado_comprobado: ['ok', 'Reforma comprobada'],
  reformado_coincide: ['ref', 'Coincide con la reforma oficial · por confirmar'], pendiente: ['pend', 'Texto por verificar'],
  en_conflicto: ['alerta', 'Texto en conflicto · sin elegir'] };
const VIG = { no_comprobada: 'Vigencia no comprobada', comprobada: 'Vigencia comprobada' };
const EV = C.evidencia || {};
const esLi = t => /^(\d{1,3}\.|[a-zñ]\)|[a-z]\.)\s/.test(t);
const dimTxt = (k, v) => (C.dimensiones[k] || {})[v] || v;

function insignias(d) {
  const [k, t] = TX[d.texto] || TX.pendiente;
  let h = ` <span class="ce ${k}">${t}</span> <span class="ce ${d.vigencia === 'comprobada' ? 'ok' : 'pend'}">${VIG[d.vigencia] || VIG.no_comprobada}</span>`;
  if (d.derogacion === 'posible' || d.derogacion === 'comprobada') h += ` <span class="ce alerta">${d.derogacion === 'comprobada' ? 'Derogado' : 'Posible derogación'}</span>`;
  if (d.jurisprudencia === 'posible_afectacion' || d.jurisprudencia === 'afectacion_comprobada')
    h += ` <span class="ce alerta">${d.jurisprudencia === 'afectacion_comprobada' ? 'Afectado por jurisprudencia' : 'Posible afectación jurisprudencial'}</span>`;
  return h;
}

function parte(p) {
  if (p.tipo === 'h') {
    const n = Math.min(p.nivel + 1, 5);
    return `<h${n} class="h h${p.nivel}">${p.nombre ? `<small>${esc(p.rotulo)}</small>${esc(p.nombre)}` : esc(p.rotulo)}</h${n}>`;
  }
  const d = p.d || {};
  let h = `<section class="art"><p class="an"><b>${esc(corto(p))}${cuerpo(p) || p.zona === 'rt' ? '.' : ''}</b>${p.tit ? ` <i>${esc(p.tit)}</i>` : ''}${insignias(d)}</p>`;
  h += (p.p || []).map((t, i) => `<p${esLi(t) ? ' class="li"' : ''}>${esc(t)}${(p.dp || []).includes(i) ? ' <span class="nl">[Derogado según las reformas registradas; por comprobar.]</span>' : ''}</p>`).join('');
  if (p.alt) {   /* conflicto sin resolver (solo en borradores): las dos versiones, ninguna elegida */
    h += `<div class="alt"><p class="altt">Texto en conflicto: se muestran las dos versiones; la persona responsable decide.</p>` +
      (p.alt.diferencias?.length ? `<p class="altn">Diferencias (oficial → consulta): ${p.alt.diferencias.map(x => `«${esc(x.oficial)}» → «${esc(x.consulta)}»`).join(' · ')}</p>` : '') +
      Object.entries(p.alt).filter(([k]) => k !== 'diferencias').map(([k, v]) => `<div class="altv"><p class="altn">${k === 'oficial' ? `Original oficial${v.pagina_oficial ? ` (página ${v.pagina_oficial} del documento oficial)` : ''}` : 'Fuente de consulta'}</p>${v.tit ? `<p><i>${esc(v.tit)}</i></p>` : ''}${(v.p || []).map(t => `<p>${esc(t)}</p>`).join('')}</div>`).join('') + '</div>';
  }
  if (BORRADOR && p.ri?.length) h += p.ri.map(i => `<div class="ri"><p class="altn">Instrucción oficial de reforma (${esc(i.articulo)} · ${esc(i.reforma)}) · ${i.citas_presentes} de ${i.citas} fragmentos citados aparecen en este texto</p><p>${esc(i.texto.length > 1400 ? i.texto.slice(0, 1400) + ' […]' : i.texto)}</p></div>`).join('');
  const notas = [];
  for (const k of ['reformas', 'derogacion', 'jurisprudencia'])
    if (d[k] && !['sin_reformas_registradas', 'sin_indicios'].includes(d[k])) notas.push(dimTxt(k, d[k]));
  (p.av || []).forEach(a => notas.push(a.charAt(0).toUpperCase() + a.slice(1) + '.'));
  if (p.nl) notas.push(p.nl);
  if (p.rf?.length) notas.push('Referencias registradas: ' + p.rf.map(r => `${r.a ? r.a + ', ' : ''}${r.t} (${EV[r.e] || 'sin verificar'})`).join('; ') + '.');
  if (p.rev) notas.push(`Revisión de la persona responsable: ${p.rev.por}, ${fecha(p.rev.fecha)}.`);
  if (notas.length) h += `<p class="nota"><span>Lex Studium</span> ${esc(notas.join(' '))}</p>`;
  return h + '</section>';
}

const filas = Object.entries(C.resumen).map(([k, vs]) => Object.entries(vs).map(([v, n]) =>
  `<tr><td><b>${esc(k)}</b> · ${esc(dimTxt(k, v))}</td><td>${n}</td></tr>`).join('')).join('');
const revision = APROBADA ? `Aprobada por ${esc(C.revisado_por)} el ${fecha(C.aprobado_el)}` : 'Borrador: sin aprobación editorial';
const portada = `<section class="portada">
 <div class="marca"><svg viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="6" width="6" height="21" rx="1.2" fill="#c99a3a"/><rect x="10" y="3" width="5" height="24" rx="1.2" fill="#1B2A6B"/><rect x="16.5" y="7" width="5" height="20" rx="1.2" fill="#8E2150" transform="rotate(-9 19 27)"/><rect x="2" y="27" width="28" height="2.6" fill="#14161c"/></svg><span>Lex Studium</span></div>
 <p class="sello">${BORRADOR ? esc(AVISO) : 'Compilación no oficial de Lex Studium'}</p>
 <h1>${esc(T.titulo)}</h1>
 <dl>
  <dt>Publicación original</dt><dd>${esc(T.fuente.publicacion)}</dd>
  <dt>Corte</dt><dd>${esc(T.fuente.corte)}</dd>
  <dt>Versión</dt><dd>${version} · ${fecha(C.fecha)}</dd>
  <dt>Aprobación editorial</dt><dd>${revision}</dd>
  ${C.vigencia_corte ? `<dt>Vigencia comprobada a</dt><dd>${fecha(C.vigencia_corte)} (solo en los artículos que lo indican)</dd>` : ''}
 </dl>
 <div class="aviso"><b>${BORRADOR ? 'Borrador interno: no difundir.' : 'Compilación no oficial.'}</b> ${C.metodo === 'edicion_oficial_mas_reformas'
 ? 'Texto tomado por Lex Studium de la publicación original y de las publicaciones oficiales de sus reformas en el Registro Oficial; la edición de consulta solo se usó para comparar.'
 : 'Texto reconstruido por Lex Studium a partir de las publicaciones oficiales y de una edición de consulta.'} No sustituye al Registro Oficial ni a las publicaciones oficiales, que son las únicas con valor
 legal. Cada artículo indica por separado la autenticidad de su texto, sus reformas, su vigencia, posibles derogaciones y posibles afectaciones por
 jurisprudencia. Que un artículo coincida con el texto original no acredita que esté vigente.</div>
 <table class="res"><thead><tr><th>Estado de las partes, por dimensión</th><th>Partes</th></tr></thead><tbody>${filas}</tbody></table>
</section>`;

const pend = I.pendientes.filter(x => x.tipo !== 'registro_oficial');
const anexo = `<section class="anexo">
 <h2>Fuentes y verificación</h2>
 <p>Publicación original: ${esc(T.fuente.publicacion)}.</p>
 <h3>Fuentes oficiales</h3><ul>${F.fuentes_oficiales.map(f => `<li>${esc(f.registro || f.id)}${f.fecha ? `, ${fecha(f.fecha)}` : ''}: ${esc({ disponible: 'obtenida y cotejada', pendiente: 'pendiente de localizar', no_accesible: 'no accesible' }[f.estado] || f.estado)}${f.url ? `<br><small>${esc(f.url)}</small>` : ''}${f.sha256 ? `<br><small>sha256 ${esc(f.sha256)}</small>` : ''}</li>`).join('')}</ul>
 ${F.reformas_citadas.length ? `<h3>Reformas citadas: evidencia en el Registro Oficial</h3><ul>${F.reformas_citadas.map(r => `<li>${esc(r.edicion)}: ${esc(EV[r.evidencia] || r.evidencia)}</li>`).join('')}</ul>` : ''}
 <h3>Información pendiente de verificación</h3>
 <ul>${pend.map(x => `<li>${esc(x.texto.replace(/\.+$/, ''))}${x.partes ? ` (${x.partes.length} ${x.partes.length === 1 ? 'parte' : 'partes'})` : ''}.</li>`).join('')}</ul>
 <p class="colofon">${BORRADOR ? esc(AVISO) + '. ' : ''}Compilación no oficial elaborada por Lex Studium · versión ${version} · ${fecha(C.fecha)} · huella ${esc((C.huella || '').slice(0, 16))}.
 La fuente de consulta (una edición comercial) no se reproduce: solo se identifica por su huella sha256 ${esc(F.consulta.sha256)}.</p>
</section>`;

const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(T.titulo)} · ${BORRADOR ? 'Borrador' : 'Compilación no oficial'} de Lex Studium · v${version}</title><style>
${css_fuentes}
@page{size:A4;margin:22mm 19mm 20mm}
:root{--ink:#14161c;--mute:#585d6a;--line:#d3d6dd;--acc:#b8341a;--gold:#7d560f;--ok:#17693b;--ref:#8a5000;--pend:#5e616e}
*{box-sizing:border-box}
body{margin:0;color:var(--ink);font:10.4pt/1.5 Newsreader,'Liberation Serif',serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.marcaagua{position:fixed;top:45%;left:-10mm;right:-10mm;text-align:center;transform:rotate(-32deg);font:700 16pt Archivo,sans-serif;letter-spacing:.05em;color:rgba(184,52,26,.11);z-index:0;pointer-events:none;white-space:nowrap}
.portada{page-break-after:always;min-height:240mm;display:flex;flex-direction:column}
.marca{display:flex;align-items:center;gap:10px;font:600 17pt Newsreader,serif}.marca svg{width:30px;height:30px}
.sello{margin:16mm 0 0;font:700 8.5pt Archivo,'Liberation Sans',sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--acc)}
h1{font:600 26pt/1.15 Newsreader,serif;margin:4mm 0 8mm;max-width:150mm}
dl{display:grid;grid-template-columns:38mm 1fr;gap:2.2mm 6mm;margin:0 0 8mm;font:9.5pt/1.4 Archivo,sans-serif}dt{color:var(--mute)}dd{margin:0}
.aviso{border-left:3px solid var(--acc);padding:3mm 4mm;background:#f7f3ea;font:9.2pt/1.45 Archivo,sans-serif;margin:0 0 8mm}
.res{border-collapse:collapse;width:100%;font:8.4pt/1.35 Archivo,sans-serif}.res th{text-align:left;color:var(--mute);font-weight:600;border-bottom:1px solid var(--line);padding:1.5mm 0}
.res td{border-bottom:1px solid var(--line);padding:1.4mm 2mm 1.4mm 0;vertical-align:top}.res td:last-child{text-align:right;white-space:nowrap}
.h{font-family:Newsreader,serif;font-weight:600;break-after:avoid;margin:7mm 0 3mm;text-align:center}.h small{display:block;font:700 7.8pt Archivo,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--gold);margin-bottom:1mm}
.h1,.h0{font-size:15pt}.h2{font-size:13pt}.h3{font-size:12pt}.h4,.h5{font-size:11pt}
.art{margin:0 0 3.2mm;position:relative}.art p{margin:0 0 1.4mm;text-align:justify;hyphens:auto}.art p.li{padding-left:5mm}
.an{break-after:avoid}.an b{font-weight:700}.an i{font-style:italic}
.ce{display:inline-block;font:600 6.4pt/1 Archivo,sans-serif;letter-spacing:.04em;text-transform:uppercase;border:1px solid currentColor;border-radius:3px;padding:.6mm 1.2mm;vertical-align:1.2pt;margin-left:1mm}
.ce.ok{color:var(--ok)}.ce.ref{color:var(--ref)}.ce.pend{color:var(--pend)}.ce.alerta{color:var(--acc)}
.alt{border:1px dashed var(--acc);padding:2mm 3mm;margin:1mm 0 2mm}.altt{font:700 7.6pt Archivo,sans-serif;color:var(--acc);text-transform:uppercase;letter-spacing:.05em}
.altv{margin:1.5mm 0}.ri{border-left:2px solid var(--ref);padding:1mm 0 1mm 3mm;margin:1mm 0 2mm;font:8pt/1.4 Archivo,sans-serif;color:#3c3f48}.ri p{text-align:left!important}.altn{font:700 7.4pt Archivo,sans-serif;color:var(--mute);text-transform:uppercase;letter-spacing:.05em;margin:0 0 .8mm!important}
.nota{font:8pt/1.4 Archivo,sans-serif;color:var(--mute);border-left:2px solid var(--line);padding-left:2.5mm;text-align:left!important;hyphens:manual}
.nota span{font-weight:700;color:var(--gold);letter-spacing:.04em;text-transform:uppercase;font-size:6.8pt;margin-right:1mm}.nl{font:italic 8.6pt Newsreader,serif;color:var(--mute)}
.anexo{page-break-before:always;font:9pt/1.45 Archivo,sans-serif}.anexo h2{font:600 15pt Newsreader,serif;margin:0 0 3mm}.anexo h3{font:700 8pt Archivo,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--gold);margin:6mm 0 2mm}
.anexo ul{padding-left:4mm;margin:0}.anexo li{margin:0 0 1.4mm}.anexo small{color:var(--mute);word-break:break-all}.colofon{margin-top:8mm;color:var(--mute);font-size:8pt}
</style></head><body>${BORRADOR ? `<div class="marcaagua" aria-hidden="true">${esc(AVISO)}</div>` : ''}${portada}<main>${T.partes.map(parte).join('')}</main>${anexo}</body></html>`;

/* ---------- PDF ---------- */
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { console.error('Playwright no está disponible (NODE_PATH o node_modules).'); process.exit(1); }
const titulo = esc(T.titulo.replace(/\s*\(.*\)$/, '').slice(0, 70));
const cab = BORRADOR ? `<div style="width:100%;margin:0 19mm;font:700 7.5pt Helvetica,Arial,sans-serif;letter-spacing:.08em;color:#b8341a;text-align:center">${esc(AVISO)}</div>` : '<span></span>';
const pie = `<div style="width:100%;margin:0 19mm;font:7pt Helvetica,Arial,sans-serif;color:#585d6a;display:flex;justify-content:space-between;border-top:.5pt solid #d3d6dd;padding-top:1.5mm">
 <span><b style="color:#b8341a">Lex Studium</b> · ${BORRADOR ? 'Borrador · no difundir' : 'Compilación no oficial · No sustituye al Registro Oficial'}</span>
 <span>${titulo} · v${version} · <span class="pageNumber"></span>/<span class="totalPages"></span></span></div>`;
const navegador = await chromium.launch();
const pag = await navegador.newPage();
await pag.setContent(html, { waitUntil: 'load' });
await pag.evaluate(() => document.fonts.ready);
const salida = version === ultima ? DIR : path.join(INTERNO, 'trabajo', 'pdf');
await mkdir(salida, { recursive: true });
const destino = path.join(salida, `${norma}-lex-v${version}${BORRADOR ? '-borrador' : ''}.pdf`);
await pag.pdf({ path: destino, format: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: cab, footerTemplate: pie,
  margin: { top: '20mm', bottom: '20mm', left: '19mm', right: '19mm' }, tagged: true, outline: true });
await navegador.close();
if (version === ultima) for (const f of await readdir(DIR)) if (/-lex-v\d+(-borrador)?\.pdf$/.test(f) && f !== path.basename(destino)) await unlink(path.join(DIR, f));
console.log(`${norma} · ${path.relative(path.dirname(RAIZ), destino)}`);

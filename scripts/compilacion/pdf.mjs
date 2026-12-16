/* Paso 5 · PDF propio de una compilación de Lex Studium (identidad visual de la biblioteca).

   Uso:  node scripts/compilacion/pdf.mjs <norma> [--version N]
   Lee   biblioteca/compilaciones/<norma>/texto.json (o v/<N>.json), fuentes.json e informe.json
   Escribe biblioteca/compilaciones/<norma>/<norma>-lex-v<N>.pdf y borra el PDF de versiones anteriores: cada versión
         se conserva en v/<N>.json y su PDF se regenera con --version N en $LEX_PRIVADO/pdf (fuera del repositorio)

   Cada página lleva la leyenda «Compilación no oficial de Lex Studium · No sustituye al Registro Oficial».
   Tipografías: Newsreader y Archivo (licencia OFL), leídas de LEX_FUENTES (por defecto $LEX_CACHE/fuentes o
   ~/lex-studium-privado/oficiales/fuentes): los .woff2 latinos de los paquetes npm @fontsource/newsreader y
   @fontsource/archivo, obtenidos con «npm pack» y descomprimidos ahí (no se instalan en el proyecto). Sin ellas se usa una serif del sistema y se avisa.
   Requiere Playwright (Chromium) accesible por NODE_PATH; no instala nada. */
import { readFile, readdir, unlink, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { lab, corto, cuerpo } from '../../js/nucleo/etiquetas.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const norma = args[0];
if (!norma || !/^(n\d{1,3}|t-[a-z0-9]{2,12})$/.test(norma)) { console.error('Uso: node scripts/compilacion/pdf.mjs <norma> [--version N]'); process.exit(2); }
const vi = args.indexOf('--version');
const DIR = path.join(RAIZ, 'biblioteca/compilaciones', norma);
const hist = JSON.parse(await readFile(path.join(DIR, 'historial.json'), 'utf8'));
const ultima = hist.versiones.at(-1).version;
const version = vi > -1 ? Number(args[vi + 1]) : ultima;
const T = JSON.parse(await readFile(path.join(DIR, version === ultima ? 'texto.json' : `v/${version}.json`), 'utf8'));
const F = JSON.parse(await readFile(path.join(DIR, 'fuentes.json'), 'utf8'));
const I = JSON.parse(await readFile(path.join(DIR, 'informe.json'), 'utf8'));
const C = T.compilacion;

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fecha = f => { const [a, m, d] = f.split('-').map(Number); return `${d} de ${MES[m - 1]} de ${a}`; };

/* ---------- tipografías ---------- */
const dirF = process.env.LEX_FUENTES || path.join(process.env.LEX_CACHE || path.join(os.homedir(), 'lex-studium-privado/oficiales'), 'fuentes');
async function buscar(nombre) {
  if (!existsSync(dirF)) return null;
  const pila = [dirF];
  while (pila.length) {
    const d = pila.pop();
    for (const e of await readdir(d, { withFileTypes: true })) {
      const r = path.join(d, e.name);
      if (e.isDirectory()) pila.push(r); else if (e.name === nombre) return r;
    }
  }
  return null;
}
let css_fuentes = '', con_fuentes = true;
/* cortes estáticos (no variables): Chromium los incrusta como TrueType y el texto del PDF se ve y se copia mejor */
for (const [fam, peso, estilo] of [['newsreader', 400, 'normal'], ['newsreader', 400, 'italic'], ['newsreader', 600, 'normal'], ['newsreader', 700, 'normal'],
  ['archivo', 400, 'normal'], ['archivo', 600, 'normal'], ['archivo', 700, 'normal']]) {
  const r = await buscar(`${fam}-latin-${peso}-${estilo}.woff2`);
  if (!r) { con_fuentes = false; continue; }
  const b64 = (await readFile(r)).toString('base64');
  css_fuentes += `@font-face{font-family:'${fam === 'newsreader' ? 'Newsreader' : 'Archivo'}';font-style:${estilo};font-weight:${peso};src:url(data:font/woff2;base64,${b64}) format('woff2')}`;
}
if (!con_fuentes) console.warn(`Aviso: faltan tipografías de Lex Studium en ${dirF}; se usa una serif del sistema.`);

/* ---------- contenido ---------- */
const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="6" width="6" height="21" rx="1.2" fill="#c99a3a"/><rect x="10" y="3" width="5" height="24" rx="1.2" fill="#1B2A6B"/><rect x="16.5" y="7" width="5" height="20" rx="1.2" fill="#8E2150" transform="rotate(-9 19 27)"/><rect x="2" y="27" width="28" height="2.6" fill="#14161c"/></svg>`;
const CE = { original: ['ok', 'Cotejado con el original'], reformado: ['ref', 'Reformado · por cotejar'], agregado: ['ref', 'Agregado · por cotejar'],
  derogado: ['pend', 'Derogado · por cotejar'], discrepancia: ['alerta', 'Texto original · en revisión'], sentencia: ['alerta', 'Sentencia · en revisión'],
  sin_correspondencia: ['alerta', 'Sin correspondencia · en revisión'], sin_fuente: ['pend', 'Pendiente de cotejo oficial'] };
const VER = { ok: 'sumario oficial comprobado', ref: 'edición localizada; contenido por cotejar', pend: 'pendiente' };
const esLi = t => /^(\d{1,3}\.|[a-zñ]\)|[a-z]\.)\s/.test(t);
const sinFuente = Object.keys(C.resumen).length === 1 && C.resumen.sin_fuente;

function parte(p) {
  if (p.tipo === 'h') {
    const n = Math.min(p.nivel + 1, 5);
    return `<h${n} class="h h${p.nivel}">${p.nombre ? `<small>${esc(p.rotulo)}</small>${esc(p.nombre)}` : esc(p.rotulo)}</h${n}>`;
  }
  const [k, txt] = CE[p.ce] || CE.sin_fuente;
  let h = `<section class="art"><p class="an"><b>${esc(corto(p))}${cuerpo(p) || p.zona === 'rt' ? '.' : ''}</b>${p.tit ? ` <i>${esc(p.tit)}</i>` : ''}` +
    (sinFuente ? '' : ` <span class="ce ${k}">${txt}</span>`) + `</p>`;
  h += (p.p || []).map((t, i) => `<p${esLi(t) ? ' class="li"' : ''}>${esc(t)}${(p.dp || []).includes(i) ? ' <span class="nl">[Derogado según las reformas registradas; por cotejar.]</span>' : ''}</p>`).join('');
  const notas = [];
  if (p.ce === 'derogado' && !(p.p || []).length) notas.push('Derogado según las reformas registradas; pendiente de cotejo con el Registro Oficial.');
  if (p.ce === 'discrepancia' || p.ce === 'sentencia' || p.ce === 'sin_correspondencia') notas.push(C.estados[p.ce]);
  (p.av || []).forEach(a => notas.push(a.charAt(0).toUpperCase() + a.slice(1) + '.'));
  if (p.nl) notas.push(p.nl);
  if (p.rf?.length) notas.push('Reformas y referencias registradas: ' + p.rf.map(r => `${r.a ? r.a + ', ' : ''}${r.t} (${VER[r.v] || VER.pend})`).join('; ') + '.');
  if (notas.length) h += `<p class="nota"><span>Lex Studium</span> ${esc(notas.join(' '))}</p>`;
  return h + '</section>';
}

const portada = `<section class="portada">
 <div class="marca">${LOGO}<span>Lex Studium</span></div>
 <p class="sello">Compilación no oficial de Lex Studium</p>
 <h1>${esc(T.titulo)}</h1>
 <dl>
  <dt>Publicación original</dt><dd>${esc(T.fuente.publicacion)}</dd>
  <dt>Corte</dt><dd>${esc(T.fuente.corte)}</dd>
  <dt>Versión</dt><dd>${version} · ${fecha(C.fecha)}</dd>
  <dt>Revisión jurídica</dt><dd>${C.estado_revision === 'revisada' ? 'Revisada' : 'Pendiente'}</dd>
 </dl>
 <div class="aviso"><b>Compilación no oficial.</b> Texto reconstruido por Lex Studium a partir de las publicaciones oficiales y de una edición de consulta,
 cotejado artículo por artículo cuando existe un texto oficial disponible. No sustituye al Registro Oficial ni a las publicaciones oficiales,
 que son las únicas con valor legal. Cada artículo indica si su texto está cotejado o pendiente de verificación.</div>
 <table class="res"><thead><tr><th>Estado de las partes</th><th>Partes</th></tr></thead><tbody>
 ${Object.entries(C.resumen).map(([k, v]) => `<tr><td><span class="ce ${(CE[k] || CE.sin_fuente)[0]}">${(CE[k] || CE.sin_fuente)[1]}</span> ${esc(C.estados[k])}</td><td>${v}</td></tr>`).join('')}
 </tbody></table>
</section>`;

const fuentes = `<section class="anexo">
 <h2>Fuentes y verificación</h2>
 <p>Publicación original: ${esc(T.fuente.publicacion)}.</p>
 <h3>Fuentes oficiales</h3><ul>${F.fuentes_oficiales.map(f => `<li>${esc(f.registro || f.id)}${f.fecha ? `, ${fecha(f.fecha)}` : ''}: ${esc({ disponible: 'cotejada', pendiente: 'pendiente de localizar', no_accesible: 'no accesible desde el entorno de compilación' }[f.estado] || f.estado)}${f.url ? `<br><small>${esc(f.url)}</small>` : ''}${f.sha256 ? `<br><small>sha256 ${esc(f.sha256)}</small>` : ''}</li>`).join('')}</ul>
 ${F.reformas_citadas.length ? `<h3>Reformas citadas y su verificación en el Registro Oficial</h3><ul>${F.reformas_citadas.map(r => `<li>${esc(r.edicion)}: ${VER[r.verificacion]}</li>`).join('')}</ul>` : ''}
 <h3>Información pendiente de verificación</h3>
 <ul>${I.pendientes.filter(x => x.tipo !== 'registro_oficial' && x.tipo !== 'referencia_general').map(x => `<li>${esc(x.texto)}${x.partes ? ` (${x.partes.length} ${x.partes.length === 1 ? 'parte' : 'partes'})` : ''}.</li>`).join('')}
 ${I.pendientes.some(x => x.tipo === 'referencia_general') ? `<li>${I.pendientes.filter(x => x.tipo === 'referencia_general').length} sentencias o resoluciones citadas sin artículo asignado: verificar si afectan al texto.</li>` : ''}</ul>
 <p class="colofon">Compilación no oficial elaborada por Lex Studium · versión ${version} · ${fecha(C.fecha)}. La fuente de consulta (una edición comercial) no se reproduce:
 solo se identifica por su huella sha256 ${esc(F.consulta.sha256)}. Detalle completo: biblioteca/compilaciones/${esc(norma)}/informe.json.</p>
</section>`;

const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(T.titulo)} · Compilación no oficial de Lex Studium · v${version}</title><style>
${css_fuentes}
@page{size:A4;margin:22mm 19mm 20mm}
:root{--ink:#14161c;--mute:#585d6a;--line:#d3d6dd;--acc:#b8341a;--gold:#7d560f;--ok:#17693b;--ref:#8a5000;--pend:#5e616e}
*{box-sizing:border-box}
body{margin:0;color:var(--ink);font:10.4pt/1.5 Newsreader,'Liberation Serif',serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.portada{page-break-after:always;min-height:240mm;display:flex;flex-direction:column}
.marca{display:flex;align-items:center;gap:10px;font:600 17pt Newsreader,serif}.marca svg{width:30px;height:30px}
.sello{margin:16mm 0 0;font:700 8.5pt Archivo,'Liberation Sans',sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--acc)}
h1{font:600 26pt/1.15 Newsreader,serif;margin:4mm 0 8mm;max-width:150mm}
dl{display:grid;grid-template-columns:38mm 1fr;gap:2.2mm 6mm;margin:0 0 8mm;font:9.5pt/1.4 Archivo,sans-serif}dt{color:var(--mute)}dd{margin:0}
.aviso{border-left:3px solid var(--acc);padding:3mm 4mm;background:#f7f3ea;font:9.2pt/1.45 Archivo,sans-serif;margin:0 0 8mm}
.res{border-collapse:collapse;width:100%;font:8.6pt/1.35 Archivo,sans-serif}.res th{text-align:left;color:var(--mute);font-weight:600;border-bottom:1px solid var(--line);padding:1.5mm 0}
.res td{border-bottom:1px solid var(--line);padding:1.6mm 2mm 1.6mm 0;vertical-align:top}.res td:last-child{text-align:right;white-space:nowrap}
.h{font-family:Newsreader,serif;font-weight:600;break-after:avoid;margin:7mm 0 3mm;text-align:center}.h small{display:block;font:700 7.8pt Archivo,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--gold);margin-bottom:1mm}
.h1,.h0{font-size:15pt}.h2{font-size:13pt}.h3{font-size:12pt}.h4,.h5{font-size:11pt}
.art{margin:0 0 3.2mm}.art p{margin:0 0 1.4mm;text-align:justify;hyphens:auto}.art p.li{padding-left:5mm}
.an{break-after:avoid}.an b{font-weight:700}.an i{font-style:italic}
.ce{display:inline-block;font:600 6.6pt/1 Archivo,sans-serif;letter-spacing:.04em;text-transform:uppercase;border:1px solid currentColor;border-radius:3px;padding:.6mm 1.2mm;vertical-align:1.2pt;margin-left:1.5mm}
.ce.ok{color:var(--ok)}.ce.ref{color:var(--ref)}.ce.pend{color:var(--pend)}.ce.alerta{color:var(--acc)}
.nota{font:8pt/1.4 Archivo,sans-serif;color:var(--mute);border-left:2px solid var(--line);padding-left:2.5mm;text-align:left!important;hyphens:manual}
.nota span{font-weight:700;color:var(--gold);letter-spacing:.04em;text-transform:uppercase;font-size:6.8pt;margin-right:1mm}.nl{font:italic 8.6pt Newsreader,serif;color:var(--mute)}
.anexo{page-break-before:always;font:9pt/1.45 Archivo,sans-serif}.anexo h2{font:600 15pt Newsreader,serif;margin:0 0 3mm}.anexo h3{font:700 8pt Archivo,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--gold);margin:6mm 0 2mm}
.anexo ul{padding-left:4mm;margin:0}.anexo li{margin:0 0 1.4mm}.anexo small{color:var(--mute);word-break:break-all}.colofon{margin-top:8mm;color:var(--mute);font-size:8pt}
</style></head><body>${portada}<main>${T.partes.map(parte).join('')}</main>${fuentes}</body></html>`;

/* ---------- PDF ---------- */
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { console.error('Playwright no está disponible (NODE_PATH).'); process.exit(1); }
const pie = `<div style="width:100%;margin:0 19mm;font:7pt Helvetica,Arial,sans-serif;color:#585d6a;display:flex;justify-content:space-between;border-top:.5pt solid #d3d6dd;padding-top:1.5mm">
 <span><b style="color:#b8341a">Lex Studium</b> · Compilación no oficial · No sustituye al Registro Oficial</span>
 <span>${esc(T.titulo.replace(/\s*\(.*\)$/, '').slice(0, 70))} · v${version} · <span class="pageNumber"></span>/<span class="totalPages"></span></span></div>`;
const navegador = await chromium.launch();
const pag = await navegador.newPage();
await pag.setContent(html, { waitUntil: 'load' });
await pag.evaluate(() => document.fonts.ready);
/* la versión vigente se publica junto a su texto; una anterior se regenera fuera del repositorio (LEX_PRIVADO/pdf) */
const salida = version === ultima ? DIR : path.join(process.env.LEX_PRIVADO || path.join(os.homedir(), 'lex-studium-privado'), 'pdf');
if (!path.relative(RAIZ, salida).startsWith('..') && salida !== DIR) { console.error('LEX_PRIVADO no puede estar dentro del repositorio'); process.exit(1); }
await mkdir(salida, { recursive: true });
const destino = path.join(salida, `${norma}-lex-v${version}.pdf`);
await pag.pdf({ path: destino, format: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: pie,
  margin: { top: '20mm', bottom: '20mm', left: '19mm', right: '19mm' }, tagged: true, outline: true });
await navegador.close();
if (version === ultima) for (const f of await readdir(DIR)) if (/-lex-v\d+\.pdf$/.test(f) && f !== path.basename(destino)) await unlink(path.join(DIR, f));
console.log(`${norma} · ${salida === DIR ? path.relative(RAIZ, destino) : destino}`);

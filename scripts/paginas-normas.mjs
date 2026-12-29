/* Páginas propias de cada norma: normas/<nombre>/index.html, para compartir por WhatsApp y para los buscadores.

   Cada página es la ficha documental de la norma en HTML estático, sin cargar la biblioteca: título, descripción e imagen
   propios (Open Graph), dirección canónica y datos estructurados mínimos (solo el nombre de la norma y su jurisdicción:
   ninguna fecha ni estado de vigencia). Muestra la cabecera, los datos clave, la ficha técnica con sus marcas, las fuentes y
   cómo citarla. Guardar, anotar y subrayar siguen en la biblioteca, a un toque («Abrir en la biblioteca»).

   Se construyen con los mismos datos y el mismo marcado que la ficha de la biblioteca (biblioteca/*.json y
   js/nucleo/fichas.js), así que no pueden decir algo distinto de ella. Nada depende de la fecha del día: generar dos veces
   da los mismos archivos, y --comprobar lo usa para avisar en CI si un dato cambió y las páginas no se regeneraron.
   Los nombres de las páginas (biblioteca/enlaces.json) no cambian una vez asignados: un enlace compartido sigue valiendo.

   Escribe: normas/<nombre>/index.html, css/norma.css (base del sitio, botones, portadas y el bloque de la ficha de
   index.html), biblioteca/enlaces.json y sitemap.xml. Las imágenes (assets/og/normas/) las genera imagen-normas.mjs.
   Uso: node scripts/paginas-normas.mjs              escribe
        node scripts/paginas-normas.mjs --comprobar  solo comprueba (CI); sale con error si algo no coincide */
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as F from '../js/nucleo/fichas.js';
import { esc } from '../js/nucleo/util.js';

const raiz = new URL('../', import.meta.url), comprobar = process.argv.includes('--comprobar');
const leer = r => readFile(new URL(r, raiz), 'utf8');
const json = async r => JSON.parse(await leer(r));
const SITE = F.SITE, R = '../../';
let fallos = 0;
const falla = m => { console.error('✗ ' + m); fallos++; };

/* ---------- datos: los mismos que la biblioteca ---------- */
const [cat, ver, tx] = await Promise.all([json('biblioteca/catalogo.json'), json('biblioteca/verificacion.json'), json('biblioteca/textos/indice.json')]);
F.build(cat, ver);
const TEXTOS = new Set((tx.textos || []).map(t => t.id).filter(id => /^n\d{1,3}$/.test(id)));

/* ---------- nombres estables ---------- */
const slug = s => String(s).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const corto = s => { if (s.length <= 80) return s; const c = s.slice(0, 81); return c.slice(0, c.lastIndexOf('-')).replace(/-+$/, ''); };
const ID_RE = /^(n\d{1,3}|t-[a-z0-9]{1,24})$/, NOMBRE_RE = /^[a-z0-9-]{1,80}$/;
let previo = {};
try { previo = await json('biblioteca/enlaces.json'); } catch { previo = {}; }
const mapa = {};
for (const [k, v] of Object.entries(previo)) if (ID_RE.test(k) && typeof v === 'string' && NOMBRE_RE.test(v)) mapa[k] = v;
const usados = new Set(Object.values(mapa));
for (const d of F.ALL) {
  if (mapa[d.id]) continue;
  let s = corto(slug(d.ab || d.t));
  if (!s || usados.has(s)) s = corto(slug(d.t));
  if (!s || usados.has(s)) s = corto(slug(d.t + ' ' + d.id));
  mapa[d.id] = s; usados.add(s);
}
const nombre = d => mapa[d.id], urlDe = d => `${SITE}normas/${nombre(d)}/`;

/* ---------- css/norma.css: base del sitio + piezas compartidas + bloque de la ficha ---------- */
const base = (await leer('css/base.css')).split('/* --- copiado en línea --- */\n')[1].trim().replace(/url\(assets\//g, 'url(../assets/');
const index = await leer('index.html');
const cssIndex = [...index.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
const INI = '/* ficha: inicio', FIN = '/* ficha: fin */';
const iF = cssIndex.indexOf(INI), jF = cssIndex.indexOf(FIN);
if (iF < 0 || jF < iF) throw new Error('index.html no tiene las marcas del bloque de la ficha');
const bloqueFicha = cssIndex.slice(iF, jF + FIN.length);
/* parte el CSS en sentencias de primer nivel (reglas y bloques @), respetando comillas y comentarios */
function sentencias(css) {
  const out = []; let prof = 0, ini = 0, q = '';
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (q) { if (c === q && css[i - 1] !== '\\') q = ''; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '/' && css[i + 1] === '*') { const f = css.indexOf('*/', i + 2); i = f < 0 ? css.length : f + 1; continue; }
    if (c === '{') prof++;
    else if (c === '}' && --prof === 0) { out.push(css.slice(ini, i + 1).replace(/\/\*[\s\S]*?\*\//g, '').trim()); ini = i + 1; }
  }
  return out.filter(Boolean);
}
/* botones, marcas de color y portadas: las reglas cuyo selector empieza por esas clases (también dentro de @media) */
const PIEZA = /^\.(btn|bd|cvr)(?![\w-])/;
function piezas(css) {
  const out = [];
  for (const s of sentencias(css)) {
    const sel = s.slice(0, s.indexOf('{')).trim();
    if (sel.startsWith('@media')) { const dentro = piezas(s.slice(s.indexOf('{') + 1, -1)); if (dentro.length) out.push(`${sel}{${dentro.join('')}}`); }
    else if (!sel.startsWith('@') && sel.split(',').every(x => PIEZA.test(x.trim()))) out.push(s);
  }
  return out;
}
const fuera = cssIndex.slice(0, iF) + cssIndex.slice(jF + FIN.length);
const PAGINA = `/* página propia de una norma: barra superior, pie y lo que la ficha de la biblioteca no necesita */
*{box-sizing:border-box;min-width:0}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%;scroll-padding-top:84px}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 var(--sans);overflow-x:clip}
a{color:inherit;text-underline-offset:3px}
button{font:inherit;color:inherit;cursor:pointer}
h1,h2,h3{font-family:var(--serif);font-weight:500;letter-spacing:-.02em;line-height:1.1;margin:0}
:focus-visible{outline:2px solid var(--acc);outline-offset:3px}
button,a,select,label,[role=button]{touch-action:manipulation}
.skip{position:absolute;left:12px;top:10px;z-index:100;background:var(--ink);color:var(--bg);padding:10px 14px;border-radius:8px;text-decoration:none;font-weight:600}
.skip:not(:focus){clip-path:inset(50%);width:1px;height:1px;padding:0;overflow:hidden;white-space:nowrap}
body::before{content:"";position:fixed;inset:0 0 auto;height:env(safe-area-inset-top,0px);background:var(--bg);z-index:31}
.top{position:sticky;top:env(safe-area-inset-top,0px);z-index:30;display:flex;align-items:center;gap:14px;padding:10px max(5vw,16px);background:color-mix(in srgb,var(--bg) 84%,transparent);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}
.logo{position:relative;display:flex;align-items:center;gap:10px;text-decoration:none;font:600 19px var(--serif)}
.logo::after{content:"";position:absolute;inset:-8px -6px}
.logo .emblema{display:block;width:16px;height:31px;flex:none}
.top nav{margin-left:auto;display:flex;align-items:center;gap:4px}
.top nav a{display:inline-flex;align-items:center;min-height:44px;padding:0 12px;border-radius:99px;text-decoration:none;font-size:14.5px;color:var(--mute)}
@media(hover:hover) and (pointer:fine){.top nav a:hover{color:var(--ink);background:var(--panel)}}
.top .comp{min-height:42px;padding:9px 14px}
.top .comp[hidden]{display:none}
.fx .fx-i{top:84px}
.fx .fx-i a[aria-current]{color:var(--ink)}
/* guardar y anotar: en la biblioteca */
.pn-g{display:flex;flex-wrap:wrap;align-items:center;gap:14px 22px;padding:20px 0;border-block:1px solid var(--line)}
.pn-g p{margin:0;flex:1 1 320px;color:var(--mute)}
/* relacionadas: un índice como la Lista del catálogo */
.pn-rel{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}
.pn-rel a{display:grid;grid-template-columns:84px minmax(0,1fr);gap:18px;align-items:baseline;padding:14px 4px;border-bottom:1px solid var(--line);text-decoration:none}
.pn-rel .cd{padding:3px 0 3px 10px;border-left:3px solid var(--k);font:600 11px/1.2 var(--sans);letter-spacing:.14em;color:var(--mute);white-space:nowrap}
.pn-rel b{display:block;font:500 18px/1.25 var(--serif)}
.pn-rel small{display:block;margin-top:3px;font-size:13px;color:var(--mute)}
@media(hover:hover) and (pointer:fine){.pn-rel a:hover{background:var(--panel)}.pn-rel a:hover b{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px}}
.pn-pie{border-top:1px solid var(--line);padding:26px max(5vw,16px) calc(26px + env(safe-area-inset-bottom,0px));color:var(--mute);font-size:14px}
.pn-pie .in{max-width:1180px;margin:0 auto;display:grid;gap:8px}
.pn-pie p{margin:0}
.pn-pie a{display:inline-block;padding:5px 2px;margin:-5px -2px}
.toast{position:fixed;left:50%;bottom:calc(22px + env(safe-area-inset-bottom,0px));transform:translate(-50%,20px);opacity:0;pointer-events:none;z-index:80;padding:10px 16px;border-radius:99px;background:var(--ink);color:var(--bg);font-size:14px;transition:opacity .2s,transform .2s}
.toast.on{opacity:1;transform:translate(-50%,0)}
@media(max-width:760px){.top{gap:8px;padding-inline:14px}.logo{font-size:17px}.top nav a.lg{display:none}.top .comp span{display:none}.top .comp{width:44px;padding:0}.pn-rel a{grid-template-columns:70px minmax(0,1fr);gap:12px}}
@media(prefers-reduced-motion:reduce){.toast{transition:none}}`;
const normaCss = `/* css/norma.css: lo genera scripts/paginas-normas.mjs (no editar aquí). Base del sitio (css/base.css), botones, marcas y
   portadas de index.html, el bloque de la ficha de index.html y lo propio de estas páginas. */
${base}
/* piezas compartidas de index.html */
${piezas(fuera).join('\n')}
${bloqueFicha}
${PAGINA}
`;

/* ---------- la página ---------- */
const cabecera = (await leer('scripts/cabecera.js')).split('// --- código incrustado ---\n')[1].trim();
const huella = `'sha256-${createHash('sha256').update(cabecera, 'utf8').digest('base64')}'`;
/* como en las demás páginas: los colores de cada portada van en atributos style (no hay estilos ni scripts de terceros) */
const CSP = `default-src 'self'; script-src 'self' ${huella}; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`;
const quitarFecha = s => s.replace(/Recuperado el [^,<]+, de/, 'Recuperado el [fecha de consulta], de');
const desc = d => {
  const que = d.desc || (d.org ? `${F.ORGN[d.org] || d.org}.` : `${d.ty} del Ecuador.`);
  const est = d.est ? ` Estado de la ficha: ${F.EST[d.est].toLowerCase()}.` : '';
  return `${que.replace(/\.?$/, '.')} Ficha de Lex Studium con sus fuentes, el estado de cada dato y cómo citarla.${est}`;
};
const tituloPag = d => `${d.t}${d.ab ? ` (${d.ab})` : ''} · Lex Studium`;
function ld(d) {
  const about = { '@type': 'Legislation', name: d.t };
  if (d.ab) about.alternateName = d.ab;
  if (!d.org) about.legislationJurisdiction = 'EC';
  return JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebPage', name: tituloPag(d), url: urlDe(d), inLanguage: 'es-EC',
    description: desc(d), isPartOf: { '@type': 'WebSite', name: 'Lex Studium', url: SITE }, about }).replace(/</g, '\\u003c');
}
function acciones(d) {
  const lee = TEXTOS.has(d.id), src = d.pdf || d.url;
  return (lee ? `<a class="btn" href="${R}lector.html?n=${d.id}">${F.I_LEER}Leer el texto</a>`
    : src ? `<a class="btn" href="${esc(src)}" target="_blank" rel="noopener">${d.pdf ? 'Abrir el PDF' : 'Leer en la fuente'} ↗</a>`
      : '<a class="btn" href="#s-fuentes">Ver las fuentes</a>')
    + (lee && src ? `<a class="btn ghost" href="${esc(src)}" target="_blank" rel="noopener" title="Texto de otra fuente, fuera de Lex Studium"><span class="lg">Ver en la fuente</span><span class="ct">Fuente</span> ↗</a>` : '')
    + `<a class="btn ghost" href="${R}index.html#ficha-${d.id}" title="Guardar, anotar y añadir a una colección">${F.I_MARCA}<span class="lg">Guardar en la biblioteca</span><span class="ct">Guardar</span></a>`;
}
function relacionadas(d) {
  return `<ul class="pn-rel">${F.relacionados(d).map(id => F.byId[id]).filter(Boolean).map(x => `<li><a href="../${nombre(x)}/"><span class="cd" style="--k:${F.pal(x).c}">${esc(x.n ? F.signatura(x) : x.org)}</span><span><b>${esc(x.t)}</b><small>${esc([x.ab, x.org ? F.ORGN[x.org] : x.area, x.ty].filter(Boolean).join(' · '))}</small></span></a></li>`).join('')}</ul>`;
}
function pagina(d) {
  const url = urlDe(d), img = `${SITE}assets/og/normas/${nombre(d)}.jpg`;
  const toc = [d.n === 1 && ['s-crono', 'Cronología'], ['s-datos', 'Ficha técnica'], ['s-fuentes', 'Fuente y texto completo'], ['s-cita', 'Cómo citar'], ['s-guardar', 'Guardar y anotar'], ['s-rel', 'Relacionadas']].filter(Boolean);
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(tituloPag(d))}</title>
<meta name="description" content="${esc(desc(d))}">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Lex Studium">
<meta property="og:locale" content="es_EC">
<meta property="og:title" content="${esc(d.t)}${d.ab ? ` (${esc(d.ab)})` : ''}">
<meta property="og:description" content="${esc(desc(d))}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${img}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(`Portada de Lex Studium para ${d.t}: representación no oficial`)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${img}">
<link rel="icon" href="${R}favicon.svg" type="image/svg+xml">
<link rel="icon" href="${R}assets/icons/icon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="${R}assets/icons/apple-touch-icon.png">
<link rel="manifest" href="${R}site.webmanifest">
<meta name="theme-color" content="#0f0e0c" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#f3f0e9" media="(prefers-color-scheme: light)">
<script data-cabecera>${cabecera}</script>
<link rel="preload" href="${R}assets/fuentes/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${R}assets/fuentes/newsreader.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${R}css/norma.css">
<script type="application/ld+json">${ld(d)}</script>
</head>
<body data-id="${d.id}">
<header class="top">
  <a class="skip" href="#contenido">Ir al contenido</a>
  <a class="logo" href="${R}" aria-label="Lex Studium, ir a la biblioteca"><img class="emblema" src="${R}assets/marca/emblema.svg" width="16" height="31" alt="">Lex Studium</a>
  <nav aria-label="Lex Studium"><a class="lg" href="${R}#catalogo">Catálogo</a><a class="lg" href="${R}metodologia.html">Metodología</a><button class="btn ghost comp" id="fshare" type="button" hidden aria-label="Compartir el enlace de esta norma">${F.I_COMP}<span>Compartir</span></button></nav>
</header>
<main class="fx" id="contenido" tabindex="-1">
${F.cabeceraHTML(d, acciones(d), R)}
${F.registroHTML(d)}
<div class="fx-c"><nav class="fx-i" aria-label="Índice de la ficha">${toc.map(([h, t]) => `<a href="#${h}">${t}</a>`).join('')}</nav><article class="fx-a">
${d.n === 1 ? F.timeline() : ''}${F.tecnicaHTML(d)}
${F.fuentesHTML(d, { visor: false })}
${quitarFecha(F.citasHTML(d, url))}
<section id="s-guardar" aria-labelledby="h-guardar"><h2 id="h-guardar">Guardar y anotar</h2><div class="pn-g"><p>Tus favoritos, colecciones y notas se guardan solo en tu navegador, dentro de la biblioteca.</p><a class="btn ghost" href="${R}index.html#ficha-${d.id}">Abrir esta ficha en la biblioteca</a></div></section>
<section id="s-rel" aria-labelledby="h-rel"><h2 id="h-rel">Relacionadas</h2>${relacionadas(d)}</section>
<p class="report">¿Ves un dato incorrecto o un enlace roto? <a href="${esc(F.reportUrl(d))}" target="_blank" rel="noopener">Reportar un error en esta ficha</a> <span>(se abre en GitHub; necesitas una cuenta gratuita)</span> · <a href="${R}metodologia.html">Cómo revisamos los datos</a></p>
</article></div>
</main>
<footer class="pn-pie"><div class="in"><p>Lex Studium · biblioteca de estudio. No es una publicación oficial: los textos con validez jurídica son los del Registro Oficial y los portales de las instituciones competentes. Las portadas son representaciones no oficiales.</p><p><a href="${R}">Biblioteca</a> · <a href="${R}metodologia.html">Metodología</a> · <a href="${R}metodologia.html#aviso-legal">Aviso legal</a></p></div></footer>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script type="module" src="${R}js/norma.js"></script>
</body>
</html>
`;
}

/* ---------- mapa del sitio ---------- */
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Páginas públicas indexables de Lex Studium (lo genera scripts/paginas-normas.mjs). El lector (lector.html?n=…) no se indexa a propósito: lleva noindex. -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE}</loc></url>
  <url><loc>${SITE}metodologia.html</loc></url>
${F.ALL.map(d => `  <url><loc>${urlDe(d)}</loc></url>`).join('\n')}
</urlset>
`;
const enlaces = JSON.stringify({ nota: 'Nombre de la página propia de cada ficha (normas/<nombre>/). Lo asigna scripts/paginas-normas.mjs y no cambia nunca: los enlaces compartidos siguen valiendo.', ...Object.fromEntries(Object.entries(mapa).sort(([a], [b]) => a.localeCompare(b, 'es', { numeric: true }))) }, null, 1) + '\n';

/* ---------- escribir o comprobar ---------- */
const archivos = new Map([['css/norma.css', normaCss], ['sitemap.xml', sitemap], ['biblioteca/enlaces.json', enlaces]]);
for (const d of F.ALL) archivos.set(`normas/${nombre(d)}/index.html`, pagina(d));
for (const [rel, txt] of archivos) {
  const u = new URL(rel, raiz), actual = existsSync(u) ? await readFile(u, 'utf8') : null;
  if (comprobar) { if (actual !== txt) falla(`${rel}: ${actual === null ? 'falta' : 'desactualizado'} (ejecuta node scripts/paginas-normas.mjs)`); }
  else if (actual !== txt) { await mkdir(new URL('.', u), { recursive: true }); await writeFile(u, txt); console.log(`${rel}: ${actual === null ? 'creado' : 'actualizado'}`); }
}
/* páginas que ya no corresponden a ninguna ficha: se avisan y, al escribir, se retiran (el nombre queda reservado) */
const dirs = existsSync(new URL('normas/', raiz)) ? (await readdir(new URL('normas/', raiz), { withFileTypes: true })).filter(e => e.isDirectory()).map(e => e.name) : [];
const vigentes = new Set(F.ALL.map(nombre));
for (const n of dirs.filter(n => !vigentes.has(n))) {
  if (comprobar) falla(`normas/${n}/: no corresponde a ninguna ficha del catálogo`);
  else { await rm(new URL(`normas/${n}/`, raiz), { recursive: true }); console.log(`normas/${n}/: retirada (la ficha ya no está en el catálogo)`); }
}
/* imágenes para compartir: una por página, al día con su título (las genera scripts/imagen-normas.mjs) */
let imgs = {};
try { imgs = await json('assets/og/normas/indice.json'); } catch { imgs = {}; }
const { huellaImagen } = await import('./imagen-normas-datos.mjs');
const faltan = F.ALL.filter(d => !existsSync(new URL(`assets/og/normas/${nombre(d)}.jpg`, raiz)) || imgs[nombre(d)] !== huellaImagen(d));
if (faltan.length) (comprobar ? falla : m => console.warn('Aviso: ' + m))(`${faltan.length} imágenes para compartir faltan o no están al día (${faltan.slice(0, 4).map(nombre).join(', ')}${faltan.length > 4 ? '…' : ''}): ejecuta node scripts/imagen-normas.mjs`);
if (comprobar) console.log(fallos ? `\n${fallos} problemas en las páginas de las normas` : `✓ ${F.ALL.length} páginas de normas, css/norma.css, sitemap.xml y biblioteca/enlaces.json al día; imágenes al día`);
else console.log(`Páginas de normas: ${F.ALL.length} (${[...archivos.keys()].length} archivos revisados).`);
process.exit(fallos ? 1 : 0);

/* Vigilancia normativa diaria de Lex Studium (sin dependencias; Node 18 o superior).

   Se ejecuta cada día con GitHub Actions en el repositorio privado lex-studium-interno
   (.github/workflows/vigilancia-diaria.yml) y también a mano:
     node scripts/vigilancia/vigilar-diario.mjs [--interno ../lex-studium-interno] [--desde AAAA-MM-DD]
                                                 [--documentos] [--max 400] [--solo-cuota] [--sin-red]
   Qué hace:
     1. Lee el índice público del Registro Oficial (wp-sitemap.xml) y toma las ediciones publicadas o modificadas desde la
        última ejecución correcta. Si hubo un periodo de inactividad, recupera lo omitido (máximo --max páginas por ejecución;
        el resto queda para la siguiente).
     2. Abre cada edición y lee su sumario. Descarta duplicados (misma URL, o mismo tipo, número y fecha) y detecta las
        ediciones cuyo sumario cambió.
     3. Busca en el sumario las normas del catálogo (biblioteca/verificacion.json), leyes y códigos que todavía no están en
        el catálogo, tratados y sentencias de la Corte Constitucional. Cada hallazgo relevante se guarda como PROPUESTA de
        actualización (vigilancia/propuestas/), siempre «pendiente»: ninguna modificación jurídica se aplica ni se publica
        sin aprobación humana.
     4. Una vez por semana (o con --documentos) comprueba que los documentos oficiales registrados (oficiales/catalogo.json)
        siguen disponibles y conservan su sha256.
     5. Escribe el historial (vigilancia/historial/AAAA-MM.jsonl), el estado (vigilancia/estado.json), el latido
        (vigilancia/latido.json) y un informe (vigilancia/informe-ultimo.md) que la tarea programada usa para avisar SOLO
        si hay novedades o errores.
   --solo-cuota estima los minutos de GitHub Actions consumidos este mes por el repositorio privado y, si superan el límite
   prudente (LEX_CUOTA_MINUTOS, 1500 de 2000 gratuitos), indica que hay que detenerse (GITHUB_OUTPUT detener=true).
   Detrás de un proxy HTTPS, ejecutar con NODE_USE_ENV_PROXY=1 (Node 22 o superior). */
import { readFile, writeFile, mkdir, appendFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const PUBLICO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const INTERNO = path.resolve(opt('interno', process.env.LEX_INTERNO || path.join(PUBLICO, '..', 'lex-studium-interno')));
const VIG = path.join(INTERNO, 'vigilancia');
const RO = 'https://www.registroficial.gob.ec/';
const MAX = Number(opt('max', 400));
const PARALELO = 4;
const AHORA = new Date();
const HOY = AHORA.toISOString().slice(0, 10);
const UA = { 'user-agent': 'LexStudium-vigilancia (biblioteca juridica academica; GitHub Actions)' };

const leer = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return d; } };
const escribir = async (f, x) => { await mkdir(path.dirname(f), { recursive: true }); await writeFile(f, JSON.stringify(x, null, 1) + '\n'); };
const salida = async (k, v) => { if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `${k}=${v}\n`); };
const N = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const MES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, oct: 10, nov: 11, dic: 12 };
const fechaRO = s => { const m = /(\d{1,2})\s+([a-záé]{3})[a-z]*\s+(\d{4})/i.exec(s || ''); return m ? `${m[3]}-${String(MES[N(m[2]).toLowerCase()] || 0).padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
const texto = h => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '\n').replace(/&nbsp;/g, ' ')
  .replace(/&#8211;|&ndash;/g, '–').replace(/&#8220;|&#8221;|&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s*\n\s*/g, ' / ').trim();
const huella = s => createHash('sha256').update(s).digest('hex');
const errores = [];

async function get(url, { binario = false, intentos = 3 } = {}) {
  let ultimo = '';
  for (let i = 0; i < intentos; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) });
      if (r.ok) return binario ? Buffer.from(await r.arrayBuffer()) : await r.text();
      ultimo = `HTTP ${r.status}`;
      if (r.status < 500 && r.status !== 429) break;
    } catch (e) { ultimo = e.cause?.code || e.name || String(e); }
    await new Promise(r => setTimeout(r, 2000 * (i + 1)));
  }
  throw new Error(`${url}: ${ultimo}`);
}

/* ---------- cuota gratuita de GitHub Actions (repositorios privados: 2000 min/mes en GitHub Free) ---------- */
async function cuota() {
  const repo = process.env.GITHUB_REPOSITORY, token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  const limite = Number(process.env.LEX_CUOTA_MINUTOS || 1500);
  if (!repo || !token) return { estimados: null, limite, nota: 'fuera de GitHub Actions: no se mide' };
  const api = (u) => fetch(`https://api.github.com/repos/${repo}${u}`, { headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', ...UA } }).then(r => r.ok ? r.json() : Promise.reject(new Error(`API ${u}: HTTP ${r.status}`)));
  const desde = HOY.slice(0, 8) + '01';
  let minutos = 0, pagina = 1, ejecuciones = 0;
  for (;;) {
    const r = await api(`/actions/runs?created=>=${desde}&per_page=100&page=${pagina}`);
    for (const run of r.workflow_runs) {
      ejecuciones++;
      /* GitHub factura cada trabajo por separado y lo redondea al minuto superior (Linux: multiplicador 1) */
      try {
        const j = await api(`/actions/runs/${run.id}/jobs?filter=all&per_page=100`);
        for (const job of j.jobs) if (job.started_at && job.conclusion !== 'skipped')
          minutos += Math.max(1, Math.ceil(((job.completed_at ? new Date(job.completed_at) : AHORA) - new Date(job.started_at)) / 60000));
      } catch {
        if (run.run_started_at) minutos += Math.max(1, Math.ceil((new Date(run.updated_at) - new Date(run.run_started_at)) / 60000));
      }
    }
    if (r.workflow_runs.length < 100) break;
    pagina++;
  }
  return { estimados: minutos, ejecuciones, limite, mes: HOY.slice(0, 7), detener: minutos >= limite,
    nota: 'Minutos de este repositorio. La cuota gratuita (2000 min/mes en GitHub Free) es común a todos los repositorios privados de la cuenta.' };
}

if (opt('solo-cuota', false)) {
  try {
    const c = await cuota();
    console.log(`Cuota de GitHub Actions: ${c.estimados ?? '?'} minutos estimados este mes (límite prudente ${c.limite}).`);
    await salida('detener', c.detener ? 'true' : 'false');
    await salida('minutos', c.estimados ?? '');
    await escribir(path.join(VIG, 'cuota.json'), { ...c, comprobado: AHORA.toISOString() });
  } catch (e) { console.error('No se pudo medir la cuota: ' + e.message); await salida('detener', 'false'); }
  process.exit(0);
}

/* ---------- estado ---------- */
const estado = await leer(path.join(VIG, 'estado.json'), { version: 1, creado: AHORA.toISOString(), ultima_ok: null, marca: null, claves: {}, urls: {}, documentos: {} });
estado.reintentar ||= {};                                            // ediciones que no se pudieron leer: se reintentan
const avisos = [];                                                   // fallos pasajeros: se registran, no se notifican
const latidoPrevio = await leer(path.join(VIG, 'latido.json'), {});
const horas = estado.ultima_ok ? (AHORA - new Date(estado.ultima_ok)) / 36e5 : null;
const recuperacion = horas !== null && horas > 36;
/* «marca»: lastmod más reciente ya procesado. Se revisan 2 días antes por margen; lo ya visto se descarta por URL y lastmod. */
const base = opt('desde', null) || (estado.marca ? new Date(new Date(estado.marca) - 2 * 864e5).toISOString().slice(0, 10)
  : new Date(AHORA - 3 * 864e5).toISOString().slice(0, 10));

/* ---------- catálogo ---------- */
const verif = await leer(path.join(PUBLICO, 'biblioteca/verificacion.json'), { normas: [], tratados: [] });
const catalogo = await leer(path.join(PUBLICO, 'biblioteca/catalogo.json'), { normas: [] });
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const normas = verif.normas.filter(n => n.patrones?.length).map(n => ({ id: n.id, titulo: n.titulo, re: n.patrones.map(p => new RegExp(esc(N(p)).replace(/ /g, '[\\s/]*'))) }));
const titulos = [...catalogo.normas.map(n => N(n.title)), ...verif.normas.map(n => N(n.titulo)), ...(verif.tratados || []).map(t => N(t.titulo || t.title || ''))].filter(Boolean);
const enCatalogo = t => { const x = N(t).replace(/\s*\(.*?\)\s*/g, ' ').trim(); return titulos.some(c => c.length > 12 && (x.includes(c.replace(/\s*\(.*?\)\s*/g, ' ').trim()) || c.includes(x))); };

function tipoEdicion(titulo, url) {
  const t = N(titulo + ' ' + url.replace(/-/g, ' '));
  if (/EDICION CONSTITUCIONAL/.test(t)) return 'E.C.';
  if (/EDICION ESPECIAL/.test(t)) return 'E';
  if (/EDICION JURIDICA/.test(t)) return 'EJ';
  const m = /(SEGUNDO|TERCER|CUARTO|QUINTO|SEXTO|SEPTIMO|OCTAVO|NOVENO|DECIMO)?\s*SUPLEMENTO/.exec(t);
  if (m) return m[1] ? ({ SEGUNDO: 2, TERCER: 3, CUARTO: 4, QUINTO: 5, SEXTO: 6, SEPTIMO: 7, OCTAVO: 8, NOVENO: 9, DECIMO: 10 }[m[1]] + 'S') : 'S';
  return '';
}

function edicion(url, html, lastmod) {
  const titulo = texto((/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html) || [])[1] || '');
  const fecha = fechaRO((/class="published">([^<]+)</.exec(html) || [])[1]);
  const cuerpo = /<div class="et_pb_post_content[^"]*">([\s\S]*?)<\/div>\s*<\/div>/.exec(html) || /<div class="entry-content[^"]*">([\s\S]*?)<\/div>/.exec(html);
  const sumario = cuerpo ? texto(cuerpo[1]) : '';
  return { url, lastmod, titulo, fecha, tipo: tipoEdicion(titulo, url), numero: (/No\.?\s*(\d+)/i.exec(titulo) || [])[1] || '', sumario };
}

/* ---------- análisis de un sumario: siempre indicios, nunca verificaciones ---------- */
const RX_LEY = /\b((?:LEY ORGANICA|LEY|CODIGO(?: ORGANICO)?)(?: (?:REFORMATORIA|INTERPRETATIVA|DEROGATORIA|ORGANICA|DE|DEL|PARA|SOBRE|QUE|A LA|AL|LA|EL|LOS|LAS|Y|E|EN|CON|POR|[A-Z0-9,]+)){2,40})/g;
function analizar(e) {
  const s = N(e.sumario + ' / ' + e.titulo);
  const items = s.split(' / ').map(x => x.replace(/[….]{2,}.*$/, '').replace(/\s+\d+\s*$/, '').trim()).filter(Boolean);
  const out = [];
  /* proyectos, ordenanzas y actos de gobiernos locales no reforman normas nacionales: se registran solo como mención */
  const local = x => /PROYECTO|ORDENANZA|^CANTON|GOBIERNO AUTONOMO|MUNICIPAL|PARROQUIAL|CONCEJO/.test(x);
  for (const n of normas) if (n.re.some(r => r.test(s))) {
    const item = items.find(x => n.re.some(r => r.test(x))) || '';
    const clase = local(item) ? 'mencion' : /DEROGA/.test(item) ? 'derogacion' : /INCONSTITUCIONAL|SENTENCIA|DICTAMEN/.test(item) || e.tipo === 'E.C.' ? 'sentencia'
      : /REFORMA|ENMIENDA|SUSTITU|AGREGA|INTERPRETA/.test(item) ? 'reforma' : 'mencion';
    out.push({ clase, norma: n.id, titulo: n.titulo, extracto: item.slice(0, 400) });
  }
  const asamblea = /ASAMBLEA NACIONAL/.test(s);
  for (const x of items) {
    if (/RATIFIC/.test(x) && /(CONVENIO|CONVENCION|TRATADO|PROTOCOLO|ACUERDO)/.test(x) && !enCatalogo(x)) out.push({ clase: 'tratado', norma: null, extracto: x.slice(0, 400) });
    if (/INCONSTITUCIONAL/.test(x) && !out.some(o => o.extracto === x.slice(0, 400)))      // una demanda desestimada no cambia ninguna norma
      out.push({ clase: /DESESTIM|NIEGA|INADMI|RECHAZ|ARCHIV/.test(x) && !/ACEPTA|DECLARA(SE)? LA INCONSTITUCIONALIDAD/.test(x) ? 'sentencia_desestimatoria' : 'sentencia', norma: null, extracto: x.slice(0, 400) });
    if (!asamblea || local(x)) continue;
    for (const m of x.matchAll(RX_LEY)) {
      const t = m[1].replace(/\s+(Y|E|DE|DEL|LA|EL)$/, '').trim();
      if (t.split(' ').length < 4 || out.some(o => o.extracto.includes(t))) continue;
      const objetivo = (/REFORMATORIA (?:A |DE )?(?:LA |EL |LOS |LAS )?(.+)$/.exec(t) || [])[1];
      if (objetivo && enCatalogo(objetivo)) out.push({ clase: 'reforma', norma: null, extracto: t, nota: 'reforma de una norma del catálogo (identificar cuál)' });
      else if (!enCatalogo(t)) out.push({ clase: objetivo ? 'reforma_no_catalogada' : 'nueva_norma', norma: null, extracto: t });
    }
  }
  return out;
}
const RELEVANTE = new Set(['reforma', 'derogacion', 'sentencia', 'nueva_norma', 'reforma_no_catalogada', 'tratado', 'documento_modificado', 'edicion_modificada']);

/* ---------- ejecución ---------- */
const nuevas = [], propuestas = [];
let revisadas = 0, duplicadas = 0, pendientesProximo = 0;
const t0 = Date.now();
try {
  if (!opt('sin-red', false)) {
    const indice = await get(RO + 'wp-sitemap.xml');
    const mapas = [...indice.matchAll(/<loc>([^<]*wp-sitemap-posts-post-\d+\.xml)<\/loc>/g)].map(m => m[1]);
    if (!mapas.length) throw new Error('El índice del Registro Oficial no lista mapas de ediciones (¿cambió el portal?)');
    const cand = [];
    for (const m of mapas) for (const x of (await get(m)).matchAll(/<loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)) {
      const lm = x[2] || '';
      if ((lm.slice(0, 10) >= base || estado.reintentar[x[1]]) && estado.urls[x[1]] !== lm) cand.push({ url: x[1], lastmod: lm });
    }
    cand.sort((a, b) => a.lastmod.localeCompare(b.lastmod));             // lo más antiguo primero: así se recupera en orden
    const lote = cand.slice(0, MAX); pendientesProximo = cand.length - lote.length;
    let i = 0;
    const leidas = [];
    await Promise.all(Array.from({ length: PARALELO }, async () => {
      while (i < lote.length) {
        const c = lote[i++];
        try { leidas.push(edicion(c.url, await get(c.url), c.lastmod)); delete estado.reintentar[c.url]; }
        catch (e) {
          const r = estado.reintentar[c.url] = { lastmod: c.lastmod, intentos: (estado.reintentar[c.url]?.intentos || 0) + 1, error: e.message };
          if (r.intentos >= 3) errores.push(`edición no disponible tras ${r.intentos} intentos: ${e.message}`);
          else avisos.push(`edición no disponible (se reintentará): ${e.message}`);
          if (r.intentos >= 10) delete estado.reintentar[c.url];      // tras diez intentos se abandona (queda en el historial)
        }
      }
    }));
    leidas.sort((a, b) => a.lastmod.localeCompare(b.lastmod));
    for (const e of leidas) {
      revisadas++;
      const previa = estado.urls[e.url] !== undefined;
      /* una edición antigua cuya página se retocó en el portal: se registra, pero solo genera propuestas si ya se conocía
         y su sumario cambió (las demás no son novedades normativas) */
      const antigua = e.fecha && e.fecha < new Date(new Date(base) - 30 * 864e5).toISOString().slice(0, 10);
      const clave = `${e.tipo}|${e.numero}|${e.fecha}`;
      const h = huella(e.sumario);
      const reg = { url: e.url, lastmod: e.lastmod, tipo: e.tipo, numero: e.numero, fecha: e.fecha, titulo: e.titulo, sumario_sha256: h, procesado: AHORA.toISOString() };
      const otra = estado.claves[clave];
      estado.urls[e.url] = e.lastmod;
      if (estado.marca === null || e.lastmod > estado.marca) estado.marca = e.lastmod;
      if (otra && otra.url !== e.url) { duplicadas++; reg.duplicado_de = otra.url; nuevas.push(reg); continue; }
      if (otra && otra.sumario_sha256 === h) { reg.sin_cambios = true; nuevas.push(reg); continue; }  // solo cambió la fecha de modificación
      const hall = antigua ? [] : analizar(e);
      if (antigua) reg.antigua = true;
      if (otra && otra.sumario_sha256 !== h) hall.push({ clase: 'edicion_modificada', norma: null, extracto: 'El sumario de esta edición cambió desde la última revisión.' });
      estado.claves[clave] = { url: e.url, sumario_sha256: h };
      reg.hallazgos = hall;
      nuevas.push(reg);
      for (const x of hall) propuestas.push({ ...x, edicion: { url: e.url, titulo: e.titulo, fecha: e.fecha, tipo: e.tipo, numero: e.numero }, previa });
    }
  }
  /* documentos oficiales registrados: una vez por semana (lunes) o a pedido */
  if (opt('documentos', false) || AHORA.getUTCDay() === 1) {
    const cat = await leer(path.join(INTERNO, 'oficiales/catalogo.json'), { documentos: [] });
    for (const d of cat.documentos.filter(d => d.url && d.sha256)) {
      try {
        const b = await get(d.url, { binario: true });
        const h = createHash('sha256').update(b).digest('hex');
        estado.documentos[d.url] = { sha256: h, revisado: HOY, fallos: 0 };
        const ref = d.sha256_pdf || d.sha256;   // PDF demasiado grande guardado como texto: se compara el sha256 del PDF
        if (h !== ref) propuestas.push({ clase: 'documento_modificado', norma: d.norma || null, extracto: `${d.archivo}: el documento oficial cambió (sha256 ${h.slice(0, 16)}…, registrado ${ref.slice(0, 16)}…). Revisar antes de volver a cotejar.`, edicion: { url: d.url } });
      } catch (e) {
        const f = estado.documentos[d.url] = { ...(estado.documentos[d.url] || {}), revisado: HOY, fallos: (estado.documentos[d.url]?.fallos || 0) + 1 };
        (f.fallos >= 2 ? errores : avisos).push('documento oficial no disponible: ' + e.message);
      }
    }
  }
} catch (e) { avisos.push(e.message); }
/* si el portal no responde en dos ejecuciones seguidas (la principal y la de respaldo), es un error relevante */
const fallos = revisadas === 0 && avisos.length ? (latidoPrevio.fallos_consecutivos || 0) + 1 : 0;
if (fallos >= 2) errores.push(...avisos.splice(0).map(a => `${a} (${fallos} ejecuciones seguidas)`));

/* ---------- propuestas: sin duplicados ---------- */
const dirP = path.join(VIG, 'propuestas', HOY.slice(0, 4));
const indiceP = await leer(path.join(VIG, 'propuestas', 'indice.json'), { nota: 'Propuestas de actualización generadas por la vigilancia. Solo una persona las acepta o descarta (panel local).', propuestas: {} });
const creadas = [];
for (const p of propuestas) {
  const k = huella(`${p.clase}|${p.norma || ''}|${p.edicion.url}|${p.extracto}`).slice(0, 16);
  if (indiceP.propuestas[k]) continue;
  const id = `${HOY}-${k}`;
  const prop = { id, creada: AHORA.toISOString(), estado: RELEVANTE.has(p.clase) ? 'pendiente' : 'informativa', ...p,
    advertencia: 'Indicio obtenido del sumario oficial: no verifica el contenido. Abrir la edición y comprobar el texto antes de cambiar nada.' };
  delete prop.previa;
  await escribir(path.join(dirP, `${id}.json`), prop);
  indiceP.propuestas[k] = { id, archivo: `${HOY.slice(0, 4)}/${id}.json`, clase: p.clase, norma: p.norma, estado: prop.estado, fecha: HOY };
  creadas.push(prop);
}
await escribir(path.join(VIG, 'propuestas', 'indice.json'), indiceP);

/* ---------- historial, estado, latido e informe ---------- */
if (nuevas.length) {
  const f = path.join(VIG, 'historial', `${HOY.slice(0, 7)}.jsonl`);
  await mkdir(path.dirname(f), { recursive: true });
  await appendFile(f, nuevas.map(x => JSON.stringify(x)).join('\n') + '\n');
}
const ok = (errores.length === 0 && fallos === 0) || revisadas > 0;
if (ok && !opt('sin-red', false)) estado.ultima_ok = AHORA.toISOString();
estado.ultima_ejecucion = AHORA.toISOString();
await escribir(path.join(VIG, 'estado.json'), estado);
const relevantes = creadas.filter(p => p.estado === 'pendiente');
const latido = { ultima_ejecucion: AHORA.toISOString(), ultima_ok: estado.ultima_ok, duracion_s: Math.round((Date.now() - t0) / 1000), desde: base,
  revisadas, duplicadas, pendientes_proxima_ejecucion: pendientesProximo, reintentos: Object.keys(estado.reintentar).length,
  propuestas_nuevas: creadas.length, relevantes: relevantes.length, errores, avisos, fallos_consecutivos: fallos,
  recuperacion: recuperacion ? `Recuperación tras ${Math.round(horas)} horas sin ejecución correcta` : null,
  ejecuciones: (latidoPrevio.ejecuciones || 0) + 1, entorno: process.env.GITHUB_ACTIONS ? 'GitHub Actions' : 'local' };
await escribir(path.join(VIG, 'latido.json'), latido);

const NOMBRE = { reforma: 'Posibles reformas', derogacion: 'Posibles derogaciones', sentencia: 'Sentencias o dictámenes constitucionales',
  nueva_norma: 'Leyes o códigos nuevos que no están en el catálogo', reforma_no_catalogada: 'Reformas de normas que no están en el catálogo',
  tratado: 'Tratados o convenios ratificados', documento_modificado: 'Documentos oficiales modificados', edicion_modificada: 'Ediciones cuyo sumario cambió' };
const L = [`# Vigilancia normativa · ${HOY}`, '', `Ediciones revisadas: ${revisadas} (desde ${base})${duplicadas ? ` · duplicadas descartadas: ${duplicadas}` : ''}${pendientesProximo ? ` · quedan ${pendientesProximo} para la próxima ejecución` : ''}.`];
if (latido.recuperacion) L.push('', `**${latido.recuperacion}.** Se procesaron las ediciones omitidas.`);
for (const [clase, nombre] of Object.entries(NOMBRE)) {
  const ps = relevantes.filter(p => p.clase === clase); if (!ps.length) continue;
  L.push('', `## ${nombre}`, '');
  for (const p of ps) L.push(`- ${p.edicion.fecha || ''} · [${p.edicion.titulo || p.edicion.url}](${p.edicion.url})${p.norma ? ` · **${p.norma}** ${p.titulo || ''}` : ''} — ${p.extracto}`);
}
if (errores.length) L.push('', '## Errores', '', ...errores.slice(0, 30).map(e => `- ${e}`));
if (avisos.length) L.push('', '## Avisos (se reintentará automáticamente)', '', ...avisos.slice(0, 30).map(e => `- ${e}`));
L.push('', 'Cada propuesta es un indicio tomado del sumario oficial: se revisa y se acepta o descarta en el panel local. Nada se publica sin aprobación humana.');
await writeFile(path.join(VIG, 'informe-ultimo.md'), L.join('\n') + '\n');
await salida('novedades', String(relevantes.length));
await salida('errores', String(errores.length));
await salida('recuperacion', latido.recuperacion ? 'true' : 'false');
console.log(`Vigilancia ${HOY}: ${revisadas} ediciones revisadas desde ${base}; ${creadas.length} propuestas nuevas (${relevantes.length} relevantes); ${errores.length} errores; ${avisos.length} avisos.`);
process.exit(ok ? 0 : 1);

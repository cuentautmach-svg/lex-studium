/* Comprobación antes de publicar las compilaciones de Lex Studium (npm run test:compilaciones).

   Para cada biblioteca/compilaciones/<id>/ comprueba:
     · solo versiones APROBADAS por la revisión jurídica (revisor y fecha); los borradores van a lex-studium-interno;
     · archivos completos (texto, fuentes, historial, informe, PDF de la versión vigente) e historial coherente
       (versiones crecientes, cada versión anterior conservada en v/<n>.json);
     · texto: identificadores únicos y válidos; en cada parte, las cinco dimensiones (texto, reformas, vigencia,
       derogación, jurisprudencia) con valores conocidos; ningún conflicto sin resolver; lo «comprobado» solo con
       revisión jurídica registrada (revisor y fecha); aviso «no oficial» y nada de la advertencia de borrador;
     · literalidad: las partes que declaran texto «oficial» coinciden con el texto oficial del repositorio cuando lo hay
       (biblioteca/textos/<id>.json) y el facsímil original enlazado conserva el sha256 registrado;
     · ninguna huella de aportaciones editoriales (scripts/compilacion/huellas.json) en el texto ni en sus versiones;
     · el PDF lleva en cada página «Compilación no oficial · No sustituye al Registro Oficial» (si hay pdftotext);
   y en todo el repositorio (archivos versionados y nuevos no ignorados):
     · ningún PDF fuera de biblioteca/originales y de los PDF propios de las compilaciones;
     · ningún archivo con el nombre o el sha256 de una fuente de consulta privada, ni con sus huellas de texto. */
import { readFile, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const COMP = path.join(RAIZ, 'biblioteca/compilaciones');
const H = JSON.parse(await readFile(path.join(RAIZ, 'scripts/compilacion/huellas.json'), 'utf8'));
const rx = s => { const i = s.startsWith('(?i)'); return new RegExp(i ? s.slice(4) : s, i ? 'i' : ''); };
const HUELLAS = H.texto.map(h => [h.id, new RegExp(h.re, h.i ? 'i' : '')]);
const NOMBRES = H.archivos_prohibidos.patrones_nombre.map(rx);
const BINARIO = H.archivos_prohibidos.texto_binario;
/* «rp24-…»: disposiciones de una reforma parcial, en sección aparte (decisión editorial aprobada para la Constitución v2) */
const PID = /^(rp\d{2}-)?((art|rt|d[dfgrt]\d{0,2})-\d{1,4}(-[a-z0-9]{1,8}){0,3}|d[dfgrt]\d{0,2}|preambulo|cierre)$/;
/* mismo modelo que scripts/compilacion/modelo.py */
const DIM = { texto: ['original_comprobado', 'reformado_coincide', 'reformado_comprobado', 'pendiente', 'en_conflicto'],
  reformas: ['sin_reformas_registradas', 'por_cotejar', 'coinciden_fuentes', 'comprobadas'], vigencia: ['no_comprobada', 'comprobada'],
  derogacion: ['sin_indicios', 'posible', 'comprobada', 'descartada'], jurisprudencia: ['sin_indicios', 'posible_afectacion', 'afectacion_comprobada', 'descartada'] };
const SOLO_REVISION = new Set(['texto:reformado_comprobado', 'reformas:comprobadas', 'vigencia:comprobada', 'derogacion:comprobada', 'derogacion:descartada',
  'jurisprudencia:afectacion_comprobada', 'jurisprudencia:descartada']);
const EVIDENCIA = new Set(['no_hallada', 'edicion_localizada', 'sumario_menciona', 'texto_obtenido', 'cotejada', 'cotejada_ocr', 'sin_verificar']);
const BORRADOR = /BORRADOR DE COMPILACI[ÓO]N|NO DIFUNDIR/i;
const LEYENDA = 'Compilación no oficial · No sustituye al Registro Oficial';
const errores = [], avisos = [];
const mal = (n, m) => errores.push(`${n}: ${m}`);
const leer = async r => JSON.parse(await readFile(r, 'utf8'));
const sha = async r => createHash('sha256').update(await readFile(r)).digest('hex');
const hay = cmd => { try { execFileSync(cmd, ['-v'], { stdio: 'ignore' }); return true; } catch (e) { return e.code !== 'ENOENT'; } };
const PDFTOTEXT = hay('pdftotext');

function huellas(n, partes, donde) {
  for (const p of partes) for (const t of [p.tit, p.nombre, ...(p.p || [])]) {
    if (!t) continue;
    for (const [id, r] of HUELLAS) if (r.test(t)) mal(n, `${donde} ${p.id}: huella editorial «${id}» en «${t.slice(0, 80)}»`);
  }
}

const normas = existsSync(COMP) ? (await readdir(COMP, { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name) : [];
const consultas = new Set();
for (const n of normas) {
  const D = path.join(COMP, n);
  const falta = ['texto.json', 'fuentes.json', 'historial.json', 'informe.json'].filter(f => !existsSync(path.join(D, f)));
  if (falta.length) { mal(n, `faltan ${falta.join(', ')}`); continue; }
  const T = await leer(path.join(D, 'texto.json')), F = await leer(path.join(D, 'fuentes.json'));
  const Hs = await leer(path.join(D, 'historial.json')), I = await leer(path.join(D, 'informe.json'));
  if (F.consulta?.sha256) consultas.add(F.consulta.sha256);
  // historial y versiones
  const vs = Hs.versiones || [];
  vs.forEach((v, i) => { if (!(v.version > (vs[i - 1]?.version || 0))) mal(n, `historial: versión ${v.version} fuera de serie`); });
  const ult = vs.find(v => v.version === (Hs.vigente ?? vs.at(-1)?.version));   /* la versión en uso (puede ser una restaurada) */
  if (!ult || ult.version !== T.version || T.compilacion?.version !== T.version) mal(n, 'historial: la versión vigente no coincide con texto.json');
  for (const v of vs.filter(v => v !== ult)) {
    const r = path.join(D, v.archivo || `v/${v.version}.json`);
    if (!existsSync(r)) mal(n, `historial: falta la versión anterior ${v.version} (${v.archivo})`);
    else huellas(n, (await leer(r)).partes || [], `versión ${v.version}`);
  }
  // fuente y avisos
  const f = T.fuente || {};
  if (f.tipo !== 'compilacion') mal(n, 'fuente.tipo debe ser «compilacion»');
  if (!/no oficial/i.test(f.aviso_titulo || '') || !/No sustituye al Registro Oficial/.test(f.aviso || '')) mal(n, 'falta el aviso de compilación no oficial');
  if (BORRADOR.test(JSON.stringify(f) + JSON.stringify(T.compilacion || {}))) mal(n, 'lleva la advertencia de borrador: no puede publicarse');
  /* en el repositorio público solo puede estar una versión aprobada por la revisión jurídica; los borradores van a lex-studium-interno */
  if (T.compilacion?.estado_revision !== 'aprobada' || !T.compilacion?.revisado_por || !T.compilacion?.aprobado_el || !ult?.revisado_por || !ult?.aprobado_el)
    mal(n, 'borrador sin aprobación jurídica registrada (revisor y fecha): no puede estar en el repositorio público');
  if ((I.pendientes || []).length !== T.compilacion?.pendientes) mal(n, 'el número de pendientes del texto no coincide con el informe');
  // partes
  const ids = new Set();
  let oficial = null;
  if (existsSync(path.join(RAIZ, 'biblioteca/textos', `${n}.json`)) && /^n\d+$/.test(n)) {
    const o = await leer(path.join(RAIZ, 'biblioteca/textos', `${n}.json`));
    oficial = Object.fromEntries(o.partes.filter(p => p.tipo === 'art').map(p => [p.id, p]));
  }
  for (const p of T.partes) {
    if (ids.has(p.id)) mal(n, `identificador repetido ${p.id}`); ids.add(p.id);
    if (p.tipo === 'h') { if (!p.rotulo) mal(n, `${p.id}: encabezado sin rótulo`); continue; }
    if (!PID.test(p.id)) mal(n, `${p.id}: identificador no válido`);
    const d = p.d || {};
    for (const [k, vals] of Object.entries(DIM)) {
      if (!vals.includes(d[k])) mal(n, `${p.id}: dimensión ${k} desconocida «${d[k]}»`);
      else if (SOLO_REVISION.has(`${k}:${d[k]}`) && !(p.rev?.por && /^\d{4}-\d{2}-\d{2}$/.test(p.rev?.fecha || ''))) mal(n, `${p.id}: ${k}=${d[k]} sin revisión jurídica registrada`);
    }
    if (d.texto === 'en_conflicto' || p.alt) mal(n, `${p.id}: conflicto de texto sin resolver`);
    if (d.vigencia === 'comprobada' && !/^\d{4}-\d{2}-\d{2}$/.test(T.compilacion?.vigencia_corte || '')) mal(n, `${p.id}: vigencia comprobada sin fecha de corte`);
    if (!['oficial', 'consulta', 'revisado'].includes(p.tx)) mal(n, `${p.id}: origen del texto desconocido`);
    if (p.tx === 'revisado' && !(p.rev?.por && p.rev?.fuente)) mal(n, `${p.id}: texto revisado sin revisión registrada (revisor y fuente)`);
    if (!Array.isArray(p.p) || p.p.some(x => typeof x !== 'string' || !x.trim())) mal(n, `${p.id}: párrafos no válidos`);
    if (!p.p?.length && !['posible', 'comprobada'].includes(d.derogacion)) mal(n, `${p.id}: sin texto`);
    if (d.texto === 'original_comprobado' && p.tx !== 'oficial') mal(n, `${p.id}: «original_comprobado» sin texto oficial`);
    for (const r of p.rf || []) if (!EVIDENCIA.has(r.e)) mal(n, `${p.id}: evidencia de reforma desconocida «${r.e}»`);
    if (oficial && p.tx === 'oficial') {
      const o = oficial[p.id];
      /* El texto oficial puede apartarse de la edición de biblioteca/textos solo si es texto reformado o si el propio artículo documenta
         la diferencia (lectura del Registro Oficial, errata aprobada): nunca un cambio silencioso. */
      const igual = o && JSON.stringify(o.p) === JSON.stringify(p.p) && (o.tit || '') === (p.tit || '');
      const documentada = /^reformado_/.test(d.texto) || [...(p.av || []), p.nl || ''].some(x => /Registro Oficial/.test(x));
      if (!igual && !documentada) mal(n, `${p.id}: el texto «oficial» no coincide literalmente con biblioteca/textos/${n}.json y no documenta la diferencia`);
    }
  }
  huellas(n, T.partes, 'texto');
  if (T.partes.filter(p => p.tipo === 'art').length === 0) mal(n, 'sin artículos');
  // original oficial enlazado
  if (f.original) {
    const r = path.join(RAIZ, f.original);
    const reg = (F.fuentes_oficiales || []).find(x => x.id === 'original');
    if (!existsSync(r)) mal(n, `falta el original ${f.original}`);
    else if (reg?.sha256 && reg.formato !== 'lector' && await sha(r) !== reg.sha256) mal(n, `${f.original} no conserva el sha256 registrado`);
  }
  // PDF propio
  const pdf = path.join(RAIZ, f.pdf || '');
  if (!f.pdf || !existsSync(pdf)) mal(n, `falta el PDF ${f.pdf}`);
  else if (path.basename(pdf) !== ult?.pdf) mal(n, 'el PDF no corresponde a la versión vigente');
  else if (PDFTOTEXT) {
    let txt = '';
    try { txt = execFileSync('pdftotext', ['-layout', pdf, '-'], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).toString(); }
    catch { mal(n, 'PDF ilegible'); }
    const paginas = txt.split('\f').filter(x => x.trim());
    const sin = paginas.map((x, i) => x.includes(LEYENDA) ? 0 : i + 1).filter(Boolean);
    if (sin.length) mal(n, `PDF: ${sin.length} páginas sin la leyenda de compilación no oficial (p. ej. ${sin.slice(0, 5)})`);
    if (!/Compilación no oficial de Lex Studium/i.test(paginas[0] || '')) mal(n, 'PDF: la portada no se identifica como compilación no oficial');
    for (const b of BINARIO) if (txt.includes(b)) mal(n, `PDF: contiene «${b}»`);
    if (BORRADOR.test(txt)) mal(n, 'PDF: lleva la advertencia de borrador');
  }
  const otros = (await readdir(D)).filter(x => x.endsWith('.pdf') && x !== ult?.pdf);
  if (otros.length) mal(n, `PDF sobrantes: ${otros.join(', ')}`);
  const resumen = Object.entries(T.compilacion?.resumen?.texto || {}).map(([k, v]) => `${k} ${v}`).join(', ');
  console.log(`${n} · versión ${T.version} · texto: ${resumen} · ${T.compilacion?.pendientes} pendientes · aprobada por ${T.compilacion?.revisado_por} el ${T.compilacion?.aprobado_el}`);
}

/* privacidad del repositorio: archivos versionados y nuevos (no ignorados) */
const lista = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: RAIZ }).toString().split('\0').filter(Boolean);
for (const rel of lista) {
  const r = path.join(RAIZ, rel);
  if (!existsSync(r)) continue;
  if (NOMBRES.some(x => x.test(path.basename(rel)))) mal('repositorio', `${rel}: nombre de un documento de consulta privado`);
  if (/^docs\/compilaciones\//.test(rel) && rel !== 'docs/compilaciones/sistema.md') mal('repositorio', `${rel}: informe de un borrador (va al repositorio privado)`);
  if (/\.pdf$/i.test(rel)) {
    if (!/^biblioteca\/originales\/n\d{1,3}\.pdf$/.test(rel) && !/^biblioteca\/compilaciones\/([a-z0-9-]+)\/\1-lex-v\d+\.pdf$/.test(rel)) mal('repositorio', `${rel}: PDF fuera de los lugares permitidos`);
    if (consultas.has(await sha(r))) mal('repositorio', `${rel}: es una fuente de consulta privada`);
    if (PDFTOTEXT && !rel.startsWith('biblioteca/compilaciones/')) {
      let t = '';
      try { t = execFileSync('pdftotext', [r, '-'], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).toString(); }
      catch { mal('repositorio', `${rel}: PDF ilegible, no se pudo revisar su texto`); }
      for (const b of BINARIO) if (t.includes(b)) mal('repositorio', `${rel}: contiene «${b}»`);
    }
  } else if ((await stat(r)).size < 5e6 && /^(biblioteca\/compilaciones|docs\/compilaciones)\//.test(rel)) {
    const t = await readFile(r, 'utf8');
    for (const b of BINARIO) if (t.includes(b)) mal('repositorio', `${rel}: contiene «${b}»`);
  }
}
/* sin conexión: cada módulo que la biblioteca y el lector importan al abrir debe estar en la lista esencial del trabajador de
   servicio; si falta uno, sin red no abre nada (las importaciones diferidas, como el globo o el visor, se guardan al usarlas) */
{
  const sw = await readFile(path.join(RAIZ, 'sw.js'), 'utf8');
  const lista = (sw.match(/const ESENCIAL = \[([\s\S]*?)\];/) || [, ''])[1];
  const esencial = new Set([...lista.matchAll(/'([^']+)'/g)].map(m => m[1]));
  const vistos = new Set(), pendientes = ['js/biblioteca.js', 'js/lector.js'];
  while (pendientes.length) {
    const rel = pendientes.pop(); if (vistos.has(rel)) continue; vistos.add(rel);
    if (!esencial.has(rel)) mal('sin conexión', `${rel} se importa al abrir y no está en la lista esencial de sw.js`);
    const src = await readFile(path.join(RAIZ, rel), 'utf8').catch(() => { mal('sin conexión', `${rel} no existe`); return ''; });
    for (const m of src.matchAll(/^\s*(?:import|export)\s[^'"()]*?from\s*['"](\.{1,2}\/[^'"]+)['"]/gm))
      pendientes.push(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
  }
  if (vistos.size < 4) mal('sin conexión', 'no se pudieron leer las importaciones de la biblioteca y el lector');
}
if (!PDFTOTEXT) avisos.push('pdftotext no está disponible: no se comprobó la leyenda de cada página del PDF ni el texto de los PDF versionados');
avisos.forEach(a => console.warn('Aviso: ' + a));
if (errores.length) { console.error(`\n${errores.length} problemas:\n  · ${errores.join('\n  · ')}`); process.exit(1); }
console.log(`\nCompilaciones comprobadas: ${normas.length}. Archivos del repositorio revisados: ${lista.length}. Sin problemas de integridad ni de privacidad.`);

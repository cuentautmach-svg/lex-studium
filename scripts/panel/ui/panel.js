/* Panel de administración local de Lex Studium. Sin dependencias ni recursos externos.
   Todo dato se inserta como texto (textContent), nunca como HTML. */
'use strict';
const CSRF = document.querySelector('meta[name="csrf"]').content;
const V = document.getElementById('vista');
const S = { vista: 'inicio', norma: null, filtro: 'conflictos', parte: null, estadoP: 'pendiente', prefill: null };

/* ---------- utilidades ---------- */
function h(tag, attrs, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of hijos.flat(Infinity)) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
async function pedir(url, opciones) {
  const r = await fetch(url, { credentials: 'same-origin', ...opciones });
  let j; try { j = await r.json(); } catch { j = { error: r.status === 401 ? 'La sesión expiró: vuelva a abrir el panel con el enlace de la consola.' : 'Respuesta no válida (' + r.status + ')' }; }
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
const get = url => pedir(url);
const post = (url, body) => pedir(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lex-CSRF': CSRF }, body: JSON.stringify(body) });
function avisar(texto, tipo = 'ok') {
  const m = document.getElementById('mensaje');
  m.textContent = texto; m.className = 'mensaje ' + tipo; m.hidden = false;
  if (tipo === 'ok') setTimeout(() => { if (m.textContent === texto) m.hidden = true; }, 9000);
  m.scrollIntoView({ block: 'nearest' });
}
async function accion(boton, fn, despues) {
  const b = boton; if (b) b.disabled = true;
  try { const r = await fn(); if (r && r.mensaje) avisar(r.mensaje); if (despues) await despues(r); return r; }
  catch (e) { avisar(e.message, 'error'); }
  finally { if (b) b.disabled = false; }
}
const limpio = (...a) => a.flat(Infinity).filter(x => x != null && x !== false);
const q = o => '?' + new URLSearchParams(o).toString();
const fecha = s => s ? String(s).replace('T', ' ').slice(0, 16) : '—';
const externo = (url, texto) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, texto || url);

const CLASE_P = { reforma: 'Posible reforma', derogacion: 'Posible derogación', sentencia: 'Sentencia o dictamen constitucional',
  sentencia_desestimatoria: 'Sentencia desestimatoria', nueva_norma: 'Ley o código nuevo (no catalogado)', reforma_no_catalogada: 'Reforma de una norma no catalogada',
  tratado: 'Tratado o convenio', documento_modificado: 'Documento oficial modificado', edicion_modificada: 'Sumario de edición modificado', mencion: 'Mención' };
const ESTADO_P = { pendiente: 'Pendiente', en_estudio: 'En estudio', aceptada: 'Aceptada', descartada: 'Descartada', informativa: 'Informativa', todas: 'Todas' };
const DIM_N = { texto: 'Texto', reformas: 'Reformas', vigencia: 'Vigencia', derogacion: 'Derogación', jurisprudencia: 'Jurisprudencia' };
const VAL_N = { original_comprobado: 'Original comprobado', reformado_coincide: 'Reformado: coincide con las fuentes', reformado_comprobado: 'Reformado comprobado',
  pendiente: 'Pendiente', en_conflicto: 'En conflicto', sin_reformas_registradas: 'Sin reformas registradas', por_cotejar: 'Por cotejar',
  coinciden_fuentes: 'Coinciden las fuentes', comprobadas: 'Comprobadas', no_comprobada: 'No comprobada', comprobada: 'Comprobada',
  sin_indicios: 'Sin indicios', posible: 'Posible', descartada: 'Descartada', posible_afectacion: 'Posible afectación', afectacion_comprobada: 'Afectación comprobada' };
function tono(dim, v) {
  if (dim === 'derogacion' && v === 'comprobada') return 'alerta';
  return { original_comprobado: 'ok', reformado_comprobado: 'ok', comprobadas: 'ok', comprobada: 'ok', reformado_coincide: 'info', coinciden_fuentes: 'info',
    en_conflicto: 'alerta', posible: 'aviso', posible_afectacion: 'aviso', afectacion_comprobada: 'alerta', pendiente: 'aviso', por_cotejar: 'aviso' }[v] || 'neutro';
}
const insignia = (dim, v) => h('span', { class: 'estado ' + tono(dim, v), title: DIM_N[dim] + ': ' + (VAL_N[v] || v) }, VAL_N[v] || v);

/* ---------- navegación ---------- */
const VISTAS = {};
function ir(vista, extra = {}) {
  Object.assign(S, { vista }, extra);
  location.hash = vista + (vista === 'normas' && S.norma ? ':' + S.norma : '');
  pintar();
}
async function pintar() {
  for (const b of document.querySelectorAll('.pestanas button')) {
    if (b.dataset.vista === S.vista) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  V.replaceChildren(h('p', { class: 'vacio' }, 'Cargando…'));
  try { V.replaceChildren(...limpio(await VISTAS[S.vista]())); }
  catch (e) { V.replaceChildren(h('div', { class: 'alerta-caja' }, e.message)); }
  V.focus({ preventScroll: true });
}
document.querySelector('.pestanas').addEventListener('click', e => { const b = e.target.closest('button'); if (b) ir(b.dataset.vista, b.dataset.vista === 'normas' ? { parte: null } : {}); });
document.getElementById('sincronizar').addEventListener('click', e =>
  accion(e.currentTarget, () => post('/api/sincronizar', { guardar: true }), r => { avisar(r.salida || 'Sincronizado.', r.ok ? 'ok' : 'error'); pintar(); }));

/* ---------- Inicio ---------- */
VISTAS.inicio = async () => {
  const r = await get('/api/resumen');
  document.getElementById('revisor').textContent = r.revisor ? 'Revisión: ' + r.revisor : 'Sin nombre de revisor (Configuración)';
  const v = r.vigilancia, pend = r.propuestas.pendiente || 0;
  const avisosGit = [];
  for (const [k, g] of Object.entries(r.git)) {
    const nombre = k === 'publico' ? 'público (sitio)' : 'privado (lex-studium-interno)';
    if (!g.ok) avisosGit.push(h('div', { class: 'alerta-caja' }, `Repositorio ${nombre}: no se pudo leer su estado.`));
    else if (g.cambios) avisosGit.push(h('div', { class: 'aviso-caja' }, `Repositorio ${nombre}: ${g.cambios} cambios sin enviar a GitHub (rama ${g.rama}). Pulse «Sincronizar con GitHub» para guardarlos.`));
  }
  return [
    h('h1', {}, 'Estado de Lex Studium'),
    !r.revisor && h('div', { class: 'aviso-caja' }, 'Escriba su nombre en «Configuración»: se registra como «revisado por» en cada decisión.'),
    ...avisosGit,
    h('div', { class: 'rejilla' },
      h('div', { class: 'tarjeta' }, h('h3', {}, 'Vigilancia normativa'), h('span', { class: 'estado ' + (v.nivel === 'ok' ? 'ok' : v.nivel === 'aviso' ? 'aviso' : v.nivel === 'alerta' ? 'alerta' : 'neutro') }, v.nivel === 'ok' ? 'Funciona' : v.nivel === 'aviso' ? 'Retraso' : v.nivel === 'alerta' ? 'Revisar' : 'Sin datos'),
        h('p', {}, v.texto), h('p', { class: 'ayuda' }, 'Última revisión correcta: ' + fecha(v.latido.ultima_ok)),
        h('button', { type: 'button', class: 'sec', onclick: () => ir('vigilancia') }, 'Ver vigilancia')),
      h('div', { class: 'tarjeta' }, h('h3', {}, 'Propuestas por revisar'), h('div', { class: 'cifra' }, pend),
        h('p', { class: 'ayuda' }, `En estudio: ${r.propuestas.en_estudio || 0} · aceptadas: ${r.propuestas.aceptada || 0} · informativas: ${r.propuestas.informativa || 0}`),
        h('button', { type: 'button', class: 'sec', onclick: () => ir('propuestas', { estadoP: 'pendiente' }) }, 'Revisar propuestas')),
      h('div', { class: 'tarjeta' }, h('h3', {}, 'Cuota gratuita de GitHub Actions'),
        h('div', { class: 'cifra' }, (v.cuota.estimados ?? '—') + ' min'),
        h('p', { class: 'ayuda' }, `Este mes (${v.cuota.mes || '—'}); límite prudente ${v.cuota.limite || 1500} de 2000 minutos gratuitos. Coste: 0 USD.`))),
    h('h2', {}, 'Normas compiladas'),
    tablaNormas(r.normas)];
};
function tablaNormas(normas) {
  return h('table', {}, h('thead', {}, h('tr', {}, ['Norma', 'Borrador', 'Texto de las partes', 'Aprobación', 'Publicada'].map(t => h('th', {}, t)))),
    h('tbody', {}, normas.map(n => {
      const t = (n.borrador && n.borrador.resumen && n.borrador.resumen.texto) || {};
      return h('tr', { class: 'clic', onclick: () => ir('normas', { norma: n.id, parte: null, filtro: 'conflictos' }) },
        h('td', {}, h('b', {}, n.id), ' ', n.titulo),
        h('td', {}, n.borrador ? `v${n.borrador.version} · ${n.borrador.fecha}` : 'Sin borrador'),
        h('td', {}, h('div', { class: 'chips' }, Object.entries(t).map(([k, c]) => h('span', { class: 'estado ' + tono('texto', k) }, `${VAL_N[k] || k}: ${c}`)))),
        h('td', {}, n.aprobacion ? `v${n.aprobacion.version} · ${n.aprobacion.revisado_por} · ${n.aprobacion.aprobado_el}` : 'No aprobada'),
        h('td', {}, n.publicada ? 'v' + n.publicada : 'No'));
    })));
}

/* ---------- Propuestas ---------- */
VISTAS.propuestas = async () => {
  const r = await get('/api/propuestas' + q({ estado: S.estadoP }));
  const filtros = h('div', { class: 'chips', role: 'group', 'aria-label': 'Estado' }, Object.entries(ESTADO_P).map(([k, t]) =>
    h('button', { type: 'button', class: 'chip', 'aria-pressed': String(S.estadoP === k), onclick: () => { S.estadoP = k; pintar(); } }, t)));
  return [h('h1', {}, 'Propuestas de actualización'),
    h('p', { class: 'ayuda' }, 'Cada propuesta es un indicio tomado del sumario oficial del Registro Oficial: abra la edición, compruebe el texto y decida. Aceptar una propuesta no cambia ninguna norma; solo la marca para incorporarla.'),
    filtros, r.propuestas.length ? r.propuestas.map(tarjetaPropuesta) : h('p', { class: 'vacio' }, 'No hay propuestas en este estado.')];
};
function tarjetaPropuesta(p) {
  const obs = h('textarea', { 'aria-label': 'Observación', placeholder: 'Observación (opcional): qué comprobó, por qué la acepta o la descarta…' });
  const marcar = estado => e => accion(e.currentTarget, () => post('/api/propuesta', { id: p.id, estado, observacion: obs.value }), () => pintar());
  const ed = p.edicion || {};
  const incorporar = ['nueva_norma', 'reforma_no_catalogada', 'tratado'].includes(p.clase);
  return h('div', { class: 'tarjeta propuesta' },
    h('div', { class: 'acciones' }, h('span', { class: 'estado ' + (p.estado === 'pendiente' ? 'aviso' : p.estado === 'aceptada' ? 'ok' : 'neutro') }, ESTADO_P[p.estado] || p.estado),
      h('b', {}, CLASE_P[p.clase] || p.clase), p.norma && h('span', {}, `· ${p.norma} ${p.titulo || ''}`)),
    h('p', { class: 'meta' }, [ed.fecha, ed.titulo].filter(Boolean).join(' · '), ' ', ed.url && externo(ed.url, 'Abrir la edición oficial')),
    h('p', {}, p.extracto), p.nota && h('p', { class: 'ayuda' }, p.nota), h('p', { class: 'ayuda' }, p.advertencia),
    (p.revisiones || []).length ? h('ul', { class: 'ayuda' }, p.revisiones.map(x => h('li', {}, `${fecha(x.fecha)} · ${x.por}: ${ESTADO_P[x.estado] || x.estado}${x.observacion ? ' — ' + x.observacion : ''}`))) : null,
    obs,
    h('div', { class: 'acciones' },
      h('button', { type: 'button', class: 'sec', onclick: marcar('en_estudio') }, 'En estudio'),
      h('button', { type: 'button', class: 'pri', onclick: marcar('aceptada') }, 'Aceptar'),
      h('button', { type: 'button', class: 'peligro', onclick: marcar('descartada') }, 'Descartar'),
      p.estado !== 'pendiente' && h('button', { type: 'button', class: 'sec', onclick: marcar('pendiente') }, 'Volver a pendiente'),
      incorporar && h('button', { type: 'button', class: 'sec', onclick: () => ir('incorporar', { prefill: { propuesta: p.id, titulo: p.extracto, url: ed.url, fecha: ed.fecha, registro: ed.titulo } }) }, 'Incorporar como norma nueva'),
      p.norma && ['reforma', 'derogacion'].includes(p.clase) && h('button', { type: 'button', class: 'sec', onclick: () => ir('normas', { norma: p.norma, parte: null, prefill: { propuesta: p.id, url: ed.url, fecha: ed.fecha, registro: ed.titulo, numero: ed.numero } }) }, `Registrar como reforma de ${p.norma}`)));
}

/* ---------- Normas y revisión ---------- */
VISTAS.normas = async () => {
  if (!S.norma) {
    const r = await get('/api/resumen');
    return [h('h1', {}, 'Normas y revisión editorial'), h('p', { class: 'ayuda' }, 'Elija una norma para revisar sus partes, decidir los conflictos, compilar y aprobar.'), tablaNormas(r.normas)];
  }
  const r = await get('/api/norma' + q({ n: S.norma, filtro: S.filtro }));
  const c = r.compilacion, res = c.resumen || {};
  const cuenta = k => ({ conflictos: (res.texto || {}).en_conflicto, pendientes: (res.texto || {}).pendiente })[k];
  const filtros = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtro de partes' }, Object.entries({ conflictos: 'En conflicto', pendientes: 'Texto pendiente', reformas: 'Con reformas', alertas: 'Derogación o jurisprudencia', decididas: 'Ya decididas', todas: 'Todas' }).map(([k, t]) =>
    h('button', { type: 'button', class: 'chip', 'aria-pressed': String(S.filtro === k), onclick: () => { S.filtro = k; S.parte = null; pintar(); } }, t + (cuenta(k) != null ? ` (${cuenta(k)})` : ''))));
  const detalle = h('div', { id: 'detalle-parte' });
  const filas = r.partes.map(p => h('tr', { class: 'clic' + (S.parte === p.id ? ' activa' : ''), onclick: e => { S.parte = p.id; for (const x of e.currentTarget.parentNode.children) x.classList.remove('activa'); e.currentTarget.classList.add('activa'); verParte(detalle); } },
    h('td', {}, h('b', {}, p.num ? 'Art. ' + p.num : p.id), p.decision ? h('div', { class: 'ayuda' }, '✓ decisión registrada') : null),
    h('td', {}, insignia('texto', p.d.texto)),
    h('td', {}, h('div', { class: 'chips' }, ['reformas', 'derogacion', 'jurisprudencia'].filter(k => !['sin_indicios', 'sin_reformas_registradas'].includes(p.d[k])).map(k => insignia(k, p.d[k])))),
    h('td', { class: 'ayuda' }, p.extracto)));
  if (S.parte) setTimeout(() => verParte(detalle), 0);
  return [
    h('p', {}, h('button', { type: 'button', class: 'sec', onclick: () => ir('normas', { norma: null }) }, '← Todas las normas')),
    h('h1', {}, `${r.id} · ${r.titulo}`),
    h('div', { class: 'aviso-caja' }, c.borrador || 'Borrador'),
    h('dl', { class: 'datos' },
      h('dt', {}, 'Borrador'), h('dd', {}, `versión ${c.version} del ${c.fecha} · huella ${String(c.huella).slice(0, 12)}… · ${c.pendientes} asuntos pendientes`),
      h('dt', {}, 'Publicación oficial'), h('dd', {}, r.publicacion ? `${r.publicacion.registro || ''} ${r.publicacion.fecha || ''}` : '—'),
      h('dt', {}, 'Vigencia'), h('dd', {}, r.vigencia_corte ? 'Fecha de corte registrada: ' + r.vigencia_corte : 'Sin fecha de corte (la vigencia no está comprobada)'),
      h('dt', {}, 'Aprobación'), h('dd', {}, r.aprobacion ? `v${r.aprobacion.version} por ${r.aprobacion.revisado_por} el ${r.aprobacion.aprobado_el}` : 'No aprobada'),
      h('dt', {}, 'En el sitio'), h('dd', {}, r.publicada.vigente ? 'versión ' + r.publicada.vigente + ' publicada' : 'No publicada')),
    h('div', { class: 'acciones' },
      r.pdf ? h('a', { class: 'boton', href: '/archivo/borrador' + q({ n: r.id }), target: '_blank', rel: 'noopener' }, 'Abrir PDF del borrador') : h('span', { class: 'ayuda' }, 'Sin PDF del borrador (use «Generar PDF»).')),
    h('h2', {}, 'Documentos oficiales'),
    h('ul', {}, r.fuentes.map(f => h('li', {}, `${f.tipo === 'original' ? 'Original' : 'Reforma'} · ${f.registro || ''} ${f.fecha || ''} · `, f.url ? externo(f.url, 'abrir documento oficial') : 'sin URL', f.alternativa ? [' · ', externo(f.alternativa, 'copia alternativa oficial')] : null,
      f.estado !== 'disponible' ? h('span', { class: 'ayuda' }, ` (${f.estado})`) : null))),
    h('h2', {}, 'Partes'), filtros,
    r.partes.length ? h('table', {}, h('thead', {}, h('tr', {}, ['Parte', 'Texto', 'Otras dimensiones', 'Extracto'].map(t => h('th', {}, t)))), h('tbody', {}, filas)) : h('p', { class: 'vacio' }, 'Ninguna parte con este filtro.'),
    detalle,
    h('h2', {}, 'Procesar y compilar'), procesar(r),
    h('h2', {}, 'Fecha de corte de la vigencia'), formVigencia(r),
    h('h2', {}, 'Registrar una reforma oficial'), formFuente(r),
    h('h2', {}, 'Aprobación editorial (nivel A)'), formAprobar(r)];
};

async function verParte(cont) {
  cont.replaceChildren(h('p', { class: 'vacio' }, 'Cargando la parte…'));
  try {
    const r = await get('/api/parte' + q({ n: S.norma, id: S.parte }));
    const p = r.parte, dec = r.decision || {};
    const claves = Object.keys(r.textos);
    const selA = h('select', { 'aria-label': 'Texto A' }, claves.map(k => h('option', { value: k }, r.textos[k].nombre)));
    const selB = h('select', { 'aria-label': 'Texto B' }, claves.map(k => h('option', { value: k }, r.textos[k].nombre)));
    selA.value = claves.includes('oficial') ? 'oficial' : claves[0];
    selB.value = claves.includes('consulta') ? 'consulta' : claves[1] || claves[0];
    const salidaDiff = h('div', { class: 'texto-juridico', 'aria-live': 'polite' });
    const comparar = async () => {
      try {
        const d = await get('/api/comparar' + q({ n: S.norma, id: S.parte, a: selA.value, b: selB.value }));
        salidaDiff.replaceChildren(...d.diferencias.map(([op, t]) => op === '=' ? t : h(op === '+' ? 'ins' : 'del', {}, t)));
      } catch (e) { salidaDiff.textContent = e.message; }
    };
    selA.onchange = selB.onchange = comparar;
    cont.replaceChildren(...limpio(
      h('h2', {}, `Artículo ${p.num || p.id}`),
      h('div', { class: 'dims' }, Object.entries(p.d || {}).map(([k, v]) => h('div', {}, h('b', {}, DIM_N[k]), insignia(k, v), h('div', { class: 'ayuda' }, (r.dimensiones[k] || {})[v] || '')))),
      p.rev ? h('p', { class: 'ayuda' }, `Revisado por ${p.rev.por} el ${p.rev.fecha}${p.rev.fuente ? ' · fuente: ' + p.rev.fuente : ''}`) : null,
      h('h3', {}, 'Comparar versiones'),
      h('p', { class: 'ayuda' }, 'En verde lo que aparece solo en el texto B; tachado en rojo lo que aparece solo en el texto A.'),
      h('div', { class: 'columnas' }, h('div', {}, h('label', {}, 'Texto A'), selA), h('div', {}, h('label', {}, 'Texto B'), selB)),
      salidaDiff,
      (p.alt && p.alt.oficial && p.alt.oficial.pagina_oficial) ? h('p', { class: 'ayuda' }, 'Página del documento oficial: ' + p.alt.oficial.pagina_oficial) : null,
      (p.ri || []).length ? [h('h3', {}, 'Instrucciones oficiales de reforma que nombran esta parte'),
        h('p', { class: 'ayuda' }, 'Texto de la ley reformatoria. No se aplica automáticamente: compruébelo y, si corresponde, registre el texto revisado.'),
        p.ri.map(i => h('div', { class: 'texto-juridico' }, h('b', {}, `${i.reforma} · ${i.articulo || ''}`), '\n', i.texto))] : null,
      (p.rf || []).length ? [h('h3', {}, 'Reformas registradas'), h('ul', {}, p.rf.map(x => h('li', {}, `${x.a} · ${x.t} ${x.f || ''} · `, (r.evidencia[x.e] || x.e), ' ', x.u ? externo(x.u, 'documento') : null)))] : null,
      formDecision(r, dec)));
    comparar();
    cont.scrollIntoView({ block: 'start' });
  } catch (e) { cont.replaceChildren(h('div', { class: 'alerta-caja' }, e.message)); }
}

function formDecision(r, dec) {
  const p = r.parte, hayOficial = !!((p.alt || {}).oficial || p.tx === 'oficial');
  const texto = h('select', { id: 'd-texto' },
    h('option', { value: '' }, 'Sin cambio de texto'),
    hayOficial && h('option', { value: 'oficial' }, 'Usar el texto oficial original'),
    h('option', { value: 'consulta' }, 'Usar el texto de la edición de consulta (seguirá «pendiente» salvo que lo confirme abajo)'),
    h('option', { value: 'revisado' }, 'Escribir el texto revisado con una fuente oficial'));
  texto.value = dec.texto || '';
  const tit = h('input', { type: 'text', id: 'd-tit', value: dec.tit || '' });
  const parr = h('textarea', { id: 'd-p', rows: 8 }); parr.value = (dec.p || []).join('\n');
  const zonaRev = h('div', {}, h('label', { for: 'd-tit' }, 'Epígrafe (opcional)'), tit, h('label', { for: 'd-p' }, 'Párrafos del texto revisado (uno por línea)'), parr);
  const mostrar = () => { zonaRev.hidden = texto.value !== 'revisado'; };
  texto.onchange = mostrar; mostrar();
  const solo = new Set(r.solo_revision);
  const sels = Object.entries(r.dimensiones).map(([k, vals]) => {
    const s = h('select', { id: 'd-' + k }, h('option', { value: '' }, 'Sin cambio'),
      Object.entries(vals).filter(([v]) => !(k === 'texto' && v === 'en_conflicto')).map(([v, desc]) => h('option', { value: v, title: desc }, (VAL_N[v] || v) + (solo.has(k + ':' + v) ? ' (requiere fuente)' : ''))));
    s.value = (dec.dimensiones || {})[k] || '';
    return [k, s];
  });
  const fuente = h('input', { type: 'text', id: 'd-fuente', value: dec.fuente || '', placeholder: 'p. ej., Suplemento del Registro Oficial n.º 517, 13-03-2024, art. 5' });
  const nota = h('textarea', { id: 'd-nota', rows: 3 }); nota.value = dec.nota || '';
  return h('div', { class: 'tarjeta formulario' },
    h('h3', {}, 'Decisión de la persona responsable'),
    h('p', { class: 'ayuda' }, 'Nada se resuelve automáticamente. Su decisión se guarda con su nombre y la fecha, y se aplica al volver a compilar.'),
    h('label', { for: 'd-texto' }, 'Texto que debe usarse'), texto, zonaRev,
    h('h3', {}, 'Dimensiones comprobadas'),
    h('div', { class: 'dos' }, sels.map(([k, s]) => h('div', {}, h('label', { for: 'd-' + k }, DIM_N[k]), s))),
    h('label', { for: 'd-fuente' }, 'Fuente oficial consultada'), fuente,
    h('label', { for: 'd-nota' }, 'Nota de Lex Studium (se muestra con el artículo)'), nota,
    h('div', { class: 'acciones' },
      h('button', { type: 'button', class: 'pri', onclick: e => accion(e.currentTarget, () => post('/api/decision', {
        n: S.norma, id: S.parte, texto: texto.value, tit: tit.value, p: parr.value.split('\n'), fuente: fuente.value, nota: nota.value,
        dimensiones: Object.fromEntries(sels.map(([k, s]) => [k, s.value]))
      })) }, 'Guardar decisión'),
      r.decision && h('button', { type: 'button', class: 'peligro', onclick: e => { if (confirm('¿Eliminar la decisión registrada para esta parte?')) accion(e.currentTarget, () => post('/api/decision/borrar', { n: S.norma, id: S.parte }), () => pintar()); } }, 'Eliminar decisión')));
}

function procesar(r) {
  const log = h('pre', { class: 'registro', hidden: true });
  const correr = (paso, extra = {}) => e => accion(e.currentTarget, async () => {
    log.hidden = false; log.textContent = 'Ejecutando «' + paso + '»…';
    const x = await post('/api/paso', { n: r.id, paso, ...extra });
    log.textContent = x.salida || '(sin salida)';
    avisar(x.ok ? 'Paso «' + paso + '» terminado.' : 'El paso «' + paso + '» terminó con errores: revise el registro.', x.ok ? 'ok' : 'error');
  });
  const sel = h('select', { 'aria-label': 'PDF de consulta' }, h('option', { value: '' }, 'Cargando la carpeta de consulta…'));
  get('/api/consulta').then(c => sel.replaceChildren(h('option', { value: '' }, c.archivos.length ? 'Elija el PDF de consulta' : 'No hay PDF en ' + c.carpeta), c.archivos.map(a => h('option', { value: a }, a)))).catch(e => sel.replaceChildren(h('option', {}, e.message)));
  return h('div', { class: 'tarjeta' },
    h('p', { class: 'ayuda' }, 'Orden habitual: 1 extraer (solo la primera vez o con una edición nueva) · 2 contrastar con el original oficial · 3 ediciones del Registro Oficial · 4 cotejar reformas · 5 compilar · 6 PDF del borrador. Los PDF comerciales se leen desde su carpeta privada y nunca se copian a un repositorio.'),
    h('div', { class: 'acciones' }, sel, h('button', { type: 'button', class: 'sec', onclick: e => sel.value ? correr('extraer', { archivo: sel.value })(e) : avisar('Elija el PDF de consulta.', 'error') }, '1 · Extraer')),
    h('div', { class: 'acciones' },
      h('button', { type: 'button', class: 'sec', onclick: correr('contrastar') }, '2 · Contrastar'),
      h('button', { type: 'button', class: 'sec', onclick: correr('verificar-ro') }, '3 · Registro Oficial'),
      h('button', { type: 'button', class: 'sec', onclick: correr('reformas') }, '4 · Cotejar reformas'),
      h('button', { type: 'button', class: 'pri', onclick: correr('compilar') }, '5 · Compilar'),
      h('button', { type: 'button', class: 'pri', onclick: correr('pdf') }, '6 · Generar PDF')),
    log);
}

function formVigencia(r) {
  const f = h('input', { type: 'date', value: r.vigencia_corte || '', 'aria-label': 'Fecha de corte' });
  return h('div', { class: 'tarjeta formulario' },
    h('p', { class: 'ayuda' }, 'Fecha hasta la cual usted comprobó la vigencia (publicaciones posteriores no revisadas). Es obligatoria para marcar cualquier parte con «vigencia comprobada».'),
    h('div', { class: 'acciones' }, f, h('button', { type: 'button', class: 'sec', onclick: e => accion(e.currentTarget, () => post('/api/vigencia', { n: r.id, fecha: f.value }), () => pintar()) }, 'Guardar fecha de corte')));
}

function formFuente(r) {
  const pf = S.prefill && S.prefill.url ? S.prefill : {};
  const campos = { registro: 'Edición (p. ej., Suplemento del Registro Oficial n.º 517)', numero: 'Número', fecha: 'Fecha de publicación', url: 'Dirección oficial del documento (https)', descripcion: 'Descripción' };
  const ins = Object.fromEntries(Object.keys(campos).map(k => [k, h('input', { type: k === 'fecha' ? 'date' : 'text', id: 'f-' + k, value: pf[k] || '' })]));
  return h('div', { class: 'tarjeta formulario' },
    pf.propuesta && h('div', { class: 'aviso-caja' }, 'Datos tomados de la propuesta ' + pf.propuesta + ': compruébelos con la edición oficial antes de guardar.'),
    h('p', { class: 'ayuda' }, 'Registra la publicación oficial de una reforma para cotejarla. No cambia el texto: después ejecute «Cotejar reformas» y «Compilar», y revise cada parte afectada.'),
    h('div', { class: 'dos' }, Object.entries(campos).map(([k, t]) => h('div', {}, h('label', { for: 'f-' + k }, t), ins[k]))),
    h('div', { class: 'acciones' }, h('button', { type: 'button', class: 'sec', onclick: e => accion(e.currentTarget, () => post('/api/fuente/nueva', { n: r.id, propuesta: pf.propuesta, ...Object.fromEntries(Object.entries(ins).map(([k, i]) => [k, i.value])) }), () => { S.prefill = null; pintar(); }) }, 'Registrar reforma')));
}

function formAprobar(r) {
  const conf = h('input', { type: 'text', 'aria-label': 'Frase de confirmación', autocomplete: 'off' });
  return h('div', { class: 'tarjeta formulario' },
    h('p', {}, 'Aprobar significa que usted, como persona responsable de Lex Studium, aprueba editorialmente esta versión completa del borrador (nivel A: compilación documental verificada por Lex Studium) y autoriza su publicación como compilación no oficial. No equivale a una revisión jurídica profesional (nivel B) ni a una certificación oficial (nivel C). Las partes que sigan pendientes se publicarán señaladas como pendientes.'),
    h('p', { class: 'ayuda' }, 'Para aprobar, escriba exactamente: ', h('b', {}, r.frase_aprobar)),
    conf,
    h('div', { class: 'acciones' },
      h('button', { type: 'button', class: 'pri', onclick: e => accion(e.currentTarget, () => post('/api/aprobar', { n: r.id, confirmacion: conf.value }), () => pintar()) }, 'Aprobar esta versión'),
      r.aprobacion && h('button', { type: 'button', class: 'peligro', onclick: e => { if (confirm('¿Revocar la aprobación registrada?')) accion(e.currentTarget, () => post('/api/aprobar/revocar', { n: r.id }), () => pintar()); } }, 'Revocar aprobación')));
}

/* ---------- Incorporar norma ---------- */
VISTAS.incorporar = async () => {
  const c = await get('/api/configuracion');
  const pf = S.prefill || {};
  const ins = {
    id: h('input', { type: 'text', id: 'i-id', placeholder: 'n58 o t-cedaw' }),
    titulo: h('input', { type: 'text', id: 'i-titulo', value: pf.titulo || '' }),
    clase: h('select', { id: 'i-clase' }, c.clases.map(x => h('option', { value: x }, x))),
    registro: h('input', { type: 'text', id: 'i-registro', value: pf.registro || '', placeholder: 'Suplemento del Registro Oficial n.º …' }),
    fecha: h('input', { type: 'date', id: 'i-fecha', value: pf.fecha || '' }),
    url: h('input', { type: 'text', id: 'i-url', value: pf.url || '', placeholder: 'https://…gob.ec/…' }),
    formato: h('select', { id: 'i-formato' }, c.formatos.map(x => h('option', { value: x }, { 'facsimil-pdf': 'Facsímil PDF (imagen o texto)', 'texto-pdf': 'PDF con texto', html: 'Página web oficial' }[x] || x))),
    descripcion: h('input', { type: 'text', id: 'i-descripcion' })
  };
  const et = { id: 'Identificador', titulo: 'Título oficial completo', clase: 'Clase', registro: 'Publicación oficial original', fecha: 'Fecha de publicación', url: 'Documento oficial (https)', formato: 'Formato del documento', descripcion: 'Descripción (opcional)' };
  return [h('h1', {}, 'Incorporar una norma nueva'),
    pf.propuesta && h('div', { class: 'aviso-caja' }, 'Datos sugeridos por la propuesta ' + pf.propuesta + '. El título del sumario puede no ser el título oficial: compruébelo en la edición.'),
    h('p', { class: 'ayuda' }, 'Registra la norma y su publicación oficial original. Después, en «Normas y revisión», ejecute los pasos de «Procesar». La norma no aparece en el sitio hasta que usted apruebe y publique su compilación.'),
    h('div', { class: 'tarjeta formulario' }, Object.entries(ins).map(([k, i]) => h('div', {}, h('label', { for: 'i-' + k }, et[k]), i)),
      h('div', { class: 'acciones' }, h('button', { type: 'button', class: 'pri', onclick: e => accion(e.currentTarget, () => post('/api/norma/nueva', { propuesta: pf.propuesta, ...Object.fromEntries(Object.entries(ins).map(([k, i]) => [k, i.value.trim()])) }), () => { const id = ins.id.value.trim(); S.prefill = null; ir('normas', { norma: id, filtro: 'todas' }); }) }, 'Registrar norma')))];
};

/* ---------- Publicación ---------- */
VISTAS.publicacion = async () => {
  const r = await get('/api/resumen');
  const log = h('pre', { class: 'registro', hidden: true });
  const operar = (n, accionP, frase, extra = {}) => e => {
    const conf = prompt(`Para confirmar, escriba exactamente:\n${frase}`);
    if (conf == null) return;
    accion(e.currentTarget, async () => {
      log.hidden = false; log.textContent = 'Ejecutando…';
      const x = await post('/api/publicar', { n, accion: accionP, confirmacion: conf.trim(), ...extra });
      log.textContent = x.salida || '';
      avisar(x.ok ? 'Operación terminada y enviada a GitHub. El sitio se actualiza en unos minutos.' : 'La operación no terminó: revise el registro.', x.ok ? 'ok' : 'error');
    });
  };
  const g = r.git.publico;
  return [h('h1', {}, 'Publicación en el sitio'),
    h('p', { class: 'ayuda' }, 'Solo se publican versiones aprobadas por usted. Antes de copiar nada, el sistema comprueba la integridad, guarda una copia de la versión anterior y, si algo falla, deja el sitio como estaba.'),
    g.ok && g.rama !== 'main' && h('div', { class: 'aviso-caja' }, `El repositorio público está en la rama «${g.rama}». El sitio de GitHub Pages se publica desde «main»: cambie de rama antes de publicar (manual, capítulo 7).`),
    h('table', {}, h('thead', {}, h('tr', {}, ['Norma', 'Borrador', 'Aprobación', 'En el sitio', 'Acciones'].map(t => h('th', {}, t)))),
      h('tbody', {}, r.normas.map(n => {
        const lista = h('input', { type: 'text', size: 3, 'aria-label': 'Versión a restaurar', placeholder: 'n.º' });
        return h('tr', {},
          h('td', {}, h('b', {}, n.id), ' ', n.titulo),
          h('td', {}, n.borrador ? 'v' + n.borrador.version : '—'),
          h('td', {}, n.aprobacion ? `v${n.aprobacion.version} · ${n.aprobacion.revisado_por} · ${n.aprobacion.aprobado_el}` : 'No aprobada'),
          h('td', {}, n.publicada ? 'v' + n.publicada : 'No publicada'),
          h('td', {}, h('div', { class: 'acciones' },
            h('button', { type: 'button', class: 'pri', disabled: !n.aprobacion, onclick: operar(n.id, 'publicar', 'PUBLICAR ' + n.id) }, 'Publicar'),
            n.publicada && [lista, h('button', { type: 'button', class: 'sec', onclick: e => { const v = parseInt(lista.value, 10); if (!v) return avisar('Indique el número de versión.', 'error'); operar(n.id, 'restaurar', `RESTAURAR ${n.id} v${v}`, { version: v })(e); } }, 'Restaurar versión')],
            n.publicada && h('button', { type: 'button', class: 'peligro', onclick: operar(n.id, 'retirar', 'RETIRAR ' + n.id) }, 'Retirar del sitio'))));
      }))),
    log];
};

/* ---------- Historial ---------- */
VISTAS.historial = async () => {
  const r = await get('/api/historial');
  const resumen = x => { const { fecha: f, por, accion: a, ...resto } = x; return JSON.stringify(resto).slice(0, 300); };
  const tabla = (cab, filas) => filas.length ? h('table', {}, h('thead', {}, h('tr', {}, cab.map(t => h('th', {}, t)))), h('tbody', {}, filas)) : h('p', { class: 'vacio' }, 'Sin registros.');
  return [h('h1', {}, 'Historial de modificaciones'),
    h('h2', {}, 'Decisiones y operaciones del panel'),
    tabla(['Fecha', 'Persona', 'Acción', 'Detalle'], r.panel.map(x => h('tr', {}, h('td', {}, fecha(x.fecha)), h('td', {}, x.por || '—'), h('td', {}, x.accion), h('td', { class: 'ayuda' }, resumen(x))))),
    h('h2', {}, 'Publicaciones, restauraciones y retiradas'),
    tabla(['Fecha', 'Norma', 'Operación', 'Detalle'], r.publicaciones.map(x => h('tr', {}, h('td', {}, fecha(x.fecha)), h('td', {}, x.norma), h('td', {}, x.evento || x.accion || ''), h('td', { class: 'ayuda' }, JSON.stringify(x).slice(0, 240))))),
    h('h2', {}, 'Cambios en el repositorio privado'),
    tabla(['Fecha', 'Autor', 'Cambio'], r.git_interno.map(x => h('tr', {}, h('td', {}, fecha(x.fecha)), h('td', {}, x.autor), h('td', {}, x.mensaje)))),
    h('h2', {}, 'Cambios publicados en el sitio (compilaciones)'),
    tabla(['Fecha', 'Autor', 'Cambio'], r.git_publico.map(x => h('tr', {}, h('td', {}, fecha(x.fecha)), h('td', {}, x.autor), h('td', {}, x.mensaje))))];
};

/* ---------- Vigilancia ---------- */
VISTAS.vigilancia = async () => {
  const r = await get('/api/vigilancia');
  const l = r.latido || {}, c = r.cuota || {};
  const log = h('pre', { class: 'registro', hidden: true });
  const caja = r.nivel === 'ok' ? 'tarjeta' : r.nivel === 'aviso' ? 'aviso-caja' : 'alerta-caja';
  return [h('h1', {}, 'Vigilancia normativa diaria'),
    h('div', { class: caja }, h('b', {}, r.texto), r.horas != null ? ` (última revisión correcta hace ${r.horas} horas)` : ''),
    h('p', { class: 'ayuda' }, 'GitHub Actions revisa el Registro Oficial cada día a las 06:23 (hora de Ecuador) y repite a las 18:41 si la primera falló. Solo abre un aviso en GitHub cuando hay novedades o errores. Pulse «Sincronizar con GitHub» para traer aquí los últimos resultados.'),
    r.acciones && h('p', {}, externo(r.acciones, 'Abrir las tareas programadas en GitHub (Actions)')),
    h('dl', { class: 'datos' },
      h('dt', {}, 'Última ejecución'), h('dd', {}, fecha(l.ultima_ejecucion) + (l.entorno ? ' · ' + l.entorno : '')),
      h('dt', {}, 'Última correcta'), h('dd', {}, fecha(l.ultima_ok)),
      h('dt', {}, 'Ediciones revisadas'), h('dd', {}, `${l.revisadas ?? '—'} (desde ${l.desde || '—'}) · duplicadas ${l.duplicadas ?? 0} · por reintentar ${l.reintentos ?? 0} · quedan ${l.pendientes_proxima_ejecucion ?? 0}`),
      h('dt', {}, 'Propuestas nuevas'), h('dd', {}, `${l.propuestas_nuevas ?? 0} (${l.relevantes ?? 0} relevantes)`),
      h('dt', {}, 'Recuperación'), h('dd', {}, l.recuperacion || 'No hizo falta'),
      h('dt', {}, 'Errores'), h('dd', {}, (l.errores || []).length ? l.errores.join(' · ') : 'Ninguno'),
      h('dt', {}, 'Avisos pasajeros'), h('dd', {}, (l.avisos || []).length ? l.avisos.join(' · ') : 'Ninguno'),
      h('dt', {}, 'Ejecuciones totales'), h('dd', {}, l.ejecuciones ?? '—'),
      h('dt', {}, 'Ediciones registradas'), h('dd', {}, r.ediciones_registradas),
      h('dt', {}, 'Cuota de Actions'), h('dd', {}, `${c.estimados ?? '—'} minutos este mes (${c.mes || '—'}) · límite prudente ${c.limite || 1500} de 2000 gratuitos${c.detener ? ' · DETENIDA hasta el próximo mes' : ''}`)),
    h('h2', {}, 'Últimos días'),
    r.dias.length ? h('table', {}, h('thead', {}, h('tr', {}, ['Día', 'Ediciones procesadas', 'Hallazgos', 'Duplicadas'].map(t => h('th', {}, t)))),
      h('tbody', {}, r.dias.map(d => h('tr', {}, h('td', {}, d.dia), h('td', {}, d.ediciones), h('td', {}, d.hallazgos), h('td', {}, d.duplicadas))))) : h('p', { class: 'vacio' }, 'Sin historial.'),
    h('h2', {}, 'Documentos oficiales vigilados'),
    h('ul', {}, Object.entries(r.documentos).map(([u, d]) => h('li', {}, externo(u, u.split('/').pop()), ` · revisado ${d.revisado || '—'}${d.fallos ? ' · fallos seguidos: ' + d.fallos : ''}`))),
    h('h2', {}, 'Último informe'), h('pre', { class: 'registro' }, r.informe || '—'),
    h('h2', {}, 'Ejecutar en este equipo'),
    h('p', { class: 'ayuda' }, 'Solo si la tarea de GitHub está detenida. Después pulse «Sincronizar con GitHub» para guardar el resultado.'),
    h('div', { class: 'acciones' }, h('button', { type: 'button', class: 'sec', onclick: e => accion(e.currentTarget, async () => { log.hidden = false; log.textContent = 'Revisando el Registro Oficial…'; const x = await post('/api/vigilar', {}); log.textContent = x.salida; avisar(x.ok ? 'Revisión terminada.' : 'La revisión terminó con errores.', x.ok ? 'ok' : 'error'); }) }, 'Revisar ahora')),
    log];
};

/* ---------- Configuración ---------- */
VISTAS.configuracion = async () => {
  const c = await get('/api/configuracion');
  const nombre = h('input', { type: 'text', id: 'c-revisor', value: c.revisor || '', autocomplete: 'name' });
  return [h('h1', {}, 'Configuración'),
    h('div', { class: 'tarjeta formulario' },
      h('label', { for: 'c-revisor' }, 'Nombre de la persona responsable de la revisión editorial'), nombre,
      h('p', { class: 'ayuda' }, 'Se registra como «revisado por» en cada decisión y aprobación. Se guarda solo en el repositorio privado.'),
      h('div', { class: 'acciones' }, h('button', { type: 'button', class: 'pri', onclick: e => accion(e.currentTarget, () => post('/api/configuracion', { revisor: nombre.value }), () => pintar()) }, 'Guardar'))),
    h('h2', {}, 'Carpetas'),
    h('dl', { class: 'datos' }, h('dt', {}, 'Repositorio público'), h('dd', {}, c.publico), h('dt', {}, 'Repositorio privado'), h('dd', {}, c.interno)),
    h('p', { class: 'ayuda' }, 'El panel escucha solo en 127.0.0.1 (este equipo). Para cerrarlo, pulse Ctrl+C en la consola donde lo abrió.')];
};

/* ---------- arranque ---------- */
(() => {
  const [v, n] = (location.hash.slice(1) || 'inicio').split(':');
  if (VISTAS[v]) S.vista = v;
  if (n) S.norma = n;
  pintar();
  get('/api/configuracion').then(c => { document.getElementById('revisor').textContent = c.revisor ? 'Revisión: ' + c.revisor : 'Sin nombre de revisor'; }).catch(() => {});
})();

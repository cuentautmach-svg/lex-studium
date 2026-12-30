/* Lex Studium · globo de la Sala internacional

   Planeta en proyección ortográfica dibujado en <canvas> 2D, con datos cartográficos de Natural Earth (dominio público;
   procedencia y versión en assets/geo/LEEME.md): océanos, continentes, lagos, costas, fronteras terrestres, la línea
   ecuatorial y Ecuador —con las islas Galápagos— destacado en dorado. Desde Quito salen arcos de círculo máximo, elevados
   sobre la superficie, hasta la sede real de cada organismo.

   Movimiento:
   - vaivén lento alrededor del eje que pasa por Quito: Ecuador queda quieto y el resto del planeta oscila a su alrededor;
   - arrastrar gira el globo (en el teléfono, solo el gesto horizontal: el vertical sigue desplazando la página). Un límite
     elástico impide que Ecuador salga de la cara visible y, tras unos segundos sin tocarlo, el globo vuelve a su encuadre;
   - elegir un organismo (en los filtros o tocando su sede) encuadra su conexión con Quito;
   - en computadora, el globo se inclina un poco hacia el cursor y el organismo señalado se ilumina;
   - si nadie interactúa durante un rato, el movimiento ambiental se apaga y el globo deja de consumir recursos.
   Solo hay fotogramas mientras el globo está a la vista y la pestaña es visible. Con movimiento reducido es una imagen fija
   que cambia solo cuando la persona lo pide, sin transiciones. Si el navegador no puede dibujar en <canvas>, se muestra la
   relación de conexiones en texto. Se carga bajo demanda la primera vez que se abre la Sala internacional. */

const RAD = Math.PI / 180;
const QUITO = [-0.18, -78.47];
const GALAPAGOS = [-0.75, -90.9];
/* sedes (coordenadas de la ciudad de cada sede; a esta escala, 1 px equivale a decenas de kilómetros) y colocación de las
   etiquetas: lado y desplazamiento vertical (normal y cuando el borde obliga a correrla) */
const SEDES = [
  { org: 'ONU', ciudad: 'Nueva York', lat: 40.749, lon: -73.968, lado: -1, dy: -6, dyJunto: -11 },
  { org: 'OEA', ciudad: 'Washington', lat: 38.893, lon: -77.04, lado: -1, dy: 12, dyJunto: 19 },
  { org: 'OIT', ciudad: 'Ginebra', lat: 46.227, lon: 6.137, lado: 1, dy: 10, dyJunto: 10 },
  { org: 'HCCH', ciudad: 'La Haya', lat: 52.087, lon: 4.287, lado: 1, dy: -8, dyJunto: -8 },
  { org: 'CAN', ciudad: 'Lima', lat: -12.098, lon: -77.03, lado: -1, dy: 4, dyJunto: 4 }];
const INICIO = [15, -40];                  /* encuadre de reposo: América, el Atlántico y Europa occidental */
const LIMITE_QUITO = 62;                   /* grados: distancia máxima entre el centro de la vista y Quito */
/* océanos: rótulo en dos líneas anclado en mar abierto. El del Pacífico no cabe en el encuadre de reposo (queda pegado al
   borde) y aparece al girar el globo hacia él; ver «rótulos de los océanos» en dibujarBase */
const OCEANOS = [{ t: ['OCÉANO', 'PACÍFICO'], lat: -27, lon: -94 }, { t: ['OCÉANO', 'ATLÁNTICO'], lat: -15, lon: -16 }];
const ORO = '#e6c57a', ORO_CLARO = '#f6e2ad', MARFIL = '#fff4d6', FONDO = '#0b0d12', TEXTO = '#eee9df';
/* materiales: mar azul profundo con volumen, tierra opaca en tono piedra (Ecuador, en dorado, es lo único brillante) */
const MAR = ['#2b5c9e', '#153f7a', '#071a3b'], TIERRA = '#66675a', COSTA = 'rgba(232,226,206,.42)', FRONTERA = 'rgba(14,18,26,.42)';
/* amplitudes (grados) y periodos (segundos): sutiles a propósito */
const VAIVEN = 4.5, T_VAIVEN = 26, CABECEO = 1.6, T_CABECEO = 37, RESPIRO = .01, T_RESPIRO = 19, GIRO_CURSOR = 5, CABECEO_CURSOR = 3.5;
const REPOSO_S = 45, VUELTA_S = 6;         /* sin interacción: apaga el ambiente; tras un arrastre: vuelve al encuadre */

/* ---------------------------------------------------------------- geometría */
const unit = (la, lo) => { const f = la * RAD, l = lo * RAD, c = Math.cos(f); return [c * Math.cos(l), c * Math.sin(l), Math.sin(f)]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norma = v => { const d = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / d, v[1] / d, v[2] / d]; };
const aLatLon = v => [Math.asin(Math.max(-1, Math.min(1, v[2]))) / RAD, Math.atan2(v[1], v[0]) / RAD];
const angulo = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) / RAD;
/* matriz (por filas) que lleva el mundo a la vista: x a la derecha, y hacia arriba, z hacia quien mira */
function matVista(la, lo) {
  const f = la * RAD, l = lo * RAD, sf = Math.sin(f), cf = Math.cos(f), sl = Math.sin(l), cl = Math.cos(l);
  return [-sl, cl, 0, -sf * cl, -sf * sl, cf, cf * cl, cf * sl, sf];
}
const mul = (A, B) => { const C = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return C; };
const rot = ([x, y, z], a) => { const c = Math.cos(a), s = Math.sin(a), t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; };
/* interpolación esférica entre dos vectores unitarios */
function slerp(A, B, t) { const om = Math.acos(Math.max(-1, Math.min(1, dot(A, B)))), s = Math.sin(om);
  if (s < 1e-6) return A.slice(); const k1 = Math.sin((1 - t) * om) / s, k2 = Math.sin(t * om) / s; return [k1 * A[0] + k2 * B[0], k1 * A[1] + k2 * B[1], k1 * A[2] + k2 * B[2]]; }
const VQ = unit(...QUITO);
const kmDe = (a, b) => Math.round(angulo(a, b) * RAD * 6371);

/* arcos elevados: N_ARCO tramos por arco y altura proporcional a su longitud */
const N_ARCO = 48;
const ARCOS = SEDES.map(s => { const B = unit(s.lat, s.lon), om = angulo(VQ, B) * RAD, h = .05 + .13 * om / Math.PI, out = new Float32Array((N_ARCO + 1) * 3);
  for (let k = 0; k <= N_ARCO; k++) { const t = k / N_ARCO, p = slerp(VQ, B, t), e = 1 + h * Math.sin(Math.PI * t); out.set([p[0] * e, p[1] * e, p[2] * e], k * 3); }
  return out; });
/* encuadre de cada organismo: el punto medio de su conexión con Quito */
const ENCUADRE = Object.fromEntries(SEDES.map(s => [s.org, aLatLon(norma(slerp(VQ, unit(s.lat, s.lon), .5)))]));

/* retícula: meridianos y paralelos cada 15°, la línea ecuatorial aparte */
function polilinea(puntos) { const v = new Float32Array(puntos.length * 3); puntos.forEach((p, k) => v.set(unit(p[0], p[1]), k * 3)); return { v, cap: casquete(v) }; }
const RETICULA = [], ECUATOR = (() => { const p = []; for (let lo = -180; lo <= 180; lo += 3) p.push([0, lo]); return polilinea(p); })();
for (let lo = -180; lo < 180; lo += 15) { const p = []; for (let la = -90; la <= 90; la += 3) p.push([la, lo]); RETICULA.push(polilinea(p)); }
for (let la = -75; la <= 75; la += 15) if (la) { const p = []; for (let lo = -180; lo <= 180; lo += 3) p.push([la, lo]); RETICULA.push(polilinea(p)); }

/* casquete que contiene una pieza: centro y coseno del radio (para descartar de un vistazo lo que queda detrás) */
function casquete(v) {
  let x = 0, y = 0, z = 0; const n = v.length / 3; for (let k = 0; k < n; k++) { x += v[k * 3]; y += v[k * 3 + 1]; z += v[k * 3 + 2]; }
  const c = norma([x, y, z]); let m = 1; for (let k = 0; k < n; k++) m = Math.min(m, c[0] * v[k * 3] + c[1] * v[k * 3 + 1] + c[2] * v[k * 3 + 2]);
  return [c[0], c[1], c[2], Math.acos(Math.max(-1, Math.min(1, m)))];
}
/* datos de assets/geo/mundo.json: listas planas de enteros codificados por diferencias, en 1/q grados */
function decodificar(lista, q, cortes) {
  return lista.map(pl => { const n = pl.length / 2, v = new Float32Array(n * 3), corte = cortes ? new Uint8Array(n) : null, ll = cortes ? new Float32Array(n * 2) : null; let x = 0, y = 0, lo0 = 0, la0 = 0;
    for (let k = 0; k < n; k++) { x += pl[2 * k]; y += pl[2 * k + 1]; const lo = x / q, la = y / q; v.set(unit(la, lo), k * 3); if (ll) { ll[2 * k] = lo; ll[2 * k + 1] = la; }
      /* tramos artificiales de Natural Earth (corte del antimeridiano y cierre por el polo sur): no son costa */
      if (corte && k) corte[k - 1] = (Math.abs(lo) > 179.9 && Math.abs(lo0) > 179.9) || (la < -89.9 && la0 < -89.9) ? 1 : 0;
      lo0 = lo; la0 = la; }
    if (corte) { const lo = pl[0] / q, la = pl[1] / q; corte[n - 1] = (Math.abs(lo) > 179.9 && Math.abs(lo0) > 179.9) || (la < -89.9 && la0 < -89.9) ? 1 : 0; }
    const bb = ll ? [180, 90, -180, -90] : null; if (ll) for (let k = 0; k < n; k++) { const lo = ll[2 * k], la = ll[2 * k + 1]; bb[0] = Math.min(bb[0], lo); bb[1] = Math.min(bb[1], la); bb[2] = Math.max(bb[2], lo); bb[3] = Math.max(bb[3], la); }
    return { v, cap: casquete(v), corte, ll, bb }; });
}
/* ¿cae en tierra el punto (longitud, latitud)? Paridad de cruces en el plano longitud-latitud: vale para estas piezas, que
   Natural Earth corta en el antimeridiano; el recuadro de cada pieza descarta casi todas sin recorrerlas */
function enTierra(tierra, lo, la) {
  for (const t of tierra) { const b = t.bb; if (lo < b[0] || lo > b[2] || la < b[1] || la > b[3]) continue; const p = t.ll, n = p.length / 2; let dentro = false;
    for (let i = 0, j = n - 1; i < n; j = i++) { const yi = p[2 * i + 1], yj = p[2 * j + 1]; if ((yi > la) !== (yj > la) && lo < (p[2 * j] - p[2 * i]) * (la - yi) / (yj - yi) + p[2 * i]) dentro = !dentro; }
    if (dentro) return true; }
  return false;
}

function brillo(rgbc, tam) { const c = document.createElement('canvas'); c.width = c.height = tam; const g = c.getContext('2d'); if (!g) return c; const r = tam / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
  const [R, G, B] = rgbc; gr.addColorStop(0, `rgba(${R},${G},${B},1)`); gr.addColorStop(.3, `rgba(${R},${G},${B},.38)`); gr.addColorStop(1, `rgba(${R},${G},${B},0)`); g.fillStyle = gr; g.fillRect(0, 0, tam, tam); return c; }
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const suave = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const salida = t => 1 - Math.pow(1 - t, 3);
const acotar = (v, a, b) => v < a ? a : v > b ? b : v;

/* relación textual de las conexiones: alternativa sin <canvas> y descripción accesible */
export const conexiones = () => SEDES.map(s => ({ org: s.org, ciudad: s.ciudad, km: kmDe(VQ, unit(s.lat, s.lon)) }));

export function montarGlobo(box, { colores, reducido = () => false, fino = false, elegir = null }) {
  const cv = document.createElement('canvas'), fx = document.createElement('canvas');
  const ctx = cv.getContext('2d'), fxc = fx.getContext('2d');
  if (!ctx || !fxc) {
    box.classList.add('sin-lienzo');
    /* sin lienzo no hay imagen: la lista debe ser legible para los lectores de pantalla */
    box.removeAttribute('role'); box.removeAttribute('aria-label');
    box.innerHTML = `<ul class="globo-texto">${conexiones().map(c => `<li><b>Quito → ${c.ciudad}</b> (${c.org}): ${c.km.toLocaleString('es-EC')} km</li>`).join('')}</ul>`;
    return null;
  }
  /* la descripción del contenedor pasa al lienzo: el contenedor tiene ahora un botón y no puede ser una imagen */
  const desc = box.getAttribute('aria-label') || 'Globo terráqueo con las conexiones desde Quito';
  box.removeAttribute('role'); box.removeAttribute('aria-label');
  cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', desc); fx.setAttribute('aria-hidden', 'true');
  const centrar = document.createElement('button');
  centrar.type = 'button'; centrar.className = 'globo-centrar'; centrar.hidden = true; centrar.textContent = 'Centrar en Ecuador';
  box.replaceChildren(cv, fx, centrar);

  const n = SEDES.length, hl = new Float32Array(n), llegada = new Float32Array(n).fill(-1), reposoS = +box.dataset.reposo || REPOSO_S;
  const sprites = SEDES.map(s => brillo(rgb(colores[s.org].punto), 48)), spriteOro = brillo(rgb(ORO), 64);
  const pos = SEDES.map(() => ({ x: 0, y: 0, v: true })), cajas = SEDES.map(() => ({ x0: 0, y0: 0, x1: 0, y1: 0 }));
  const xy = ARCOS.map(() => new Float32Array((N_ARCO + 1) * 2)), largo = ARCOS.map(() => new Float32Array(N_ARCO + 1)), vis = ARCOS.map(() => new Uint8Array(N_ARCO + 1));
  let W = 0, H = 0, R0 = 0, cx = 0, cy = 0, dpr = 1, topeDpr = 2, fondo = null, sombra = null, gradMar = null, fuente = '', etq = [], etqQuito = null, etqGal = null, etqOc = [], junto = SEDES.map(() => false), q = [0, 0, 1];
  let raf = 0, ult = 0, reloj = 0, visto = false, lleno = false, pendiente = true, ent0 = null, anim = false, ultBase = -1, forzar = true, sucio = [];
  let giro = 0, cabeceo = 0, giroObj = 0, cabeceoObj = 0, sobre = null, fijado = null, costo = 0, lento = 0, cuadros = 0, ligero = false, impar = false;
  /* vista: centro actual, objetivo y transición; arrastre e inercia */
  let centro = INICIO.slice(), objetivo = INICIO.slice(), tran = null, arrastre = null, inercia = null, ultToque = -1e9, ambiente = 1, ultActividad = 0;
  /* geografía: llega aparte (assets/geo/mundo.json); hasta entonces se ve el globo con su retícula */
  let geo = null, aparicion = 0, ocLinea = 12, ocMueve = false, cajaGal = null, cajaQuito = null, cajaCentrar = null;
  const ocSi = OCEANOS.map(() => false), ocA = new Float32Array(OCEANOS.length), cajaOc = OCEANOS.map(() => null);
  const snap = v => Math.round(v * dpr) / dpr;
  let ultRes = null;
  const marcarRes = () => { const o = sobre ?? fijado; if (o !== ultRes) { ultRes = o; if (o) box.dataset.resaltado = o; else delete box.dataset.resaltado; } forzar = true; pedir(); };

  fetch(new URL('../../assets/geo/mundo.json', import.meta.url)).then(r => r.ok ? r.json() : Promise.reject(r.status)).then(d => {
    geo = { tierra: decodificar(d.tierra, d.q, true), lagos: decodificar(d.lagos, d.q), fronteras: decodificar(d.fronteras, d.q), ecuador: decodificar(d.ecuador, d.qe) };
    let m = 0; for (const k in geo) for (const g of geo[k]) m = Math.max(m, g.v.length / 3);
    TX = new Float32Array(m); TY = new Float32Array(m); TZ = new Float32Array(m);
    aparicion = quieto() ? 1 : 0; box.dataset.geo = '1'; forzar = true; pedir();
  }).catch(() => { box.dataset.geo = '0'; });
  let TX = new Float32Array(256), TY = new Float32Array(256), TZ = new Float32Array(256);

  /* ------------------------------------------------------------ medidas y elementos rasterizados una vez */
  function cacheFondo() {
    const m = Math.ceil(R0 + 2), c = document.createElement('canvas'); c.width = c.height = Math.ceil(2 * m * dpr); const g = c.getContext('2d'); g.scale(dpr, dpr);
    const gr = g.createRadialGradient(m - .3 * R0, m - .38 * R0, 0, m, m, R0 * 1.05);
    gr.addColorStop(0, MAR[0]); gr.addColorStop(.55, MAR[1]); gr.addColorStop(1, MAR[2]);
    g.beginPath(); g.arc(m, m, R0, 0, 2 * Math.PI); g.fillStyle = gr; g.fill(); fondo = { c, m };
    /* volumen: oscurecimiento del borde y luz suave arriba a la izquierda, encima del mapa */
    const s = document.createElement('canvas'); s.width = s.height = c.width; const h = s.getContext('2d'); h.scale(dpr, dpr);
    const bo = h.createRadialGradient(m, m, R0 * .55, m, m, R0); bo.addColorStop(0, 'rgba(3,7,20,0)'); bo.addColorStop(.7, 'rgba(3,7,20,.16)'); bo.addColorStop(1, 'rgba(3,7,20,.62)');
    h.beginPath(); h.arc(m, m, R0, 0, 2 * Math.PI); h.fillStyle = bo; h.fill();
    const luz = h.createRadialGradient(m - .38 * R0, m - .42 * R0, 0, m - .38 * R0, m - .42 * R0, R0 * .95); luz.addColorStop(0, 'rgba(255,246,225,.16)'); luz.addColorStop(.5, 'rgba(220,230,255,.05)'); luz.addColorStop(1, 'rgba(190,210,255,0)');
    h.fillStyle = luz; h.fill();
    h.lineWidth = 1.2; h.strokeStyle = 'rgba(160,195,255,.42)'; h.stroke(); sombra = s;
    gradMar = ctx.createRadialGradient(cx - .3 * R0, cy - .38 * R0, 0, cx, cy, R0 * 1.05); gradMar.addColorStop(0, MAR[0]); gradMar.addColorStop(.55, MAR[1]); gradMar.addColorStop(1, MAR[2]);
  }
  /* cada etiqueta se rasteriza una vez (contorno oscuro y texto) y luego solo se copia, alineada al píxel */
  function etiqueta(txt, font = fuente, color = TEXTO, borde = 4) {
    ctx.font = font; const m = ctx.measureText(txt), as = Math.ceil(m.fontBoundingBoxAscent || 13), de = Math.ceil(m.fontBoundingBoxDescent || 4), pad = 3;
    const c = document.createElement('canvas'); c.width = Math.ceil((m.width + 2 * pad) * dpr); c.height = Math.ceil((as + de + 2 * pad) * dpr); const g = c.getContext('2d'); g.scale(dpr, dpr);
    g.font = font; g.lineJoin = 'round'; if (borde) { g.lineWidth = borde; g.strokeStyle = FONDO; g.strokeText(txt, pad, pad + as); } g.fillStyle = color; g.fillText(txt, pad, pad + as);
    return { c, w: m.width, ox: pad, oy: pad + as, cw: c.width / dpr, ch: c.height / dpr };
  }
  function medirTextos() {
    fuente = `600 ${W < 340 ? 12 : 13}px Archivo, system-ui, sans-serif`;
    etq = SEDES.map(s => etiqueta(`${s.org} · ${s.ciudad}`)); etqQuito = etiqueta('Quito');
    etqGal = etiqueta('Galápagos', `italic 400 ${W < 340 ? 11.5 : 12.5}px Newsreader, Georgia, serif`, ORO_CLARO, 3);
    const fo = `500 ${W < 380 ? 9 : 10}px Archivo, system-ui, sans-serif`;
    etqOc = OCEANOS.map(o => o.t.map(p => etiqueta(p.split('').join('\u200A'), fo, 'rgba(176,196,240,.55)', 0))); ocLinea = W < 380 ? 12 : 13;
    /* con el globo en reposo: si una etiqueta no cabe junto a su punto, se corre y se aparta en vertical (decisión fija) */
    const M = matVista(...INICIO); proyectarArcos(M, R0); proyectarSedes(M, R0);
    junto = SEDES.map((s, i) => s.lado < 0 ? xEtiqueta(i) - etq[i].w < 4 : xEtiqueta(i) + etq[i].w > W - 4); forzar = true;
  }
  function medir() {
    const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return false;
    if (w === W && h === H && dpr === Math.min(devicePixelRatio || 1, topeDpr)) return true;
    W = w; H = h; dpr = Math.min(devicePixelRatio || 1, topeDpr); for (const c of [cv, fx]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); } sucio = [];
    /* el halo (radio + 26 px) cabe entero dentro del lienzo: antes se cortaba en línea recta arriba y abajo */
    R0 = Math.max(60, Math.min(W * .42, H / 2 - 22)); cx = W / 2; cy = H / 2; cajaCentrar = null; cacheFondo(); medirTextos(); return true;
  }

  /* ------------------------------------------------------------ proyección y recorte en el horizonte */
  /* transforma una pieza a la vista; devuelve cuántos vértices quedan delante (z > 0), 0 si ninguno */
  function transformar(g, A) {
    const v = g.v, nn = v.length / 3, c = g.cap, zc = A[6] * c[0] + A[7] * c[1] + A[8] * c[2], th = Math.acos(acotar(zc, -1, 1));
    if (th - c[3] > Math.PI / 2 + .01) return 0;
    let delante = 0;
    for (let k = 0; k < nn; k++) { const x = v[k * 3], y = v[k * 3 + 1], z = v[k * 3 + 2];
      TX[k] = A[0] * x + A[1] * y + A[2] * z; TY[k] = A[3] * x + A[4] * y + A[5] * z; const Z = TZ[k] = A[6] * x + A[7] * y + A[8] * z; if (Z > 0) delante++; }
    return delante;
  }
  const envolver = d => d > Math.PI ? d - 2 * Math.PI : d <= -Math.PI ? d + 2 * Math.PI : d;
  /* contorno de un polígono recortado a la cara visible. Lo que queda detrás se lleva al borde del disco siguiendo su
     acimut (una retracción continua de la esfera sobre el hemisferio visible): el relleno «nonzero» da entonces la parte
     visible del lado del anillo que no contiene el antípoda del centro. Si el polígono sí lo contiene (giro −1 alrededor
     del eje de la vista, con anillos antihorarios), hay que invertirlo: se devuelve 'inv'. */
  function anillo(g, A, R, P) {
    const nn = g.v.length / 3, delante = transformar(g, A); if (!delante) return 0;
    const X = k => cx + R * TX[k], Y = k => cy - R * TY[k];
    if (delante === nn) { P.moveTo(X(0), Y(0)); for (let k = 1; k < nn; k++) P.lineTo(X(k), Y(k)); P.closePath(); return 1; }
    let s = 0; while (TZ[s] <= 0) s++;
    let ang = 0, giroTotal = 0, aPrev = Math.atan2(TY[s], TX[s]);
    P.moveTo(X(s), Y(s));
    for (let i = 1; i <= nn; i++) {
      const j = (s + i - 1) % nn, k = (s + i) % nn, zj = TZ[j], zk = TZ[k], ak = Math.atan2(TY[k], TX[k]);
      giroTotal += envolver(ak - aPrev); aPrev = ak;
      if (zj > 0 && zk > 0) P.lineTo(X(k), Y(k));
      else if (zj > 0) { const t = zj / (zj - zk), hx = TX[j] + (TX[k] - TX[j]) * t, hy = TY[j] + (TY[k] - TY[j]) * t, d = Math.hypot(hx, hy) || 1;
        P.lineTo(cx + R * hx / d, cy - R * hy / d); ang = Math.atan2(hy, hx);
        const dd = envolver(ak - ang); if (dd) { P.arc(cx, cy, R, -ang, -(ang + dd), dd > 0); ang += dd; } }
      else if (zk <= 0) { const dd = envolver(ak - ang); if (dd) { P.arc(cx, cy, R, -ang, -(ang + dd), dd > 0); ang += dd; } }
      else { const t = zj / (zj - zk), hx = TX[j] + (TX[k] - TX[j]) * t, hy = TY[j] + (TY[k] - TY[j]) * t, ai = Math.atan2(hy, hx), dd = envolver(ai - ang);
        if (dd) P.arc(cx, cy, R, -ang, -(ang + dd), dd > 0); P.lineTo(X(k), Y(k)); }
    }
    P.closePath();
    return Math.round(giroTotal / (2 * Math.PI)) === -1 ? 'inv' : 1;
  }
  /* rellena una capa de polígonos: un solo camino (sin costuras entre piezas vecinas) y, aparte, los invertidos */
  function rellenar(lista, A, R, estilo) {
    const P = new Path2D(); let hay = false;
    for (const g of lista) { const T = new Path2D(), r = anillo(g, A, R, T); if (!r) continue;
      if (r === 'inv') { const I = new Path2D(); I.arc(cx, cy, R, 0, 2 * Math.PI); I.addPath(T); ctx.fillStyle = estilo; ctx.fill(I, 'evenodd'); }
      else { P.addPath(T); hay = true; } }
    if (hay) { ctx.fillStyle = estilo; ctx.fill(P); }
  }
  /* líneas recortadas en el horizonte (los extremos no saltan al girar); cerrado: anillo; corte: tramos que no se trazan */
  function trazar(g, A, R, P, cerrado = false) {
    const nn = g.v.length / 3; if (!transformar(g, A)) return; const corte = g.corte; let abierto = false;
    const fin = cerrado ? nn : nn - 1;
    for (let i = 0; i < fin; i++) { const j = i, k = (i + 1) % nn;
      if (corte && corte[j]) { abierto = false; continue; }
      const zj = TZ[j], zk = TZ[k];
      if (zj <= 0 && zk <= 0) { abierto = false; continue; }
      let x0 = TX[j], y0 = TY[j], x1 = TX[k], y1 = TY[k];
      if (zj <= 0) { const t = zj / (zj - zk); x0 += (x1 - x0) * t; y0 += (y1 - y0) * t; const d = Math.hypot(x0, y0) || 1; x0 /= d; y0 /= d; abierto = false; }
      else if (zk <= 0) { const t = zj / (zj - zk); x1 = x0 + (x1 - x0) * t; y1 = y0 + (y1 - y0) * t; const d = Math.hypot(x1, y1) || 1; x1 /= d; y1 /= d; }
      if (!abierto) P.moveTo(cx + R * x0, cy - R * y0);
      P.lineTo(cx + R * x1, cy - R * y1); abierto = zk > 0;
    }
  }
  /* arcos elevados: visibles por delante del globo o fuera de su silueta */
  function proyectarArcos(M, R) {
    for (let i = 0; i < n; i++) { const a = ARCOS[i], o = xy[i], L = largo[i], V = vis[i];
      for (let k = 0; k <= N_ARCO; k++) { const x = a[k * 3], y = a[k * 3 + 1], z = a[k * 3 + 2], X = M[0] * x + M[1] * y + M[2] * z, Y = M[3] * x + M[4] * y + M[5] * z, Z = M[6] * x + M[7] * y + M[8] * z;
        o[k * 2] = cx + R * X; o[k * 2 + 1] = cy - R * Y; V[k] = Z > 0 || X * X + Y * Y > 1 ? 1 : 0;
        L[k] = k ? L[k - 1] + Math.hypot(o[k * 2] - o[k * 2 - 2], o[k * 2 + 1] - o[k * 2 - 1]) : 0; } }
  }
  function proyectarSedes(M, R) {
    for (let i = 0; i < n; i++) { const a = ARCOS[i], k = N_ARCO * 3, x = a[k], y = a[k + 1], z = a[k + 2], e = Math.hypot(x, y, z);
      const X = (M[0] * x + M[1] * y + M[2] * z) / e, Y = (M[3] * x + M[4] * y + M[5] * z) / e, Z = (M[6] * x + M[7] * y + M[8] * z) / e;
      pos[i].x = cx + R * X; pos[i].y = cy - R * Y; pos[i].v = Z > .02; }
    q = [cx + R * (M[0] * VQ[0] + M[1] * VQ[1] + M[2] * VQ[2]), cy - R * (M[3] * VQ[0] + M[4] * VQ[1] + M[5] * VQ[2]), M[6] * VQ[0] + M[7] * VQ[1] + M[8] * VQ[2]];
  }
  /* rejilla de 5 × 3 puntos sobre la caja agrandada en m px: todos dentro del disco (a 5 px del borde), en agua y a más de
     1° del ecuador. Cada punto se devuelve a la esfera con la traspuesta de la matriz de vista */
  function enAgua(M, R, b, m) { const x0 = b[0] - m, y0 = b[1] - m, ax = b[2] - b[0] + 2 * m, ay = b[3] - b[1] + 2 * m, lim = Math.pow((R - 5) / R, 2);
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 2; j++) { const X = (x0 + ax * i / 4 - cx) / R, Y = (cy - y0 - ay * j / 2) / R, s = X * X + Y * Y; if (s > lim) return false;
      const Z = Math.sqrt(1 - s), la = Math.asin(acotar(M[2] * X + M[5] * Y + M[8] * Z, -1, 1)) / RAD;
      if (Math.abs(la) < 1 || enTierra(geo.tierra, Math.atan2(M[1] * X + M[4] * Y + M[7] * Z, M[0] * X + M[3] * Y + M[6] * Z) / RAD, la)) return false; }
    return true; }
  /* ni sobre otros rótulos (los del cuadro anterior bastan) ni bajo el botón «Centrar en Ecuador» cuando está a la vista */
  const choca = (b, m, c) => !!c && b[0] - m < c[2] && c[0] < b[2] + m && b[1] - m < c[3] && c[1] < b[3] + m;
  function despejado(b, m) {
    for (const c of cajas) if (c.x1 > 0 && choca(b, m, [c.x0, c.y0, c.x1, c.y1])) return false;
    return !choca(b, m, cajaGal) && !choca(b, m, cajaQuito) && !choca(b, m, cajaBoton()); }
  /* caja del botón en el lienzo, medida una vez cada vez que aparece (o tras cambiar de tamaño) */
  function cajaBoton() { if (centrar.hidden) return null;
    if (!cajaCentrar) { const a = centrar.getBoundingClientRect(), c = cv.getBoundingClientRect(); cajaCentrar = [a.left - c.left, a.top - c.top, a.right - c.left, a.bottom - c.top]; }
    return cajaCentrar; }
  function xEtiqueta(i) { const s = SEDES[i];
    /* ONU y OEA comparten esquina: ambas etiquetas se alinean a la izquierda del par de puntos */
    const x0 = (s.org === 'ONU' || s.org === 'OEA') && pos[0].v && pos[1].v ? Math.min(pos[0].x, pos[1].x) : pos[i].x; return s.lado < 0 ? x0 - 11 : x0 + 10; }
  function punto(o, L, s) { /* punto a la fracción s del largo del arco */ const T = L[N_ARCO] * s; let k = 1; while (k < N_ARCO && L[k] < T) k++;
    const t = (T - L[k - 1]) / ((L[k] - L[k - 1]) || 1); return [o[k * 2 - 2] + (o[k * 2] - o[k * 2 - 2]) * t, o[k * 2 - 1] + (o[k * 2 + 1] - o[k * 2 - 1]) * t, k]; }

  const quieto = () => reducido();
  function progreso(i) { if (quieto()) return 1; if (ent0 === null) return 0; return acotar((reloj - ent0 - .25 - .18 * i) / 1.5, 0, 1); }
  const FIN_ENTRADA = .25 + .18 * (SEDES.length - 1) + 1.5 + 1;

  /* ------------------------------------------------------------ dibujo de la capa base */
  function matriz(t, esc) {
    const mov = !quieto(), am = ambiente;
    const sway = mov ? am * VAIVEN * RAD * Math.sin(2 * Math.PI * t / T_VAIVEN) : 0, pitchA = mov ? am * CABECEO * RAD * Math.sin(2 * Math.PI * t / T_CABECEO + 1.3) : 0;
    return mul(rot([0, 1, 0], giro * RAD), mul(rot([1, 0, 0], pitchA + cabeceo * RAD), mul(matVista(centro[0], centro[1]), rot(VQ, sway))));
  }
  function dibujarBase() {
    const mov = !quieto(), t = mov ? reloj : 0, dtB = ultBase < 0 ? 1 : reloj - ultBase; ultBase = reloj; forzar = false;
    const esc = mov ? 1 + ambiente * RESPIRO * Math.sin(2 * Math.PI * t / T_RESPIRO + .7) : 1, R = R0 * esc, M = matriz(t, esc);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    /* halo con paralaje: se corre al revés que la inclinación, como un plano más lejano */
    const hr = Math.min((R0 + 26) * (1 + (esc - 1) * .5), Math.min(W, H) / 2 - 1 - Math.max(Math.abs(giro), Math.abs(cabeceo)) * 1.1), hx = cx - giro * 1.1, hy = cy + cabeceo * 1.1, halo = ctx.createRadialGradient(hx, hy, R0 * .9, hx, hy, hr);
    halo.addColorStop(0, 'rgba(96,150,255,.22)'); halo.addColorStop(.35, 'rgba(96,150,255,.08)'); halo.addColorStop(1, 'rgba(96,150,255,0)'); ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(hx, hy, hr, 0, 2 * Math.PI); ctx.fill();
    const m = fondo.m * esc; ctx.drawImage(fondo.c, cx - m, cy - m, 2 * m, 2 * m);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    let P = new Path2D(); for (const g of RETICULA) trazar(g, M, R, P); ctx.strokeStyle = 'rgba(150,180,235,.12)'; ctx.lineWidth = .7; ctx.stroke(P);
    if (geo) {
      ctx.globalAlpha = aparicion;
      rellenar(geo.tierra, M, R, TIERRA);
      rellenar(geo.lagos, M, R, gradMar);
      P = new Path2D(); for (const g of geo.tierra) trazar(g, M, R, P, true); ctx.strokeStyle = COSTA; ctx.lineWidth = .7; ctx.stroke(P);
      P = new Path2D(); for (const g of geo.fronteras) trazar(g, M, R, P); ctx.strokeStyle = FRONTERA; ctx.lineWidth = .6; ctx.stroke(P);
      rellenar(geo.ecuador, M, R, ORO);
      P = new Path2D(); for (const g of geo.ecuador) trazar(g, M, R, P, true); ctx.strokeStyle = ORO_CLARO; ctx.lineWidth = .9; ctx.stroke(P);
      ctx.globalAlpha = 1;
    }
    /* línea ecuatorial: discontinua y dorada, atraviesa Ecuador */
    P = new Path2D(); trazar(ECUATOR, M, R, P); ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(230,197,122,.55)'; ctx.lineWidth = 1; ctx.stroke(P); ctx.setLineDash([]);
    ctx.drawImage(sombra, cx - m, cy - m, 2 * m, 2 * m);
    /* rótulos de los océanos: tenues y en dos líneas, solo si la caja entera (con margen) cae en agua, dentro del disco y
       lejos de la línea ecuatorial, sin pisar otros rótulos ni el botón; para que no parpadeen con el vaivén, aparecen con
       3 px de holgura y se retiran solo al tocar algo. Aparecen y se desvanecen con suavidad y se atenúan hacia el borde */
    ocMueve = false;
    OCEANOS.forEach((o, i) => { const v = unit(o.lat, o.lon), X = dot(M.slice(0, 3), v), Y = dot(M.slice(3, 6), v), Z = dot(M.slice(6, 9), v), [e1, e2] = etqOc[i];
      const x = cx + R * X, b1 = cy - R * Y - ocLinea / 2 + 3.5, w = Math.max(e1.w, e2.w), caja = [x - w / 2, b1 - (e1.oy - e1.ox), x + w / 2, b1 + ocLinea + 1];
      const m = ocSi[i] ? 0 : 3; ocSi[i] = !!geo && Z >= .25 && despejado(caja, m) && enAgua(M, R, caja, m);
      const meta = ocSi[i] ? acotar((Z - .25) / .25, 0, 1) : 0; ocA[i] = mov ? ocA[i] + (meta - ocA[i]) * (1 - Math.exp(-dtB / .3)) : meta;
      if (Math.abs(meta - ocA[i]) < .01) ocA[i] = meta; else ocMueve = true; cajaOc[i] = ocA[i] < .01 ? null : caja; if (!cajaOc[i]) return;
      ctx.globalAlpha = ocA[i] * aparicion; ctx.drawImage(e1.c, snap(x - e1.w / 2 - e1.ox), snap(b1 - e1.oy), e1.cw, e1.ch); ctx.drawImage(e2.c, snap(x - e2.w / 2 - e2.ox), snap(b1 + ocLinea - e2.oy), e2.cw, e2.ch); });
    ctx.globalAlpha = 1;
    proyectarArcos(M, R); proyectarSedes(M, R);
    /* Galápagos: rótulo arriba a la izquierda del archipiélago, sobre la línea ecuatorial (debajo chocaba con el de la CAN
       al girar el globo) y sin salirse del lienzo */
    cajaGal = null;
    { const v = unit(...GALAPAGOS), Z = dot(M.slice(6, 9), v); if (Z > .2 && geo) { const X = dot(M.slice(0, 3), v), Y = dot(M.slice(3, 6), v), e = etqGal, x = Math.max(4, cx + R * X - e.w - 8), y = cy - R * Y - 9;
      ctx.globalAlpha = acotar((Z - .2) / .25, 0, 1) * aparicion; ctx.drawImage(e.c, snap(x - e.ox), snap(y - e.oy), e.cw, e.ch);
      /* las islas miden pocos píxeles: un anillo dorado fino las señala sin tapar su forma */
      ctx.beginPath(); ctx.arc(cx + R * X, cy - R * Y, Math.max(6, R * .028), 0, 2 * Math.PI); ctx.strokeStyle = ORO; ctx.lineWidth = 1; ctx.stroke(); ctx.globalAlpha = 1; cajaGal = [x - 2, y - 11, x + e.w + 2, y + 4]; } }
    let D = 0; for (let i = 0; i < n; i++) D = Math.max(D, hl[i]);
    /* arcos: aparición progresiva y luz suave del organismo señalado, que se dibuja encima */
    const orden = [...Array(n).keys()].sort((a, b) => hl[a] - hl[b]);
    for (const i of orden) { const p = progreso(i); if (p <= 0) continue; const o = xy[i], L = largo[i], V = vis[i], T = L[N_ARCO] * p, h = hl[i], dim = Math.max(0, D - h);
      const A = new Path2D(); let abierto = false;
      for (let k = 0; k <= N_ARCO; k++) { if (k && L[k] >= T) { if (V[k] && abierto) { const [ex, ey] = punto(o, L, p); A.lineTo(ex, ey); } break; }
        if (!V[k]) { abierto = false; continue; } if (abierto) A.lineTo(o[k * 2], o[k * 2 + 1]); else { A.moveTo(o[k * 2], o[k * 2 + 1]); abierto = true; } }
      const col = colores[SEDES[i].org].arco;
      if (h > .01) { ctx.globalAlpha = .22 * h; ctx.strokeStyle = col; ctx.lineWidth = 6; ctx.stroke(A); }
      ctx.globalAlpha = .92 - .5 * dim + .08 * h; ctx.strokeStyle = col; ctx.lineWidth = 1.6 + h; ctx.stroke(A);
      if (p >= 1 && llegada[i] < 0 && mov) llegada[i] = reloj; }
    ctx.globalAlpha = 1;
    /* sedes: brillo al llegar su conexión y al señalarlas */
    for (let i = 0; i < n; i++) { const { x, y, v } = pos[i]; if (!v) continue; const h = hl[i], dim = Math.max(0, D - h);
      const fl = llegada[i] >= 0 && mov ? Math.max(0, 1 - (reloj - llegada[i]) / .9) : 0, gl = Math.max(h * .75, fl * .6);
      if (gl > .01) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = gl; const r = 15 + 5 * h; ctx.drawImage(sprites[i], x - r, y - r, 2 * r, 2 * r); ctx.globalCompositeOperation = 'source-over'; }
      ctx.globalAlpha = 1 - .3 * dim; ctx.beginPath(); ctx.arc(x, y, 4.5 + h, 0, 2 * Math.PI); ctx.fillStyle = colores[SEDES[i].org].punto; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = FONDO; ctx.stroke(); }
    /* Quito: brillo dorado que respira despacio (el pulso que se expande va en la capa de efectos) */
    if (q[2] > 0) {
      /* brillo contenido: el territorio dorado de Ecuador debe seguir viéndose alrededor del punto */
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = mov ? .2 + .06 * Math.sin(2 * Math.PI * reloj / 3.2) : .2; ctx.drawImage(spriteOro, q[0] - 13, q[1] - 13, 26, 26); ctx.globalCompositeOperation = 'source-over';
      if (!mov) { ctx.globalAlpha = .55; ctx.beginPath(); ctx.arc(q[0], q[1], 10, 0, 2 * Math.PI); ctx.strokeStyle = ORO_CLARO; ctx.lineWidth = 1.2; ctx.stroke(); }
      ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(q[0], q[1], 3.8, 0, 2 * Math.PI); ctx.fillStyle = MARFIL; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = FONDO; ctx.stroke();
    }
    /* etiquetas: siempre legibles y dentro del recuadro */
    for (let i = 0; i < n; i++) { if (!pos[i].v) { cajas[i] = { x0: -1, y0: -1, x1: -1, y1: -1 }; continue; }
      const s = SEDES[i], e = etq[i], dim = Math.max(0, D - hl[i]); let x = xEtiqueta(i); x = s.lado < 0 ? Math.max(4 + e.w, x) : Math.min(W - 4 - e.w, x);
      const y = acotar(pos[i].y + (junto[i] ? s.dyJunto : s.dy), 14, H - 6), x0 = s.lado < 0 ? x - e.w : x; cajas[i] = { x0: x0 - 3, y0: y - 13, x1: x0 + e.w + 3, y1: y + 4 };
      ctx.globalAlpha = 1 - .35 * dim; ctx.drawImage(e.c, snap(x0 - e.ox), snap(y - e.oy), e.cw, e.ch); }
    /* «Quito» a la derecha del punto: a la izquierda quedan las Galápagos y el rótulo de Lima */
    ctx.globalAlpha = 1; cajaQuito = null; if (q[2] > 0) { ctx.drawImage(etqQuito.c, snap(q[0] + 11 - etqQuito.ox), snap(q[1] + 4 - etqQuito.oy), etqQuito.cw, etqQuito.ch); cajaQuito = [q[0] - 7, q[1] - 8, q[0] + 14 + etqQuito.w, q[1] + 8]; }
    /* botón para volver al encuadre: solo cuando la vista se ha apartado de él */
    const lejos = angulo(unit(...centro), unit(...objetivo)) > 4 && !tran; if (centrar.hidden === lejos) { centrar.hidden = !lejos; cajaCentrar = null; }
    /* solo para las pruebas (data-cajas en el contenedor): cajas de todos los rótulos, del botón y del disco */
    if (box.dataset.cajas !== undefined) box.dataset.cajas = JSON.stringify({ W, H, R, cx, cy, sedes: cajas.filter(c => c.x1 > 0).map(c => [c.x0, c.y0, c.x1, c.y1]), gal: cajaGal, quito: cajaQuito, oceanos: cajaOc, boton: cajaBoton() });
  }

  /* ------------------------------------------------------------ efectos: se borran solo los recuadros del cuadro anterior */
  function dibujarFx() {
    fxc.setTransform(dpr, 0, 0, dpr, 0, 0); for (const [x, y, w, h] of sucio) fxc.clearRect(x, y, w, h); sucio = []; if (quieto() || ambiente < .05) return;
    let D = 0; for (let i = 0; i < n; i++) D = Math.max(D, hl[i]);
    fxc.globalCompositeOperation = 'lighter';
    /* partículas: una por conexión, de ida y de vuelta, con estela corta */
    for (let i = 0; i < n; i++) { if (llegada[i] < 0) continue; const per = 6 + .7 * i, tr = 3, tl = reloj - llegada[i] - .6 - .55 * i; if (tl < 0) continue;
      const ciclo = Math.floor(tl / per), tau = tl - ciclo * per; if (tau > tr) continue; const u = suave(tau / tr), ida = ciclo % 2 === 0;
      const a = ambiente * Math.min(1, tau / .35, (tr - tau) / .5) * (1 - .5 * Math.max(0, D - hl[i])) * (.75 + .25 * hl[i]), sp = sprites[i], pasos = ligero ? 2 : 4;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let k = pasos; k >= 0; k--) { const s = acotar(u - (ida ? 1 : -1) * k * .018, 0, 1), [x, y, kk] = punto(xy[i], largo[i], ida ? s : 1 - s); if (!vis[i][kk]) continue; const r = (k ? 5.5 - k * .8 : 7);
        fxc.globalAlpha = a * (k ? .5 * Math.pow(.6, k) : 1); fxc.drawImage(sp, x - r, y - r, 2 * r, 2 * r); x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); }
      if (x1 > x0) sucio.push([x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4]); }
    fxc.globalCompositeOperation = 'source-over';
    /* pulso dorado sobre Quito */
    if (q[2] > 0) { const f = (reloj % 3.2) / 3.2; fxc.globalAlpha = ambiente * .55 * (1 - f) * (1 - f); fxc.beginPath(); fxc.arc(q[0], q[1], 5 + 15 * salida(f), 0, 2 * Math.PI); fxc.strokeStyle = ORO; fxc.lineWidth = 1.4; fxc.stroke();
      sucio.push([q[0] - 27, q[1] - 27, 54, 54]); }
    fxc.globalAlpha = 1;
  }

  /* ------------------------------------------------------------ vista: límite elástico, transiciones, inercia y vuelta */
  /* aparta el centro de la vista hacia Quito si se aleja más del límite (elástico durante el arrastre, firme si no) */
  function limitar(c, elastico) {
    const v = unit(...c), d = angulo(v, VQ); if (d <= LIMITE_QUITO) return c;
    const dm = elastico ? LIMITE_QUITO + (d - LIMITE_QUITO) * .3 : LIMITE_QUITO, r = aLatLon(norma(slerp(VQ, v, dm / d)));
    return [acotar(r[0], -70, 70), r[1]];
  }
  function irA(dest, inmediato) {
    objetivo = dest.slice(); inercia = null;
    if (inmediato || quieto()) { centro = dest.slice(); tran = null; } else tran = { de: centro.slice(), a: dest.slice(), t0: reloj, dur: .6 + angulo(unit(...centro), unit(...dest)) / 90 };
    forzar = true; pedir();
  }
  function avanzarVista(dt) {
    let cambia = false;
    if (tran) { const u = acotar((reloj - tran.t0) / tran.dur, 0, 1), e = suave(u); centro = aLatLon(norma(slerp(unit(...tran.de), unit(...tran.a), e))); cambia = true; if (u >= 1) { centro = tran.a.slice(); tran = null; } }
    else if (inercia && !arrastre) { const f = Math.exp(-dt / .35); inercia.vx *= f; inercia.vy *= f; centro = limitar([centro[0] + inercia.vy * dt, centro[1] + inercia.vx * dt], false); cambia = true;
      if (Math.abs(inercia.vx) + Math.abs(inercia.vy) < .5) inercia = null; }
    else if (!arrastre && !tran && reloj - ultToque > VUELTA_S && !quieto() && !sobreGlobo && angulo(unit(...centro), unit(...objetivo)) > .3) irA(objetivo);
    return cambia;
  }

  /* ------------------------------------------------------------ bucle: solo con el globo visible */
  const activo = () => visto && document.visibilityState === 'visible';
  const marcar = on => { if (on !== anim) { anim = on; box.dataset.anim = on ? '1' : '0'; } };
  function cuadro(now) {
    raf = 0; if (!activo() || !medir()) { ult = 0; marcar(false); return; }
    const dt = ult ? Math.min(now - ult, 50) / 1000 : 1 / 60; ult = now; const mov = !quieto();
    reloj += dt;
    if (mov) { if (pendiente && lleno) { pendiente = false; ent0 = reloj; llegada.fill(-1); forzar = true; } }
    else if (pendiente && lleno) { pendiente = false; ent0 = -1e9; }
    /* el ambiente se apaga tras un rato sin interacción y se enciende al volver */
    const quiereAmb = mov && reloj - ultActividad < reposoS ? 1 : 0, amb0 = ambiente;
    ambiente += (quiereAmb - ambiente) * (1 - Math.exp(-dt / .9)); if (Math.abs(quiereAmb - ambiente) < .005) ambiente = quiereAmb;
    if (geo && aparicion < 1) { aparicion = mov ? Math.min(1, aparicion + dt / .6) : 1; forzar = true; }
    const k = mov ? 1 - Math.exp(-dt / .14) : 1, kc = mov ? 1 - Math.exp(-dt / .35) : 1, obj = sobre ?? fijado; let quietos = true;
    for (let i = 0; i < n; i++) { const o = SEDES[i].org === obj ? 1 : 0; hl[i] += (o - hl[i]) * k; if (Math.abs(o - hl[i]) > .004) quietos = false; else hl[i] = o; }
    giro += (giroObj - giro) * kc; cabeceo += (cabeceoObj - cabeceo) * kc; if (Math.abs(giroObj - giro) + Math.abs(cabeceoObj - cabeceo) > .01) quietos = false;
    const vistaCambia = avanzarVista(dt) || !!arrastre;
    const entrando = ent0 !== null && reloj - ent0 < FIN_ENTRADA, ambVivo = ambiente > 0 || amb0 > 0;
    /* con solo el movimiento ambiental, el mapa se redibuja a 10 cuadros por segundo: el vaivén mueve el borde menos de
       0,5 px por cuadro (imperceptible) y así se ahorra en torno al 20 % de CPU; gestos y transiciones van a ritmo completo */
    impar = !impar; const t0 = performance.now();
    if (!mov || forzar || ocMueve || !quietos || entrando || vistaCambia || (ambVivo && reloj - ultBase >= .1)) dibujarBase();
    if (!(ligero && impar)) dibujarFx();
    /* si el equipo no da abasto (más de 6 ms de dibujo o menos de unos 45 cuadros por segundo, de media), los efectos
       pasan a 30 cuadros por segundo y las estelas se acortan */
    const c = performance.now() - t0; costo = costo ? costo * .95 + c * .05 : c; lento = lento ? lento * .95 + dt * 50 : dt * 1000;
    if (++cuadros > 90 && !ligero && (costo > 6 || lento > 22)) { ligero = true; cuadros = 0; }
    /* segundo escalón, si aun ligero sigue lento: se dibuja a 1,25 px por punto (antes hasta 2). Nunca se vuelve a subir */
    else if (ligero && cuadros > 90 && topeDpr > 1.25 && (devicePixelRatio || 1) > 1.25 && (costo > 8 || lento > 26)) { topeDpr = 1.25; box.dataset.densidad = 'reducida'; medir(); forzar = true; }
    /* tras un arrastre, el bucle sigue hasta que llega la vuelta al encuadre (o hasta que el cursor deja el globo) */
    const esperaVuelta = mov && !arrastre && reloj - ultToque <= VUELTA_S + .1 && angulo(unit(...centro), unit(...objetivo)) > .3;
    const sigue = (mov && (ambVivo || entrando)) || !quietos || tran || inercia || arrastre || (geo && aparicion < 1) || esperaVuelta || ocMueve;
    if (sigue) { raf = requestAnimationFrame(cuadro); marcar(mov && ambiente > .5); } else { ult = 0; marcar(false); if (sucio.length) dibujarFx(); }
  }
  function pedir() { if (!raf && activo()) raf = requestAnimationFrame(cuadro); }
  function parar() { if (raf) cancelAnimationFrame(raf); raf = 0; ult = 0; marcar(false); }
  const actividad = () => { ultActividad = reloj; pedir(); };

  const io = new IntersectionObserver(es => { const e = es[es.length - 1]; visto = e.isIntersecting; lleno = e.intersectionRatio >= .3 || (visto && e.boundingClientRect.height > innerHeight * .6);
    if (visto) pedir(); else parar(); }, { threshold: [0, .3, .6] }); io.observe(box);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pedir(); else parar(); });
  new ResizeObserver(() => { if (medir()) { forzar = true; pedir(); } }).observe(box);
  document.fonts?.load('600 13px Archivo').then(() => { if (W) { medirTextos(); pedir(); } }).catch(() => {});

  /* ------------------------------------------------------------ interacción */
  const zona = box.parentElement || box;
  let sobreGlobo = false;
  const sedeEn = (x, y) => { for (let i = 0; i < n; i++) { if (!pos[i].v) continue; const c = cajas[i]; if (Math.hypot(x - pos[i].x, y - pos[i].y) < 16 || (x >= c.x0 && x <= c.x1 && y >= c.y0 && y <= c.y1)) return SEDES[i].org; } return null; };
  const enDisco = (x, y) => Math.hypot(x - cx, y - cy) <= R0 * 1.04;
  /* computadora: inclinación hacia el cursor y luz sobre el organismo señalado */
  zona.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || arrastre) return; const r = box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; actividad();
    if (fino && !quieto()) { giroObj = acotar((x - r.width / 2) / (r.width / 2), -1, 1) * GIRO_CURSOR; cabeceoObj = acotar((y - r.height / 2) / (r.height / 2), -1, 1) * CABECEO_CURSOR; }
    const dentro = x >= 0 && y >= 0 && x <= r.width && y <= r.height, s = dentro ? sedeEn(x, y) : null;
    sobreGlobo = dentro && enDisco(x, y); box.style.cursor = s && elegir ? 'pointer' : sobreGlobo ? 'grab' : '';
    if (s !== sobre) { sobre = s; marcarRes(); } else if (!quieto()) pedir(); }, { passive: true });
  zona.addEventListener('pointerleave', () => { giroObj = cabeceoObj = 0; sobre = null; sobreGlobo = false; marcarRes(); });
  /* arrastre: el ratón gira en las dos direcciones; el dedo, solo en horizontal (touch-action: pan-y en el CSS) */
  box.addEventListener('pointerdown', e => {
    if (e.button > 0 || !W || e.target === centrar) return; const r = box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (!enDisco(x, y) && !sedeEn(x, y)) return;
    arrastre = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), c0: centro.slice(), movido: false, vx: 0, vy: 0, tactil: e.pointerType !== 'mouse' };
    tran = null; inercia = null; actividad();
  });
  box.addEventListener('pointermove', e => {
    if (!arrastre || e.pointerId !== arrastre.id) return; const dx = e.clientX - arrastre.x0, dy = arrastre.tactil ? 0 : e.clientY - arrastre.y0;
    if (!arrastre.movido) { if (Math.hypot(dx, e.clientY - arrastre.y0) < 6) return; arrastre.movido = true; try { box.setPointerCapture(e.pointerId); } catch (_) {} box.style.cursor = 'grabbing'; }
    const grados = 57.3 / R0 * .9, ahora = performance.now(), dtm = Math.max(1, ahora - arrastre.t);
    const nuevo = limitar([acotar(arrastre.c0[0] + dy * grados, -70, 70), arrastre.c0[1] - dx * grados], true);
    arrastre.vx = .7 * arrastre.vx + .3 * (nuevo[1] - centro[1]) / dtm * 1000; arrastre.vy = .7 * arrastre.vy + .3 * (nuevo[0] - centro[0]) / dtm * 1000;
    centro = nuevo; arrastre.t = ahora; ultToque = reloj; forzar = true; pedir();
  });
  const soltar = e => {
    if (!arrastre || e.pointerId !== arrastre.id) return; const a = arrastre; arrastre = null; ultToque = reloj; box.style.cursor = '';
    if (!a.movido) { /* toque o clic sin arrastre: elige el organismo de esa sede (o lo quita si ya estaba elegido) */
      const r = box.getBoundingClientRect(), s = sedeEn(e.clientX - r.left, e.clientY - r.top); if (s && elegir && e.type === 'pointerup') elegir(s === fijado ? 'all' : s); return; }
    const fuera = angulo(unit(...centro), VQ) > LIMITE_QUITO;
    if (fuera) { irA(limitar(centro, false)); objetivo = objetivoBase(); }
    /* sin inercia si el puntero llevaba quieto un momento antes de soltar */
    else if (!quieto() && performance.now() - a.t < 80 && Math.abs(a.vx) + Math.abs(a.vy) > 8) inercia = { vx: acotar(a.vx, -160, 160), vy: acotar(a.vy, -160, 160) };
    forzar = true; pedir();
  };
  /* en la ventana: un botón soltado fuera del globo (antes de capturar el puntero) también termina el arrastre */
  addEventListener('pointerup', soltar); addEventListener('pointercancel', soltar);
  const objetivoBase = () => fijado && ENCUADRE[fijado] ? ENCUADRE[fijado] : INICIO;
  centrar.addEventListener('click', () => { ultToque = -1e9; irA(objetivoBase()); actividad(); });

  return {
    /* al entrar en la Sala internacional: las conexiones vuelven a trazarse cuando el globo está a la vista */
    entrar() { pendiente = true; ent0 = null; llegada.fill(-1); forzar = true; centro = objetivoBase().slice(); objetivo = centro.slice(); tran = null; inercia = null; actividad(); },
    /* organismo resaltado desde fuera (filtro o botón señalado); null para ninguno */
    resaltar(org) { sobre = org || null; actividad(); marcarRes(); },
    /* organismo elegido en el filtro: queda resaltado y el globo encuadra su conexión con Quito */
    fijar(org) { fijado = org || null; actividad(); irA(objetivoBase()); marcarRes(); },
    refrescar() { forzar = true; if (quieto()) { giro = cabeceo = giroObj = cabeceoObj = 0; tran = null; inercia = null; centro = objetivo.slice(); }
      else if (ent0 !== null && ent0 < -1e8) { ent0 = reloj - 10; llegada.fill(reloj - 10); } actividad(); }
  };
}

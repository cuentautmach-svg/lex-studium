/* npm run test:usuario (o LEX_URL=https://… npm run test:usuario). Recorrido «como usuario real» de Lex Studium con Playwright (Chromium virtual: nada aquí mide un teléfono físico).
   Incluye las comprobaciones de las skills interrupt-ui (interrumpir transiciones), break-ui (estados vacíos, fallos de datos,
   nombres largos plausibles), mobile-native y gestures (objetivos táctiles, desbordes) y review-animations (movimiento reducido). */
import { iniciar, devices } from './apoyo-pruebas.mjs';
const { base, check, grupo, pagina, pulsar, fin } = await iniciar();
const MOVIL = devices['Pixel 7'], ESCRITORIO = { viewport: { width: 1440, height: 900 } };
const esperar = (p, ms) => p.waitForTimeout(ms);
const desborde = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

/* ---------- 1. Navegación: pestañas, enlaces directos, atrás y adelante ---------- */
for (const [n, o] of [['celular', MOVIL], ['escritorio', ESCRITORIO]]) {
  grupo('navegación · ' + n);
  const p = await pagina(o);
  await p.goto(base, { waitUntil: 'load' }); await esperar(p, 1200);
  const sel = n === 'celular' ? 'nav.tabs a' : 'header.top nav a';
  for (const [h, v] of [['#catalogo', 'catalogo'], ['#tratados', 'tratados'], ['#inicio', 'sala']]) {
    const a = await p.$(`${sel}[href="${h}"]`) || await p.$(`${sel}[href="${h === '#inicio' ? '#colecciones' : h}"]`);
    if (!a) { check(`enlace a ${h} en la barra`, n === 'celular' || h === '#inicio', 'falta'); continue }
    await pulsar(p, a); await esperar(p, 700);
    const vis = await p.evaluate(() => [...document.querySelectorAll('[data-vista]')].filter(s => !s.hidden).map(s => s.dataset.vista));
    check(`${h} muestra solo su vista`, vis.every(x => x === v) && vis.length > 0, vis);
  }
  await p.goBack(); await esperar(p, 700);
  check('Atrás vuelve a la vista anterior', await p.evaluate(() => !document.querySelector('#tratados').hidden));
  await p.goForward(); await esperar(p, 700);
  check('Adelante repite la navegación', await p.evaluate(() => !document.querySelector('#inicio').hidden));
  check('sin botón de tema en la barra superior', !(await p.$('header.top #theme, header.top .tbtn')));
  check('sin desborde horizontal', (await desborde(p)) <= 0, await desborde(p));
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

/* ---------- 2. Búsqueda de la Sala ---------- */
{
  grupo('búsqueda');
  const p = await pagina(ESCRITORIO);
  await p.goto(base, { waitUntil: 'load' }); await esperar(p, 1200);
  await p.fill('#q', 'trabajo'); await esperar(p, 200);
  const sug = await p.$$eval('#sugg .sg[data-open] b', bs => bs.map(b => b.textContent));
  check('«trabajo» sugiere el Código del Trabajo', sug.some(t => /Código del Trabajo/i.test(t)), sug);
  await p.fill('#q', 'coip'); await esperar(p, 200);
  check('la sigla «coip» encuentra el COIP', (await p.$$eval('#sugg .sg[data-open] b', bs => bs.map(b => b.textContent))).some(t => /Penal/i.test(t)));
  await p.fill('#q', 'constitucion'); await esperar(p, 200);
  check('busca sin tildes («constitucion»)', (await p.$$eval('#sugg .sg[data-open] b', bs => bs.map(b => b.textContent))).some(t => /Constitución/.test(t)));
  await p.keyboard.press('Enter'); await esperar(p, 900);
  check('Intro abre la ficha de la primera sugerencia', await p.evaluate(() => !document.querySelector('#ficha').hidden));
  await p.keyboard.press('Escape'); await esperar(p, 600);
  check('Escape cierra la ficha', await p.evaluate(() => document.querySelector('#ficha').hidden));
  await p.fill('#q', 'zzqx inexistente'); await esperar(p, 200);
  check('sin coincidencias lo dice y ofrece el catálogo', await p.evaluate(() => /Sin coincidencias/.test(document.querySelector('#sugg').textContent) && !!document.querySelector('#sugg [data-all]')));
  await p.context().close();
}

/* ---------- 3. Estanterías y ficha: favoritos (marcador de la biblioteca) ---------- */
for (const [n, o] of [['celular', MOVIL], ['escritorio', ESCRITORIO]]) {
  grupo('estante y favoritos · ' + n);
  const p = await pagina(o);
  await p.goto(base, { waitUntil: 'load' }); await esperar(p, 1200);
  const libros = await p.$$('.hall .sp');
  check('la Sala muestra libros en el estante', libros.length >= 6, libros.length);
  await pulsar(p, libros[0]); await esperar(p, 1400);
  const abierto = await p.evaluate(() => !document.querySelector('#stage').hidden || !document.querySelector('#ficha').hidden);
  check('tocar un lomo saca el libro', abierto);
  const leer = await p.$('#stage:not([hidden]) [data-ficha], #stage:not([hidden]) .btn');
  if (await p.evaluate(() => !document.querySelector('#stage').hidden)) { await p.keyboard.press('Escape'); await esperar(p, 1200) }
  check('el escenario se cierra y la página no queda inerte', await p.evaluate(() => document.querySelector('#stage').hidden && !document.querySelector('main').inert));
  await p.evaluate(() => { location.hash = '#ficha-n3' }); await esperar(p, 1200);
  const fav = await p.$('#favb');
  check('la ficha tiene «Guardar en favoritos»', !!fav);
  if (fav) {
    await pulsar(p, fav); await esperar(p, 300);
    const guardado = await p.evaluate(() => JSON.parse(localStorage.getItem('lexv2.favs') || localStorage.getItem('lexv2.favorites') || '[]'));
    check('el favorito se guarda en este navegador', JSON.stringify(guardado).includes('n3'), guardado);
    await p.keyboard.press('Escape'); await esperar(p, 700);
    await p.evaluate(() => { location.hash = '#mi-espacio' }); await esperar(p, 1000);
    check('Mi espacio › Favoritos lo muestra', await p.evaluate(() => document.querySelector('#favs').textContent.includes('Penal')));
    await p.reload({ waitUntil: 'load' }); await esperar(p, 1200);
    check('sigue tras recargar', await p.evaluate(() => document.querySelector('#favs').textContent.includes('Penal')));
  }
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

/* ---------- 4. Preferencias de apariencia en Mi espacio ---------- */
for (const [n, o] of [['celular', MOVIL], ['escritorio', ESCRITORIO]]) {
  grupo('apariencia · ' + n);
  const p = await pagina({ ...o, colorScheme: 'light' });
  await p.goto(base + '#e-pref', { waitUntil: 'load' }); await esperar(p, 1200);
  const opciones = await p.$$eval('#pth button', bs => bs.map(b => b.textContent));
  check('tres opciones: Claro, Oscuro, Sistema', JSON.stringify(opciones) === '["Claro","Oscuro","Sistema"]', opciones);
  check('grupo con nombre accesible', await p.evaluate(() => { const g = document.querySelector('#pth'); return g.getAttribute('role') === 'group' && document.getElementById(g.getAttribute('aria-labelledby'))?.textContent === 'Apariencia' }));
  check('sin elección, «Sistema» marcado', await p.$eval('#pth [data-v=""]', b => b.getAttribute('aria-pressed') === 'true'));
  await pulsar(p, '#pth [data-v=dark]'); await esperar(p, 900);
  check('Oscuro aplica el tema y lo guarda', await p.evaluate(() => document.documentElement.dataset.theme === 'dark' && localStorage.getItem('lexv2.theme') === '"dark"'));
  check('la barra del navegador toma el color oscuro', await p.evaluate(() => [...document.querySelectorAll('meta[name=theme-color]')].every(m => m.content === '#0f0e0c')));
  check('sin clase de transición pegada', await p.evaluate(() => !document.documentElement.classList.contains('tvt')));
  /* recarga: el primer fotograma ya es oscuro (sin destello) */
  await p.context().addInitScript(() => requestAnimationFrame(() => { window.__f0 = getComputedStyle(document.body).backgroundColor }));
  await p.reload({ waitUntil: 'load' }); await esperar(p, 800);
  check('al recargar, el primer fotograma ya es oscuro', await p.evaluate(() => window.__f0 === 'rgb(15, 14, 12)'), await p.evaluate(() => window.__f0));
  await p.goto(base + 'lector.html?n=n1', { waitUntil: 'load' }); await esperar(p, 1500);
  check('el lector respeta el tema elegido', await p.evaluate(() => document.documentElement.dataset.theme === 'dark'));
  await p.goto(base + '#e-pref', { waitUntil: 'load' }); await esperar(p, 1200);
  /* interrupt-ui: Claro y, a mitad del círculo, Sistema: gana el último toque */
  await pulsar(p, '#pth [data-v=light]'); await esperar(p, 120); await pulsar(p, '#pth [data-v=""]'); await esperar(p, 1000);
  check('interrumpido: gana la última elección (Sistema)', await p.evaluate(() => !document.documentElement.dataset.theme && localStorage.getItem('lexv2.theme') === null && document.querySelector('#pth [data-v=""]').getAttribute('aria-pressed') === 'true'));
  check('interrumpido: sin transición pegada', await p.evaluate(() => !document.documentElement.classList.contains('tvt') && !document.documentElement.dataset.nav));
  check('«Sistema» devuelve el color de barra de cada esquema', await p.evaluate(() => [...document.querySelectorAll('meta[name=theme-color]')].map(m => m.content).join() === '#0f0e0c,#f3f0e9'));
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}
{
  grupo('apariencia · otra pestaña y movimiento reducido');
  const p = await pagina({ ...ESCRITORIO, reducedMotion: 'reduce' });
  await p.goto(base + '#e-pref', { waitUntil: 'load' }); await esperar(p, 1200);
  const p2 = await p.context().newPage(); await p2.goto(base, { waitUntil: 'load' }); await esperar(p2, 1000);
  let anima = false; await p.exposeFunction('__vt', () => { anima = true });
  await p.evaluate(() => { const o = document.startViewTransition?.bind(document); if (o) document.startViewTransition = f => { window.__vt(); return o(f) } });
  await pulsar(p, '#pth [data-v=dark]'); await esperar(p, 500);
  check('con movimiento reducido, el tema cambia sin animación', !anima);
  check('la otra pestaña abierta sigue el cambio', await p2.evaluate(() => document.documentElement.dataset.theme === 'dark'));
  await p.context().close();
}

/* ---------- 5. Interrumpir la navegación entre vistas ---------- */
{
  grupo('interrupciones · vistas');
  const p = await pagina(MOVIL);
  await p.goto(base, { waitUntil: 'load' }); await esperar(p, 1200);
  await pulsar(p, 'nav.tabs a[href="#catalogo"]'); await esperar(p, 60);
  await pulsar(p, 'nav.tabs a[href="#mi-espacio"]'); await esperar(p, 60);
  await pulsar(p, 'nav.tabs a[href="#tratados"]'); await esperar(p, 900);
  const e = await p.evaluate(() => ({ vis: [...document.querySelectorAll('[data-vista]')].filter(s => !s.hidden).map(s => s.dataset.vista), cur: document.querySelector('nav.tabs a[aria-current]')?.getAttribute('href'), nav: document.documentElement.dataset.nav || '', hash: location.hash }));
  check('tres toques seguidos: termina en la última pestaña', e.vis.join() === 'tratados' && e.cur === '#tratados' && e.hash === '#tratados', e);
  check('sin estado de transición pegado', !e.nav, e);
  await p.context().close();
}

/* ---------- 6. Lector: búsqueda, ajustes, marcadores, subrayado ---------- */
for (const [n, o] of [['celular', MOVIL], ['escritorio', ESCRITORIO]]) {
  grupo('lector · ' + n);
  const p = await pagina(o);
  await p.goto(base + 'lector.html?n=n1', { waitUntil: 'load' }); await esperar(p, 1800);
  check('título de la norma', (await p.textContent('#tit')).includes('Constitución'));
  check('«Guardar en favoritos» solo tras cargar (oculto mientras carga)', await p.evaluate(() => !document.querySelector('#fav').hidden));
  await p.fill('#q', '66'); await p.keyboard.press('Enter'); await esperar(p, 900);
  check('buscar «66» lleva al artículo 66', await p.evaluate(() => { const r = document.getElementById('art-66') || [...document.querySelectorAll('.art')].find(a => /Art(í|i)culo 66\b/.test(a.textContent)); if (!r) return false; const b = r.getBoundingClientRect(); return b.top < innerHeight && b.bottom > 0 }));
  await pulsar(p, '#bAa'); await esperar(p, 500);
  const fs0 = await p.textContent('#fsv');
  const mas = await p.$('#ajustes button[aria-label*="Aumentar"], #ajustes [data-fs="+"], #ajustes .fs button:last-child');
  if (mas) { await pulsar(p, mas); await esperar(p, 200) }
  check('A+ aumenta la letra', mas && (await p.textContent('#fsv')) !== fs0, [fs0, await p.textContent('#fsv')]);
  await p.keyboard.press('Escape'); await esperar(p, 400);
  /* subrayado: al seleccionar texto nuevo, el menú no ofrece «Quitar» (antes aparecía sin hacer nada) */
  await p.evaluate(() => { const w = document.createTreeWalker(document.querySelector('#texto'), NodeFilter.SHOW_TEXT, { acceptNode: n => n.textContent.trim().length > 30 && n.parentElement.closest('.art p[data-i]') && !n.parentElement.closest('.num,h2,h3,button') ? 1 : 3 }); const n = w.nextNode(); n.parentElement.scrollIntoView({ block: 'center' }); const r = document.createRange(); r.setStart(n, 2); r.setEnd(n, 24); const s = getSelection(); s.removeAllRanges(); s.addRange(r); const b = r.getBoundingClientRect(); for (const t of ['pointerup', 'mouseup', 'touchend']) n.parentElement.dispatchEvent(new (t === 'touchend' ? Event : MouseEvent)(t, { bubbles: true, clientX: b.right, clientY: b.bottom })); document.dispatchEvent(new Event('selectionchange')) });
  await esperar(p, 700);
  const flot = await p.evaluate(() => { const f = document.querySelector('.flot'); const q = f?.querySelector('[data-sa=quitar]'); return f && { visible: getComputedStyle(f).opacity !== '0' && getComputedStyle(f).visibility !== 'hidden', quitar: q ? getComputedStyle(q).display : 'sin botón' } });
  check('menú de subrayado sin «Quitar» para una selección nueva', flot && flot.quitar === 'none', flot);
  /* subrayado y marcador: se guardan, siguen tras recargar y se pueden quitar */
  await pulsar(p, '#selbar [data-c=ve]'); await esperar(p, 400);
  check('el subrayado aparece en el texto', await p.locator('mark.hl.c-ve').count() > 0);
  const art = await p.evaluate(() => { const a = [...document.querySelectorAll('.art')].find(x => x.querySelector('[data-bm]')); a.scrollIntoView({ block: 'center' }); return a.id });
  await esperar(p, 400); await pulsar(p, `#${art} [data-bm]`); await esperar(p, 300);
  check('el marcador queda puesto', await p.getAttribute(`#${art} [data-bm]`, 'aria-pressed') === 'true');
  await p.reload({ waitUntil: 'load' }); await p.waitForSelector('html.listo'); await esperar(p, 500);
  check('tras recargar siguen el subrayado y el marcador', await p.locator('mark.hl.c-ve').count() > 0 && await p.getAttribute(`#${art} [data-bm]`, 'aria-pressed') === 'true');
  await p.evaluate(() => document.querySelector('mark.hl.c-ve').scrollIntoView({ block: 'center' })); await esperar(p, 500);
  await pulsar(p, 'mark.hl.c-ve'); await esperar(p, 500);
  const quitar = await p.$('#selbar [data-sa=quitar]');
  check('al tocar un subrayado, el menú ofrece «Quitar»', await quitar.isVisible());
  await pulsar(p, quitar); await esperar(p, 400);
  check('«Quitar» elimina el subrayado', await p.locator('mark.hl.c-ve').count() === 0);
  await p.evaluate(a => document.getElementById(a).scrollIntoView({ block: 'center' }), art); await esperar(p, 400);
  await pulsar(p, `#${art} [data-bm]`); await esperar(p, 300);
  check('el marcador se puede quitar', await p.getAttribute(`#${art} [data-bm]`, 'aria-pressed') === 'false');
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

/* ---------- 7. break-ui: vacíos, fallos de datos y nombres largos ---------- */
{
  grupo('casos límite');
  const p = await pagina(MOVIL);
  await p.goto(base + '#catalogo', { waitUntil: 'load' }); await esperar(p, 1200);
  await pulsar(p, '#onlyfav'); await esperar(p, 400);
  check('«Solo favoritos» sin favoritos explica qué hacer', /Aún no tienes favoritos/.test(await p.textContent('#results')));
  await pulsar(p, '#onlyfav'); await esperar(p, 300);
  await p.fill('#cq', 'zzqx'); await esperar(p, 500);
  check('filtro sin resultados lo dice', /Nada coincide/.test(await p.textContent('#results')));
  check('sin resultados no queda una reserva vacía enorme', await p.evaluate(() => document.querySelector('#results').getBoundingClientRect().height < 200));
  await p.context().close();

  const q = await pagina(MOVIL);
  await q.route(/catalogo\.json/, r => r.abort());
  await q.goto(base + '#mi-espacio', { waitUntil: 'load' }); await esperar(q, 1200);
  check('si el catálogo no carga, Mi espacio no queda oculto', await q.evaluate(() => document.documentElement.classList.contains('datos') && getComputedStyle(document.querySelector('#r-espacio .fm')).visibility === 'visible'));
  await q.goto(base + '#inicio', { waitUntil: 'load' }); await esperar(q, 1000);
  check('y la Sala lo explica', /No se pudo cargar el catálogo/.test(await q.textContent('#bayL')));
  await q.evaluate(() => dispatchEvent(new Event('resize'))); await esperar(q, 400);
  check('y un cambio de tamaño no tapa el aviso con estantes vacíos', /No se pudo cargar el catálogo/.test(await q.textContent('#bayL')));
  await q.context().close();

  const r = await pagina({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }, () => localStorage.setItem('lexv2.profile', JSON.stringify({ name: 'María de los Ángeles Villavicencio Arteaga de la Torre', inst: 'Universidad Técnica de Machala, Facultad de Ciencias Sociales', sem: '10.º semestre', interest: 'Derecho Constitucional y Derechos Humanos' })));
  await r.goto(base + '#mi-espacio', { waitUntil: 'load' }); await esperar(r, 1200);
  check('nombre largo real a 360 px: sin desborde horizontal', (await desborde(r)) <= 0, await desborde(r));
  check('el nombre se ve entero (envuelve, no se corta)', await r.evaluate(() => { const h = document.querySelector('#pname'); return h.scrollWidth <= h.clientWidth + 1 }));
  await r.goto(base + 'lector.html?n=n999', { waitUntil: 'load' }); await esperar(r, 1200);
  check('lector con una norma inexistente: mensaje y barra oculta', await r.evaluate(() => document.querySelector('#tit').textContent === 'Texto no disponible' && document.querySelector('.bar').hidden && getComputedStyle(document.querySelector('#wrap')).visibility === 'visible'));
  await r.context().close();
}

/* ---------- 8. Responsive, táctil y accesibilidad básica ---------- */
for (const w of [360, 390, 768, 1024, 1440]) {
  grupo('responsive · ' + w);
  const tactil = w < 1024;
  const p = await pagina({ viewport: { width: w, height: 860 }, isMobile: tactil, hasTouch: tactil });
  for (const ruta of ['', '#catalogo', '#tratados', '#mi-espacio', 'lector.html?n=n3', 'metodologia.html']) {
    await p.goto(base + ruta, { waitUntil: 'load' }); await esperar(p, 1100);
    const d = await desborde(p);
    const info = await p.evaluate(tactil => {
      const vis = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && r.bottom > 0 && r.top < innerHeight };
      const ctl = [...document.querySelectorAll('button, a[href], input, select, [role=button]')].filter(vis);
      const sinNombre = ctl.filter(e => !(e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.textContent.trim() || e.title || e.labels?.length || e.placeholder)).map(e => e.outerHTML.slice(0, 80));
      const chicos = tactil ? ctl.filter(e => !e.closest('p, li, .src, .lede, .caveat, footer, .crumb, .estado, .aviso, .sec-h') && e.tagName !== 'INPUT').filter(e => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height) < 32 }).map(e => (e.getAttribute('aria-label') || e.textContent.trim()).slice(0, 30) + ' ' + Math.round(e.getBoundingClientRect().width) + '×' + Math.round(e.getBoundingClientRect().height)) : [];
      const imgs = [...document.images].filter(i => !i.hasAttribute('alt')).length;
      return { sinNombre, chicos: [...new Set(chicos)].slice(0, 8), imgs, h1: document.querySelectorAll('h1:not([hidden])').length, lang: document.documentElement.lang };
    }, tactil);
    const nombre = ruta || 'sala';
    check(`${nombre}: sin desborde horizontal`, d <= 0, d);
    check(`${nombre}: controles visibles con nombre accesible`, info.sinNombre.length === 0, info.sinNombre);
    check(`${nombre}: imágenes con alt`, info.imgs === 0, info.imgs);
    if (tactil && info.chicos.length) console.log(`   · objetivos táctiles < 32 px en ${nombre}: ${info.chicos.join(' | ')}`);
  }
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

/* ---------- 9. Teclado ---------- */
{
  grupo('teclado');
  const p = await pagina(ESCRITORIO);
  await p.goto(base, { waitUntil: 'load' }); await esperar(p, 1200);
  await p.keyboard.press('Tab');
  check('el primer Tab va al enlace «Ir al buscador»', await p.evaluate(() => document.activeElement?.textContent.trim() === 'Ir al buscador'));
  await p.keyboard.press('/'); await esperar(p, 100);
  check('«/» lleva al buscador', await p.evaluate(() => document.activeElement?.id === 'q'));
  await p.goto(base + '#e-pref', { waitUntil: 'load' }); await esperar(p, 1200);
  await p.focus('#pth [data-v=dark]'); await p.keyboard.press('Enter'); await esperar(p, 900);
  check('el tema se cambia con el teclado', await p.evaluate(() => document.documentElement.dataset.theme === 'dark'));
  check('el foco sigue en el botón tras el cambio', await p.evaluate(() => document.activeElement?.dataset.v === 'dark'));
  await p.context().close();
}
/* ---------- 10. Páginas propias de las normas (normas/<nombre>/): lo que muestran WhatsApp y los buscadores ---------- */
{
  grupo('páginas propias de las normas');
  const p = await pagina(MOVIL);
  const r = await p.goto(base + 'normas/coip/', { waitUntil: 'load' }); await esperar(p, 600);
  check('la página del COIP responde', r && r.status() === 200);
  const meta = await p.evaluate(() => {
    const m = s => document.querySelector(s)?.getAttribute('content') || document.querySelector(s)?.getAttribute('href') || '';
    let ld = null; try { ld = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent); } catch {}
    return { t: document.title, d: m('meta[name=description]'), can: m('link[rel=canonical]'), ogt: m('meta[property="og:title"]'), ogi: m('meta[property="og:image"]'), ogu: m('meta[property="og:url"]'), ld };
  });
  check('título propio con el nombre de la norma', /^Código Orgánico Integral Penal \(COIP\) · Lex Studium$/.test(meta.t), meta.t);
  check('descripción propia, sin fecha del día', meta.d.length > 60 && meta.d.length < 320 && /Ficha de Lex Studium/.test(meta.d), meta.d);
  check('dirección canónica y og:url de la página', /\/normas\/coip\/$/.test(meta.can) && meta.can === meta.ogu, meta.can);
  check('imagen propia para compartir (og:image) que existe', /\/assets\/og\/normas\/coip\.jpg$/.test(meta.ogi) && (await p.request.get(base + 'assets/og/normas/coip.jpg')).ok());
  check('datos estructurados sin fechas ni vigencia', meta.ld?.about?.['@type'] === 'Legislation' && !/\d{4}-\d{2}|vigen|legislationDate|dateModified/i.test(JSON.stringify(meta.ld)), JSON.stringify(meta.ld));
  check('el botón Compartir aparece con JavaScript', await p.isVisible('#fshare'));
  check('la cita de Lex Studium lleva la fecha de hoy, no un hueco', await p.evaluate(() => !/\[fecha de consulta\]/.test(document.getElementById('clex')?.textContent || '') && /Recuperado el \d/.test(document.getElementById('clex')?.textContent || '')));
  check('«Leer el texto» abre el lector', await p.evaluate(() => /lector\.html\?n=n3$/.test(document.querySelector('.fhead a.btn')?.getAttribute('href') || '')));
  const rel = await p.evaluate(() => [...document.querySelectorAll('.pn-rel a')].map(a => a.href));
  const malas = []; for (const u of rel) if (!(await p.request.get(u)).ok()) malas.push(u);
  check(`las fichas relacionadas existen (${rel.length})`, rel.length >= 3 && !malas.length, malas.join(' '));
  check('sin desborde horizontal en el celular', (await desborde(p)) <= 1);
  await p.goto(base + 'normas/coip/#art-140', { waitUntil: 'load' }); await p.waitForURL(/lector\.html\?n=n3#art-140$/, { timeout: 8000 }).catch(() => {});
  check('un enlace a un artículo (…/normas/coip/#art-140) lo abre en el lector', /lector\.html\?n=n3#art-140$/.test(p.url()), p.url());
  check('y el lector muestra ese artículo', await p.waitForFunction(() => { const a = document.getElementById('art-140'); if (!a) return false; const r = a.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }, null, { timeout: 10000 }).then(() => true).catch(() => false));
  await p.goto(base + 'normas/coip/', { waitUntil: 'load' }); await esperar(p, 300);
  await pulsar(p, '.fhead a[href*="#ficha-n3"]');
  check('«Guardar» lleva a la ficha en la biblioteca', await p.waitForFunction(() => /#ficha-n3$/.test(location.href) && document.querySelector('#ficha #favb'), null, { timeout: 10000 }).then(() => true).catch(() => false));
  await p.context().close();
  /* la biblioteca y el lector comparten la página propia, no su dirección interna */
  const q = await pagina(ESCRITORIO);
  await q.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await q.goto(base + '#ficha-n4', { waitUntil: 'load' }); await esperar(q, 1200);
  await q.evaluate(() => { window.__share = navigator.share; navigator.share = undefined; });
  await pulsar(q, '#fshare'); await esperar(q, 400);
  const enlace = await q.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  check('«Compartir» en la ficha copia la página propia de la norma', /\/normas\/cogep\/$/.test(enlace), enlace);
  await q.goto(base + 'lector.html?n=n3#art-2', { waitUntil: 'load' }); await q.waitForFunction(() => document.getElementById('art-2'), null, { timeout: 15000 }); await esperar(q, 800);
  await pulsar(q, '[data-menu="art-2"]'); await esperar(q, 200);
  await pulsar(q, '#menu [data-a="enlace"]'); await esperar(q, 400);
  const art = await q.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  check('«Copiar el enlace» de un artículo da la página propia de la norma con el artículo', /\/normas\/coip\/#art-2$/.test(art), art);
  await q.context().close();
}
await fin();

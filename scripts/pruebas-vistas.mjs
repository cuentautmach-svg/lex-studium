/* Pruebas de las vistas independientes de la portada: Sala, Catálogo, Tratados y Mi espacio.
   Una sola vista en el documento; cada una se construye al abrirla y conserva su desplazamiento (también al recargar);
   el cambio desliza el contenido hacia el lado de la navegación con las barras quietas; atrás y adelante; enlaces
   directos; movimiento reducido. Servidor, navegador y comprobaciones: scripts/apoyo-pruebas.mjs.
   Uso: npm run test:vistas (o LEX_URL=https://cuentautmach-svg.github.io/lex-studium/ npm run test:vistas) */
import { iniciar, devices } from './apoyo-pruebas.mjs';
const { base, check, grupo, pagina, pulsar, fin } = await iniciar();
const MOVIL = devices['Pixel 7'], ESCRITORIO = { viewport: { width: 1366, height: 860 } };

const estado = p => p.evaluate(() => ({
  visibles: [...new Set([...document.querySelectorAll('[data-vista]')].filter(s => getComputedStyle(s).display !== 'none').map(s => s.dataset.vista))],
  marcada: [...document.querySelectorAll('nav.tabs a[aria-current=page]')].map(a => a.getAttribute('href')),
  y: Math.round(scrollY), hash: location.hash,
  catalogo: document.querySelector('#results').childElementCount, tratados: document.querySelector('#tgrid').childElementCount,
  foco: document.activeElement?.closest('[data-vista]')?.dataset.vista || document.activeElement?.tagName
}));
/* dirección de cada cambio (data-nav) y nombre de transición de las barras en ese momento */
const vigilar = p => p.evaluate(() => {
  window.__cambios = [];
  new MutationObserver(() => {
    const d = document.documentElement.dataset.nav;
    if (d) __cambios.push({ d, sup: getComputedStyle(document.querySelector('header.top')).viewTransitionName, inf: getComputedStyle(document.querySelector('nav.tabs')).viewTransitionName });
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-nav'] });
});
const cambios = p => p.evaluate(() => __cambios.splice(0));
const listo = p => p.waitForFunction(() => document.querySelector('#bayL .sp'), null, { timeout: 15000 });
const tab = h => `nav.tabs a[href="${h}"]`;

{ /* 1. celular: pestañas, dirección, posición, atrás y adelante, recarga */
  grupo('vistas · celular');
  const p = await pagina(MOVIL);
  await p.goto(base, { waitUntil: 'load' });
  await listo(p);
  await p.waitForTimeout(800);
  let e = await estado(p);
  check('al abrir solo está la Sala, con su pestaña marcada', e.visibles.join() === 'sala' && e.marcada.join() === '#inicio', e);
  check('Catálogo y Tratados no se construyen hasta abrirlos', e.catalogo === 0 && e.tratados === 0, e);
  await vigilar(p);
  const barra0 = await p.evaluate(() => document.querySelector('nav.tabs').getBoundingClientRect().top);

  await pulsar(p, tab('#catalogo'));
  await p.waitForTimeout(700);
  e = await estado(p);
  check('Catálogo: única vista, construida al abrirla, con su dirección y el foco en su título', e.visibles.join() === 'catalogo' && e.catalogo > 0 && e.hash === '#catalogo' && e.foco === 'catalogo' && e.marcada.join() === '#catalogo', e);
  let c = await cambios(p);
  check('hacia una pestaña de la derecha, la vista entra por la derecha', c.length === 1 && c[0].d === 'adelante', c);
  check('durante el cambio, las barras superior e inferior van aparte (quietas)', c.length === 1 && c[0].sup === 'barra-sup' && c[0].inf === 'barra-inf', c);
  check('la barra inferior no se mueve', await p.evaluate(t => document.querySelector('nav.tabs').getBoundingClientRect().top === t, barra0));

  await p.evaluate(() => scrollTo({ top: 900, behavior: 'instant' }));
  await p.waitForTimeout(300);
  await pulsar(p, tab('#tratados'));
  await p.waitForTimeout(700);
  e = await estado(p);
  check('Tratados se construye al abrirla y empieza arriba', e.visibles.join() === 'tratados' && e.tratados > 0 && e.y === 0, e);
  await pulsar(p, tab('#catalogo'));
  await p.waitForTimeout(700);
  e = await estado(p);
  check('al volver al Catálogo, sigue donde se dejó', e.visibles.join() === 'catalogo' && Math.abs(e.y - 900) <= 2, e);
  c = await cambios(p);
  check('hacia la izquierda, la vista entra por la izquierda', c.map(x => x.d).join() === 'adelante,atras', c);

  await pulsar(p, tab('#mi-espacio'));
  await p.waitForTimeout(700);
  e = await estado(p);
  const nav = await p.evaluate(() => {
    const t = document.querySelector('nav.tabs'), r = t.getBoundingClientRect(), a = t.querySelector('a[href="#catalogo"]').getBoundingClientRect();
    const el = document.elementFromPoint(a.x + a.width / 2, a.y + a.height / 2);
    return { fija: getComputedStyle(t).position === 'fixed', abajo: Math.round(innerHeight - r.bottom), libre: !!el && t.contains(el), titulo: document.querySelector('#pname').textContent.length > 0 };
  });
  check('Mi espacio es una vista más, con su contenido', e.visibles.join() === 'espacio' && e.hash === '#mi-espacio' && e.foco === 'espacio' && nav.titulo, e);
  check('en Mi espacio la barra inferior sigue fija, a la vista y utilizable', nav.fija && nav.abajo === 0 && nav.libre, nav);
  const inactivas = await p.evaluate(() => {
    const vs = [...document.querySelectorAll('[data-vista]')].filter(s => s.hidden);
    return { ocultas: vs.every(s => getComputedStyle(s).display === 'none'), animaciones: document.getAnimations().filter(a => vs.some(s => s.contains(a.effect?.target))).length };
  });
  check('las vistas inactivas no se muestran ni animan', inactivas.ocultas && inactivas.animaciones === 0, inactivas);

  await p.goBack();
  await p.waitForTimeout(700);
  e = await estado(p);
  check('«Atrás» vuelve a la vista anterior y a su posición', e.visibles.join() === 'catalogo' && Math.abs(e.y - 900) <= 2, e);
  await p.goForward();
  await p.waitForTimeout(700);
  check('«Adelante» vuelve a Mi espacio', (await estado(p)).visibles.join() === 'espacio');

  await pulsar(p, tab('#inicio'));
  await p.waitForTimeout(700);
  const entrada = await p.evaluate(() => document.getAnimations().filter(a => a.animationName === 'rise').length);
  check('al volver a la Sala, los lomos no repiten la entrada', entrada === 0, entrada);
  await p.evaluate(() => scrollTo({ top: 700, behavior: 'instant' }));
  await p.waitForTimeout(300);
  await pulsar(p, tab('#inicio'));
  await p.waitForTimeout(1500);
  check('tocar la pestaña activa sube al principio', (await estado(p)).y === 0);

  await pulsar(p, tab('#catalogo'));
  await p.waitForTimeout(700);
  await p.evaluate(() => scrollTo({ top: 600, behavior: 'instant' }));
  await p.waitForTimeout(300);
  await p.reload({ waitUntil: 'load' });
  await listo(p);
  await p.waitForTimeout(800);
  e = await estado(p);
  check('al recargar, sigue en el Catálogo y en el mismo punto', e.visibles.join() === 'catalogo' && Math.abs(e.y - 600) <= 2, e);
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

{ /* 2. escritorio: cabecera, enlaces directos, ficha, buscador */
  grupo('vistas · escritorio');
  const p = await pagina(ESCRITORIO);
  for (const [h, v] of [['#colecciones', 'sala'], ['#tratados', 'tratados'], ['#mi-espacio', 'espacio'], ['#espacio', 'espacio'], ['#e-perfil', 'espacio']]) {
    await p.goto(base + 'index.html?d=' + h.slice(1) + h, { waitUntil: 'load' });
    await listo(p);
    await p.waitForTimeout(900);
    const e = await estado(p);
    const top = await p.evaluate(id => Math.round(document.getElementById(id)?.getBoundingClientRect().top ?? -1), h.slice(1));
    const ancla = h === '#colecciones' || h === '#e-perfil';
    check(`el enlace ${h} abre ${v}${ancla ? ' en esa sección' : ''}`, e.visibles.join() === v && (!ancla || (top >= 0 && top < 200)), { ...e, top });
  }
  await p.goto(base, { waitUntil: 'load' });
  await listo(p);
  await p.waitForTimeout(800);
  await pulsar(p, 'header .nav a[href="#tratados"]');
  await p.waitForTimeout(700);
  let e = await estado(p);
  check('la cabecera cambia de vista y marca la activa', e.visibles.join() === 'tratados' && await p.evaluate(() => document.querySelector('header .nav a[href="#tratados"]').getAttribute('aria-current') === 'page'), e);
  await pulsar(p, '#mebtn');
  await p.waitForTimeout(700);
  check('el botón del perfil abre Mi espacio', (await estado(p)).visibles.join() === 'espacio');
  await p.keyboard.press('/');
  await p.waitForTimeout(800);
  e = await estado(p);
  check('«/» lleva al buscador de la Sala desde cualquier vista', e.visibles.join() === 'sala' && await p.evaluate(() => document.activeElement?.id === 'q'), e);
  /* «← Biblioteca» de Mi espacio: abierta desde un enlace directo no hay a dónde volver dentro de la página, y va a la Sala */
  await p.goto(base + 'index.html?d=volver#mi-espacio', { waitUntil: 'load' });
  await listo(p);
  await p.waitForTimeout(800);
  await pulsar(p, '#r-espacio [data-rclose]');
  await p.waitForTimeout(800);
  e = await estado(p);
  check('«← Biblioteca» sin historial previo lleva a la Sala sin salir del sitio', e.visibles.join() === 'sala' && await p.evaluate(() => /d=volver/.test(location.search)), e);
  await pulsar(p, '#mebtn');
  await p.waitForTimeout(700);
  await pulsar(p, '#r-espacio [data-rclose]');
  await p.waitForTimeout(800);
  e = await estado(p);
  check('«← Biblioteca» tras navegar vuelve a la vista anterior', e.visibles.join() === 'sala' && e.hash !== '#mi-espacio', e);
  await p.goto(base + 'index.html?d=ficha#ficha-n1', { waitUntil: 'load' });
  await listo(p);
  await p.waitForTimeout(1200);
  check('un enlace a una ficha la abre sobre la portada', await p.evaluate(() => !document.querySelector('#ficha').hidden));
  /* las fechas de la cronología caben en su columna (antes, «después del 30 may 2024» se montaba sobre el punto) */
  const fechas = await p.evaluate(() => [...document.querySelectorAll('#ficha .ev time')].filter(t => t.scrollWidth > t.clientWidth + 1).map(t => t.textContent));
  check('las fechas de la cronología no se montan sobre la línea', fechas.length === 0, fechas);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(800);
  e = await estado(p);
  check('al cerrarla se pasa al Catálogo', e.visibles.join() === 'catalogo' && e.catalogo > 0 && await p.evaluate(() => document.querySelector('#ficha').hidden), e);
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

{ /* la cronología de la ficha en el celular: columna de fechas más estrecha */
  grupo('vistas · celular');
  const p = await pagina(MOVIL);
  await p.goto(base + 'index.html#ficha-n1', { waitUntil: 'load' });
  await listo(p); await p.waitForTimeout(1200);
  const fechas = await p.evaluate(() => [...document.querySelectorAll('#ficha .ev time')].filter(t => t.scrollWidth > t.clientWidth + 1).map(t => t.textContent));
  check('las fechas de la cronología no se montan sobre la línea', fechas.length === 0, fechas);
  await p.context().close();
}

for (const [nombre, opciones, init] of [
  ['movimiento reducido del sistema', { ...MOVIL, reducedMotion: 'reduce' }, null],
  ['movimiento reducido de Mi espacio', MOVIL, () => { try { localStorage.setItem('lexv2.motion', '"reduce"'); } catch {} }]]) {
  grupo('vistas · ' + nombre);
  const p = await pagina(opciones, init);
  await p.goto(base, { waitUntil: 'load' });
  await listo(p);
  await p.waitForTimeout(800);
  await vigilar(p);
  await pulsar(p, tab('#catalogo'));
  await p.waitForTimeout(150);
  const e = await estado(p);
  check('el cambio de vista es inmediato y sin deslizamiento', e.visibles.join() === 'catalogo' && (await cambios(p)).length === 0, e);
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

/* lomos: con la fuente real cargada, ningún título se recorta ni se trunca con «…», y a 1440 px los estantes caben enteros */
for (const [nombre, opciones, enteros] of [['lomos · 1440', { viewport: { width: 1440, height: 900 } }, true], ['lomos · celular', MOVIL, false]]) {
  grupo(nombre);
  const p = await pagina(opciones);
  await p.goto(base, { waitUntil: 'load' });
  await listo(p);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForFunction(() => document.querySelector('#inicio.asentado'), null, { timeout: 8000 }).catch(() => {});
  const r = await p.evaluate(() => {
    const mal = [];
    for (const t of document.querySelectorAll('.hall .sp .tt')) {
      const txt = t.textContent.trim();
      if (txt.includes('…') || t.scrollHeight > t.clientHeight + 1 || t.scrollWidth > t.clientWidth + 1) mal.push(t.closest('.sp').dataset.id + ': ' + txt);
    }
    const desbordan = [...document.querySelectorAll('.hall .shelf')].filter(s => s.scrollWidth > s.clientWidth + 1).map(s => s.scrollWidth - s.clientWidth);
    return { lomos: document.querySelectorAll('.hall .sp').length, mal, desbordan, asentado: document.querySelector('#inicio').classList.contains('asentado') };
  });
  check('hay lomos en la Sala', r.lomos > 30, r.lomos);
  check('ningún título de lomo recortado ni truncado', r.mal.length === 0, r.mal);
  if (enteros) check('los estantes caben enteros, sin desplazamiento', r.desbordan.length === 0, r.desbordan);
  check('terminada la entrada, la Sala se asienta (sin animación pendiente)', r.asentado);
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

/* lector en el celular: el texto empieza en la primera pantalla, el aviso sigue a la vista, la procedencia está a un toque
   y el índice y la búsqueda se alcanzan desde la barra inferior */
{
  grupo('lector · celular');
  const p = await pagina(MOVIL);
  await p.goto(base + 'lector.html?n=n3', { waitUntil: 'load' });
  await p.waitForFunction(() => document.querySelector('#texto .art'), null, { timeout: 15000 });
  const r = await p.evaluate(() => { const a = document.querySelector('#texto .art'), av = document.querySelector('#aviso'), pr = document.querySelector('#proc');
    return { art: Math.round(a.getBoundingClientRect().top), alto: innerHeight, aviso: !av.hidden && av.getBoundingClientRect().height > 0, cerrado: !pr.open, fuente: /Registro Oficial/.test(document.querySelector('#src').textContent) } });
  check('el primer artículo empieza en la primera pantalla', r.art < r.alto - 80, r);
  check('el aviso sobre el texto sigue a la vista', r.aviso, r);
  check('la procedencia está plegada y conserva la fuente', r.cerrado && r.fuente, r);
  await pulsar(p, '#proc summary'); await p.waitForTimeout(150);
  check('la procedencia se despliega con un toque', await p.evaluate(() => document.querySelector('#proc').open && document.querySelector('#src').getBoundingClientRect().height > 0));
  for (let i = 0; i < 8; i++) { await p.mouse.wheel(0, 600); await p.waitForTimeout(50); }
  await p.mouse.wheel(0, -250); await p.waitForTimeout(600);
  await pulsar(p, '#gBus'); await p.waitForTimeout(400);
  check('«Buscar» de la barra inferior lleva a la búsqueda, visible', await p.evaluate(() => { const q = document.querySelector('#q'), b = q.getBoundingClientRect(); return document.activeElement === q && b.top >= 0 && b.bottom <= innerHeight }));
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await pulsar(p, '#gToc'); await p.waitForTimeout(400);
  check('«Índice» de la barra inferior abre el índice', await p.evaluate(() => document.querySelector('#toc').classList.contains('open')));
  /* la última posición: al volver sin enlace a un artículo, el lector ofrece continuar donde se dejó */
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await p.goto(base + 'lector.html?n=n3#art-140', { waitUntil: 'load' });
  await p.waitForFunction(() => document.querySelector('#art-140'), null, { timeout: 15000 });
  await p.mouse.wheel(0, 40); await p.waitForTimeout(1600);
  await p.goto(base + 'lector.html?n=n3', { waitUntil: 'load' });
  const c = await p.waitForFunction(() => document.querySelector('#cont')?.textContent, null, { timeout: 10000 }).then(h => h.jsonValue()).catch(() => '');
  const enVista = await p.evaluate(() => { const b = document.querySelector('#cont [data-cont]'); if (!b) return false; const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight });
  check('al volver, ofrece continuar en el artículo donde se dejó, en la primera pantalla', /Art\. 14[01]/.test(c) && enVista, { c, enVista });
  await pulsar(p, '#cont [data-cont]'); await p.waitForTimeout(700);
  check('«Continuar» lleva a ese artículo', await p.evaluate(() => { const a = document.querySelector('.art.actual') || document.querySelector('#art-140'); const r = a.getBoundingClientRect(); return r.top > -40 && r.top < innerHeight / 2 }));
  /* dos saltos seguidos: el reajuste del primero no debe devolver la vista a él */
  await p.evaluate(() => { location.hash = '#art-30'; setTimeout(() => { location.hash = '#art-300'; }, 60); }); await p.waitForTimeout(1800);
  const dos = await p.evaluate(() => ({ a300: Math.round(document.querySelector('#art-300').getBoundingClientRect().top), a30: Math.round(document.querySelector('#art-30').getBoundingClientRect().top) }));
  check('dos saltos seguidos terminan en el segundo artículo', dos.a300 > -40 && dos.a300 < 400, dos);
  /* un aviso largo (compilación propia) se pliega con sus dos advertencias a la vista y se despliega entero con un toque */
  await p.goto(base + 'lector.html?n=n1', { waitUntil: 'load' });
  await p.waitForFunction(() => document.querySelector('#texto .art'), null, { timeout: 15000 });
  const av = await p.evaluate(() => { const a = document.querySelector('#aviso'), b = [...a.querySelectorAll('b')].map(x => x.textContent);
    return { plegado: a.classList.contains('plegado'), boton: !document.querySelector('#avisoMas').hidden, primeras: b.slice(0, 2).join(' '), completo: /Registro Oficial/.test(a.textContent) } });
  check('aviso largo: plegado, con «no oficial» y la vigencia al principio y el texto completo en el documento', av.plegado && av.boton && /no oficial/i.test(av.primeras) && /Vigencia/.test(av.primeras) && av.completo, av);
  await pulsar(p, '#avisoMas'); await p.waitForTimeout(150);
  check('«Leer el aviso completo» lo despliega', await p.evaluate(() => !document.querySelector('#aviso').classList.contains('plegado') && document.querySelector('#avisoMas').getAttribute('aria-expanded') === 'true'));
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

/* Mi espacio · Mis apuntes: las notas y los subrayados guardados en el lector se listan por norma, en el orden del texto,
   con enlace a su artículo; un texto con marcas HTML se muestra como texto */
{
  grupo('mi espacio · apuntes');
  const p = await pagina(MOVIL, () => { try { if (!localStorage.getItem('lexv2.subrayados')) {
    localStorage.setItem('lexv2.notasart', JSON.stringify({ 'n1@lex': { 'art-76': { t: 'Repasar <b>debido proceso</b>' } } }));
    localStorage.setItem('lexv2.subrayados', JSON.stringify({ 'n1@lex': [{ a: 'art-11', i: 0, s: 0, e: 20, c: 've', k: 'h1', t: 'El ejercicio de los derechos' }] })); } } catch {} });
  await p.goto(base + '#mi-espacio', { waitUntil: 'load' });
  await p.waitForSelector('.apuntes summary', { timeout: 15000 }).catch(() => {});
  const a = await p.evaluate(() => { const d = document.querySelector('.apuntes'); if (!d) return null; const li = [...d.querySelectorAll('li')];
    return { titulo: d.querySelector('summary').textContent, orden: li.map(x => x.querySelector('a').textContent), enlace: li[0]?.querySelector('a').getAttribute('href'), escapado: !d.querySelector('li b') && /<b>/.test(d.textContent) }; });
  check('lista los apuntes de la norma', a && /Mis apuntes \(2\)/.test(a.titulo), a);
  check('en el orden del texto y con enlace a su artículo', a && a.orden.join() === 'Art. 11,Art. 76' && /lector\.html\?n=n1#art-11$/.test(a.enlace), a);
  check('el texto guardado se muestra como texto, sin interpretar HTML', a && a.escapado, a);
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

await fin();

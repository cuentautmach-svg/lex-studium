/* Pruebas de regresión de dos bloqueos detectados en el celular (diciembre de 2026):
   1. «Devolver al estante» dejaba inerte toda la portada cuando el catálogo estaba en vista «Estante».
   2. Volver de «Original» a «Texto» en el lector: el visor del PDF seguía actuando con la vista oculta
      (páginas de 0 px, el documento entero en cola de pintado, dirección y rótulo cambiados) y mostrar
      otra vez el texto obligaba a rehacer el estilo y la maquetación de toda la norma.
   Servidor, navegador y registro de comprobaciones: scripts/apoyo-pruebas.mjs.
   Uso: npm run test:bloqueos (o LEX_URL=https://cuentautmach-svg.github.io/lex-studium/ npm run test:bloqueos) */
import { iniciar, devices } from './apoyo-pruebas.mjs';
const { base, check, grupo: fijarGrupo, pagina, pulsar, fin } = await iniciar();
const MOVIL = devices['Pixel 7'], ESCRITORIO = { viewport: { width: 1366, height: 860 } };
const estadoPortada = p => p.evaluate(() => ({
  escenario: !document.querySelector('#stage').hidden,
  vuelos: document.querySelectorAll('.fly').length,
  inertes: ['header.top', 'main', 'footer.foot', 'nav.tabs'].filter(s => document.querySelector(s)?.inert),
  tema: document.documentElement.dataset.theme
}));

/* ---------- 1. Devolver un libro al estante ---------- */
for (const [nombre, opciones] of [['celular', MOVIL], ['escritorio', ESCRITORIO]]) {
  fijarGrupo('estante · ' + nombre);
  const p = await pagina(opciones);
  /* el Índice ya no tiene vista «Estante»: los estantes viven solo en la Sala */
  await p.goto(base + '#inicio', { waitUntil: 'load' });
  await p.waitForFunction(() => document.querySelector('#bayL .sp'), null, { timeout: 15000 });
  await p.waitForTimeout(800);
  const estante = await p.evaluate(() => { const e = document.querySelector('#bayL'); return e && { pos: getComputedStyle(e).position, visible: e.getBoundingClientRect().height > 100 }; });
  check('las estanterías de la Sala se pintan en su sitio, no como sala superpuesta', estante && estante.pos !== 'fixed' && estante.visible, estante);

  await pulsar(p, '#bayL .sp');
  await p.waitForTimeout(1300);
  check('el libro de la Sala sale al escenario', (await estadoPortada(p)).escenario);
  await pulsar(p, '#sback');
  await p.waitForTimeout(1300);
  let e = await estadoPortada(p);
  check('al devolverlo, nada de la página queda inerte', !e.escenario && e.vuelos === 0 && e.inertes.length === 0, e);
  check('el foco vuelve al lomo del libro', await p.evaluate(() => document.activeElement?.classList.contains('sp')));
  const tema = e.tema;
  /* el tema se elige en Mi espacio › Preferencias (ya no hay botón en la barra superior) */
  await p.evaluate(() => { location.hash = '#mi-espacio'; });
  await p.waitForTimeout(700);
  await pulsar(p, `#pth button[data-v="${tema === 'dark' ? 'light' : 'dark'}"]`);
  await p.waitForTimeout(800);
  check('la página sigue respondiendo (tema desde Mi espacio › Preferencias)', (await estadoPortada(p)).tema !== tema);
  await p.evaluate(() => { location.hash = '#indice'; });
  await p.waitForTimeout(700);

  await p.evaluate(() => { location.hash = '#inicio'; });
  await p.waitForTimeout(700);
  await p.evaluate(() => { location.hash = '#indice'; });
  await p.waitForTimeout(700);
  await p.evaluate(() => { location.hash = '#inicio'; });
  await p.waitForTimeout(900);
  check('al ir al Índice y volver, las estanterías de la Sala siguen a la vista', await p.evaluate(() => { const e = document.querySelector('#bayL'); return !!e && e.getBoundingClientRect().height > 100 && !!e.querySelector('.sp'); }));
  await p.evaluate(() => { location.hash = '#inicio'; });
  await p.waitForTimeout(700);

  /* «Devolver» pulsado mientras se cambia de libro: antes se perdía y entraba el libro siguiente */
  await p.evaluate(() => scrollTo(0, 0));
  await p.waitForTimeout(300);
  await pulsar(p, (await p.$$('.hall .sp'))[2]);
  await p.waitForTimeout(1300);
  await pulsar(p, '#snext');
  await p.waitForTimeout(60);
  await pulsar(p, '#sback').catch(() => p.keyboard.press('Escape'));
  await p.waitForTimeout(1500);
  e = await estadoPortada(p);
  check('«Devolver» durante el cambio de libro cierra el escenario', !e.escenario && e.vuelos === 0 && e.inertes.length === 0, e);

  /* el estante se vuelve a pintar con el libro fuera (cambio de ancho) */
  await pulsar(p, (await p.$$('.hall .sp'))[1]);
  await p.waitForTimeout(1300);
  const vp = p.viewportSize();
  await p.setViewportSize({ width: vp.width > 1000 ? 900 : 800, height: vp.height });
  await p.waitForTimeout(500);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(1300);
  e = await estadoPortada(p);
  check('devolver tras repintarse el estante deja la página utilizable', !e.escenario && e.vuelos === 0 && e.inertes.length === 0, e);
  await p.setViewportSize(vp);

  if (nombre === 'celular') {
    await p.waitForTimeout(400);
    const y0 = await p.evaluate(() => scrollY);
    await p.mouse.wheel(0, 600);
    await p.waitForTimeout(500);
    check('la página se desplaza después de devolver el libro', (await p.evaluate(() => scrollY)) !== y0);
  }
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

/* ---------- 2. Lector: de «Original» a «Texto» ---------- */
/* muestra las barras (se esconden al leer en el celular) y espera a que terminen de entrar */
async function barras(p) {
  await p.evaluate(() => document.documentElement.classList.remove('sin-barras'));
  await p.waitForFunction(() => document.querySelector('[data-vista=texto]').getBoundingClientRect().top >= 0, null, { timeout: 3000 }).catch(() => {});
  await p.waitForTimeout(100);
}
async function verTexto(p) { await barras(p); await pulsar(p, '[data-vista=texto]'); }
async function verOriginal(p) { await barras(p); await pulsar(p, '[data-vista=original]'); }

{ /* 2a. volver al texto antes de que termine de cargar el PDF (red lenta del celular) */
  fijarGrupo('lector · PDF lento');
  const p = await pagina(MOVIL);
  await p.context().route(/originales\/.*\.pdf$/, async r => { await new Promise(z => setTimeout(z, 2500)); await r.continue(); });
  await p.goto(base + 'lector.html?n=n1', { waitUntil: 'load' });
  await p.waitForTimeout(1500);
  await verOriginal(p);
  await p.waitForTimeout(300);
  await verTexto(p);
  await p.waitForTimeout(4500);
  const t = await p.evaluate(() => ({ url: location.search + location.hash, rotulo: document.querySelector('#loc').textContent, texto: !document.querySelector('#texto').hidden }));
  check('la dirección no pasa a la vista original', !/vista=original/.test(t.url), t.url);
  check('el rótulo no anuncia el documento original', !/documento original/.test(t.rotulo), t.rotulo);
  check('el texto sigue a la vista', t.texto);
  await verOriginal(p);
  await p.waitForTimeout(3500);
  const o = await p.evaluate(() => ({ ancho: parseFloat(document.querySelector('#pages .pg')?.style.width || 0), lienzos: document.querySelectorAll('#pages canvas').length, paginas: document.querySelectorAll('#pages .pg').length }));
  check('al abrir el original, las páginas tienen el ancho de la pantalla', o.ancho > 300, o);
  check('solo se pintan las páginas cercanas, no el documento entero', o.lienzos > 0 && o.lienzos <= 8, o);
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

{ /* 2b. ida y vuelta con el texto leído: posición, rótulo y estructura por bloques */
  fijarGrupo('lector · ida y vuelta');
  const p = await pagina(MOVIL);
  await p.goto(base + 'lector.html?n=n3#art-40', { waitUntil: 'load' });
  await p.waitForTimeout(2500);
  const bloques = await p.evaluate(() => { const b = [...document.querySelectorAll('#texto > .blq')]; return { n: b.length, cv: b[0] && getComputedStyle(b[0]).contentVisibility }; });
  check('el texto va en bloques que el navegador puede omitir fuera de la vista', bloques.n > 1 && bloques.cv === 'auto', bloques);
  await barras(p);
  const antes = await p.evaluate(() => document.querySelector('.art.actual')?.id);
  await verOriginal(p);
  await p.waitForFunction(() => document.querySelector('#pages canvas'), null, { timeout: 20000 });
  await p.waitForTimeout(500);
  await verTexto(p);
  await p.waitForTimeout(900);
  const d = await p.evaluate(() => { const a = document.querySelector('.art.actual'); return { id: a?.id, top: a && Math.round(a.getBoundingClientRect().top), rotulo: document.querySelector('#loc').textContent, pdf: !document.querySelector('#pdfv').hidden, lienzos: document.querySelectorAll('#pages canvas').length }; });
  check('se vuelve al mismo artículo', d.id === antes && d.top > 0 && d.top < 400, { antes, ...d });
  check('el rótulo es el del artículo', /^Art\. 40/.test(d.rotulo), d.rotulo);
  check('el visor del original queda oculto y sin lienzos en memoria', !d.pdf && d.lienzos === 0, d);
  const y0 = await p.evaluate(() => scrollY);
  await p.mouse.wheel(0, 900);
  await p.waitForTimeout(600);
  check('el texto se desplaza', (await p.evaluate(() => scrollY)) > y0 + 300);
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

{ /* 2c. empezar en el original (enlace directo) y pasar al texto */
  fijarGrupo('lector · desde el original');
  const p = await pagina(MOVIL);
  await p.goto(base + 'lector.html?n=n1&vista=original', { waitUntil: 'load' });
  await p.waitForFunction(() => document.querySelector('#pages canvas'), null, { timeout: 20000 });
  await p.waitForTimeout(500);
  await verTexto(p);
  await p.waitForTimeout(900);
  const t = await p.evaluate(() => ({ url: location.search + location.hash, rotulo: document.querySelector('#loc').textContent, alto: document.querySelector('#texto').getBoundingClientRect().height }));
  check('el texto aparece y la dirección es la del texto', t.alto > 1000 && !/vista=original/.test(t.url), t);
  check('no queda el rótulo «Página N de M · documento original»', !/documento original/.test(t.rotulo), t.rotulo);
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

{ /* 2d. navegador sin requestIdleCallback (Safari): el resto del texto se pinta por partes, no de una vez */
  fijarGrupo('lector · sin requestIdleCallback');
  const p = await pagina(MOVIL, () => { delete window.requestIdleCallback; delete window.cancelIdleCallback; });
  await p.goto(base + 'lector.html?n=n3', { waitUntil: 'load' });
  await p.waitForFunction(() => document.documentElement.classList.contains('listo'), null, { timeout: 15000 });
  const muestras = [];
  for (let i = 0; i < 6; i++) { muestras.push(await p.evaluate(() => document.querySelectorAll('#texto > .blq').length)); await p.waitForTimeout(40); }
  await p.waitForTimeout(3000);
  const total = await p.evaluate(() => document.querySelectorAll('#texto > .blq').length);
  check('los bloques llegan de a poco', muestras[0] < total && new Set(muestras).size > 1, { muestras, total });
  check('al final está todo el texto', total > 10, total);
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

await fin();

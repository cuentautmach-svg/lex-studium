/* Pruebas del Índice normativo y del expediente jurídico (fase 1 del plan A+B).
   Búsqueda, filtros y recuentos, consulta en la dirección (ida y vuelta, Atrás), enlaces antiguos #catalogo, lenguaje
   prudente (nada de «sin reformas», «Vigente» ni «comprobada» sin datos), tratados con sus propios campos, un solo
   expediente para panel y ficha, teclado y foco, hoja de filtros, favoritos, estabilidad visual, desborde en siete anchos
   y dos temas, y privacidad (ni rutas ni claves de los datos privados en el árbol publicado ni en las respuestas de red).
   Uso: npm run test:indice (o LEX_URL=https://…/ npm run test:indice) */
import { execFileSync } from 'node:child_process';
import { iniciar, devices } from './apoyo-pruebas.mjs';
const { base, check, grupo, pagina, pulsar, fin } = await iniciar();
const MOVIL = devices['Pixel 7'], ESCRITORIO = { viewport: { width: 1440, height: 900 } };
const esperar = (p, ms) => p.waitForTimeout(ms);
const filas = p => p.$$eval('#results .ixr', l => l.map(li => li.querySelector('.ixn a').dataset.open));
const desborde = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const abrir = async (p, ruta = '#indice') => { await p.goto(base + ruta, { waitUntil: 'load' }); await p.waitForSelector('#results .ixr, #results .empty', { timeout: 15000 }); await esperar(p, 400); };
/* claves y rutas que solo existen en los datos privados (lex-studium-interno) */
const PRIVADO = /paginas_con_mencion|localizacion_texto|"candidatas"|"cotejo"|historial-legislativo\/n\d|borradores\/n\d+\/v\/|ocr\/resultados\/|"edicion_oficial"/;

/* ---------- 1. Búsqueda y filtros (escritorio) ---------- */
{
  grupo('índice · búsqueda y filtros');
  const p = await pagina(ESCRITORIO);
  const red = [];
  p.on('response', async r => { try { const t = r.headers()['content-type'] || ''; if (/json|javascript|html|text/.test(t)) red.push([r.url(), await r.text()]); } catch {} });
  await abrir(p);
  const todas = await filas(p);
  check('el Índice lista normas nacionales e instrumentos internacionales (62)', todas.length === 62, todas.length);
  check('dos grupos diferenciados: nacionales e internacionales', await p.$$eval('#results h3', h => h.map(x => x.textContent.trim()).join('|')).then(t => /Normas nacionales/.test(t) && /Instrumentos internacionales/.test(t)));
  check('sin vistas Portadas ni Estante en el Índice', !(await p.$('#catalogo .seg [data-view], #results .estanteria')));
  for (const [q, id, que] of [['coip', 'n3', 'la sigla'], ['codigo organico integral penal', 'n3', 'el título sin tildes'], ['449', 'n1', 'el número de Registro Oficial'], ['2008', 'n1', 'el año']]) {
    await p.fill('#cq', q); await esperar(p, 450);
    const r = await filas(p);
    check(`buscar ${que} («${q}») encuentra ${id}`, r.includes(id), r.slice(0, 6));
  }
  await p.fill('#cq', ''); await esperar(p, 450);
  const nDet = await p.$eval('#ixf input[data-f=reformas][value=det]', i => +i.parentElement.querySelector('small').textContent);
  await pulsar(p, '#ixf input[data-f=reformas][value=det]'); await esperar(p, 450);
  const det = await filas(p);
  check('el recuento junto a cada opción coincide con el resultado', det.length === nDet && nDet > 0, [nDet, det.length]);
  check('el contador de resultados lo dice', (await p.textContent('#ccount')).includes(String(det.length)));
  check('la consulta queda en la dirección (#indice?reformas=det)', await p.evaluate(() => location.hash === '#indice?reformas=det'));
  check('no existe el filtro «Con reformas comprobadas» mientras no haya datos aprobados', !(await p.$('#ixf input[value=comp]')));
  await pulsar(p, '#ixf input[data-f=reformas][value=det]'); await esperar(p, 300);
  await pulsar(p, '#ixf input[data-f=ambito][value=int]'); await esperar(p, 450);
  const tr = await filas(p);
  check('el ámbito internacional muestra los 12 tratados', tr.length === 12, tr.length);
  const celdas = await p.$eval('#results .ixr', li => li.textContent);
  check('los tratados usan sus propios datos (adopción, ratificación, vigor para Ecuador, depositario)', /Ratificación o adhesión/.test(celdas) && /vigor para Ecuador/i.test(celdas) && /Depositario/.test(celdas) && !/Reformas posteriores/.test(celdas), celdas.slice(0, 200));
  await pulsar(p, '#ixclear'); await esperar(p, 400);
  check('«Quitar los filtros» devuelve la lista completa', (await filas(p)).length === 62);
  const texto = await p.textContent('#catalogo');
  check('ninguna fila afirma «sin reformas», «Vigente» ni «comprobada»', !/sin reformas|\bVigente\b|\bcomprobadas?\b(?! todavía)/i.test(texto.replace(/«Detectada» no significa comprobada/g, '')), texto.match(/sin reformas|\bVigente\b|comprobad\w+/gi));
  check('«Ninguna detectada» va con su alcance (desde 2021)', /Ninguna detectada/.test(texto) && /1 de enero de 2021/.test(texto));
  check('sin desborde horizontal', (await desborde(p)) <= 0);
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  const fugas = red.filter(([, t]) => PRIVADO.test(t)).map(([u]) => u);
  check('privacidad: ninguna respuesta de red contiene claves o rutas de los datos privados', fugas.length === 0, fugas);
  await p.context().close();
}

/* ---------- 2. Dirección, enlaces antiguos y Atrás ---------- */
{
  grupo('índice · enlaces');
  const p = await pagina(ESCRITORIO);
  await abrir(p, '#catalogo');
  check('el enlace antiguo #catalogo abre el Índice y pasa a #indice', await p.evaluate(() => !document.querySelector('#catalogo').hidden && location.hash === '#indice'));
  await abrir(p, '#indice?ambito=int&orden=titulo&q=derechos');
  const r = await filas(p);
  check('una consulta compartida se restituye (filtros, orden y búsqueda)', r.length > 0 && await p.evaluate(() => document.querySelector('#cq').value === 'derechos' && document.querySelector('#sort').value === 'titulo' && document.querySelector('#ixf input[data-f=ambito][value=int]').checked), r);
  await abrir(p, '#indice?reformas=zzz&desde=abc&orden=malo');
  check('una consulta mal formada se ignora sin errores', (await filas(p)).length === 62 && p.errores.length === 0, p.errores);
  await abrir(p, '#indice?reformas=det');
  const antes = await filas(p);
  await p.evaluate(() => scrollTo(0, 0));
  await pulsar(p, '#results .ixr .ixn a'); await esperar(p, 900);
  const enFicha = await p.evaluate(() => !document.querySelector('#ficha').hidden);
  const enPanel = await p.evaluate(() => !!document.querySelector('#ixe .exp'));
  check('al elegir una norma se abre su expediente (ficha o panel)', enFicha || enPanel);
  if (enFicha) { await p.goBack(); await esperar(p, 900); } else { await p.goto(base + '#ficha-' + antes[0]); await esperar(p, 900); await p.goBack(); await esperar(p, 900); }
  check('al volver de la ficha se conservan los filtros y el resultado', await p.evaluate(() => location.hash.startsWith('#indice?reformas=det')) && JSON.stringify(await filas(p)) === JSON.stringify(antes), await p.evaluate(() => location.hash));
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

/* ---------- 3. Panel del expediente (≥1360 px) y ficha: un solo sistema ---------- */
{
  grupo('índice · expediente');
  const p = await pagina(ESCRITORIO);
  await abrir(p, '#indice?q=coip');
  check('en escritorio ancho, el panel del expediente ocupa su columna', await p.evaluate(() => { const e = document.querySelector('#ixe'); return e && e.getBoundingClientRect().width > 250 && getComputedStyle(e).display !== 'none'; }));
  await pulsar(p, '#results .ixr .ixn a[data-open=n3]'); await esperar(p, 500);
  check('el clic selecciona la fila sin salir del Índice', await p.evaluate(() => document.querySelector('#ficha').hidden && document.querySelector('#results .ixr.sel a')?.dataset.open === 'n3'));
  check('el foco sigue en la fila (↑↓ continúan) y el expediente se anuncia', await p.evaluate(() => document.activeElement?.dataset.open === 'n3' && /Expediente: /.test(document.querySelector('#ixvivo').textContent)), await p.evaluate(() => [document.activeElement?.outerHTML.slice(0, 90), document.querySelector('#ixvivo').textContent]));
  check('la selección queda en la dirección (exp=n3)', await p.evaluate(() => /exp=n3/.test(location.hash)));
  const panel = await p.$eval('#ixe .exp', e => [...e.querySelectorAll('dt')].map(x => x.textContent));
  for (const c of ['Publicación original', 'Última reforma conocida', 'Reformas posteriores detectadas', 'Reformas comprobadas', 'Vigencia', 'Derogación o inconstitucionalidad'])
    check(`el expediente separa «${c}»`, panel.includes(c), panel);
  const vig = await p.$eval('#ixe .exp', e => e.textContent);
  check('la vigencia no se da por confirmada', /No confirmada para todo el articulado/.test(vig) && /Ninguna aprobada todavía/.test(vig));
  await pulsar(p, '#ixe [data-open=n3]'); await esperar(p, 900);
  const ficha = await p.evaluate(() => ({ abierta: !document.querySelector('#ficha').hidden, dt: [...document.querySelectorAll('#s-exp .exp dt')].map(x => x.textContent) }));
  check('«Ficha completa» abre la ficha con la sección Expediente', ficha.abierta && ficha.dt.length > 0, ficha);
  check('panel y ficha muestran los mismos campos (un solo expediente)', JSON.stringify(ficha.dt) === JSON.stringify(panel), [ficha.dt, panel]);
  await p.keyboard.press('Escape'); await esperar(p, 900);
  check('al cerrar la ficha se vuelve al Índice con la misma selección', await p.evaluate(() => document.querySelector('#ficha').hidden && !document.querySelector('#catalogo').hidden && /exp=n3/.test(location.hash)));
  /* tratados: sus propios campos, sin criterios de reforma nacionales */
  await abrir(p, '#indice?ambito=int');
  const t = (await filas(p))[0];
  await pulsar(p, `#results a[data-open="${t}"]`); await esperar(p, 500);
  const tdt = await p.$eval('#ixe .exp', e => [...e.querySelectorAll('dt')].map(x => x.textContent));
  check('el expediente de un tratado muestra firma, ratificación, vigor internacional y para Ecuador y depositario', ['Firma de Ecuador', 'Ratificación o adhesión', 'Entrada en vigor internacional', 'Entrada en vigor para Ecuador', 'Depositario'].every(c => tdt.includes(c)), tdt);
  check('y no aplica los criterios de reforma de las leyes nacionales', !tdt.some(c => /Reformas/.test(c)), tdt);
  /* guardar en favoritos desde el panel y conservarlo */
  await pulsar(p, '#ixe [data-favx]'); await esperar(p, 300);
  check('«Guardar» desde el panel marca el favorito', await p.$eval('#ixe [data-favx]', b => b.getAttribute('aria-pressed') === 'true'));
  await p.reload({ waitUntil: 'load' }); await p.waitForSelector('#results .ixr'); await esperar(p, 400);
  check('el favorito sigue tras recargar', await p.$eval('#ixe [data-favx]', b => b.getAttribute('aria-pressed') === 'true').catch(() => false));
  await pulsar(p, '#ixe [data-favx]'); await esperar(p, 300);
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

/* ---------- 4. Teclado ---------- */
{
  grupo('índice · teclado');
  const p = await pagina({ viewport: { width: 1280, height: 860 } });
  await abrir(p);
  await p.focus('#results .ixr .ixn a');
  await p.keyboard.press('ArrowDown');
  const ids = await filas(p);
  check('↓ pasa a la norma siguiente', await p.evaluate(() => document.activeElement?.dataset.open) === ids[1]);
  await p.keyboard.press('End');
  check('Fin va a la última', await p.evaluate(() => document.activeElement?.dataset.open) === ids.at(-1));
  await p.keyboard.press('Home');
  check('Inicio vuelve a la primera', await p.evaluate(() => document.activeElement?.dataset.open) === ids[0]);
  await p.keyboard.press('Enter'); await esperar(p, 900);
  check('Intro abre la ficha', await p.evaluate(() => !document.querySelector('#ficha').hidden));
  await p.keyboard.press('Escape'); await esperar(p, 900);
  check('Escape cierra la ficha y devuelve el foco a la fila', await p.evaluate(id => document.querySelector('#ficha').hidden && document.activeElement?.dataset.open === id, ids[0]));
  /* a 1280 px los filtros están en la columna lateral, no en una hoja */
  check('a 1280 px los filtros están siempre visibles en la columna', await p.evaluate(() => document.querySelector('#ixrail #ixf') && document.querySelector('#ixf').getBoundingClientRect().height > 200));
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

/* ---------- 5. Celular: hoja de filtros ---------- */
{
  grupo('índice · celular');
  const p = await pagina(MOVIL);
  await abrir(p);
  await pulsar(p, '#ixfb'); await esperar(p, 500);
  check('«Filtros» abre una hoja modal con los filtros', await p.evaluate(() => document.querySelector('#ixsheet').open && !!document.querySelector('#ixsheet #ixf')));
  await pulsar(p, '#ixf input[data-f=ambito][value=int]'); await esperar(p, 400);
  check('el botón de la hoja dice cuántos resultados hay', /12/.test(await p.textContent('#ixver')));
  await p.keyboard.press('Escape'); await esperar(p, 500);
  check('Escape cierra la hoja y devuelve el foco a «Filtros»', await p.evaluate(() => !document.querySelector('#ixsheet').open && document.activeElement?.id === 'ixfb'));
  check('el número de filtros activos aparece en el botón', /\b1$/.test((await p.textContent('#ixfn')).trim()));
  await pulsar(p, '#ixfb'); await esperar(p, 500);
  await p.mouse.click(5, 5); await esperar(p, 500);
  check('tocar fuera de la hoja la cierra', await p.evaluate(() => !document.querySelector('#ixsheet').open));
  const alto = await p.$eval('#results .ixr', li => li.getBoundingClientRect());
  check('las filas no obligan a desplazarse en horizontal', alto.right <= 412 && (await desborde(p)) <= 0, alto);
  const toques = await p.$$eval('#results .ixr .ixn a', l => l.slice(0, 5).map(a => a.closest('.ixr').getBoundingClientRect().height));
  check('cada fila es un blanco táctil cómodo (≥ 44 px)', toques.every(h => h >= 44), toques);
  check('sin errores de JavaScript', p.errores.length === 0, p.errores);
  await p.context().close();
}

/* ---------- 6. Estabilidad visual y desborde: siete anchos, claro y oscuro ---------- */
{
  grupo('índice · anchos y temas');
  for (const tema of ['light', 'dark']) for (const w of [360, 390, 768, 1024, 1280, 1366, 1440]) {
    const p = await pagina({ viewport: { width: w, height: 860 }, colorScheme: tema, hasTouch: w < 800, isMobile: w < 800 },
      () => { window.__cls = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
    await abrir(p);
    await esperar(p, 600);
    const r = await p.evaluate(() => ({ o: document.documentElement.scrollWidth - innerWidth, cls: +window.__cls.toFixed(4), tema: getComputedStyle(document.body).backgroundColor }));
    check(`${w} px · ${tema}: sin desborde y CLS < 0,05`, r.o <= 0 && r.cls < 0.05 && p.errores.length === 0, r);
    await p.context().close();
  }
}

/* ---------- 7. Privacidad del árbol publicado (GitHub Pages publica la rama main tal cual) ---------- */
{
  grupo('privacidad · árbol publicado');
  if (process.env.LEX_URL) check('(se omite contra el sitio publicado)', true);
  else {
    const raiz = new URL('../', import.meta.url).pathname;
    const archivos = execFileSync('git', ['ls-files'], { cwd: raiz, encoding: 'utf8' }).trim().split('\n');
    const rutas = archivos.filter(f => /(^|\/)(historial-legislativo|borradores|ocr\/resultados|privado|decisiones)(\/|\.json)|\.(docx?)$/i.test(f) && !/^scripts\//.test(f));
    check('ninguna ruta de datos privados en el árbol publicado', rutas.length === 0, rutas);
    const datos = archivos.filter(f => /\.(json|html|js|css|txt|md)$/.test(f) && !/^(scripts|docs)\//.test(f));
    const { readFileSync } = await import('node:fs');
    const con = datos.filter(f => PRIVADO.test(readFileSync(raiz + f, 'utf8')));
    check('ningún archivo servido contiene claves de los datos privados', con.length === 0, con);
    const pdf = archivos.filter(f => /\.pdf$/i.test(f) && !/^biblioteca\/(pdf|originales)\//.test(f));
    check('ningún PDF fuera de los textos propios publicados', pdf.length === 0, pdf);
  }
}
await fin();

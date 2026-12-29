/* Lex Studium · trabajador de servicio: lectura sin conexión de lo ya abierto.
   Criterio: la red manda. Con conexión, cada página, dato y texto jurídico se pide siempre a GitHub Pages, así que nunca se
   muestra una versión vieja de una norma por estar guardada. Solo sin conexión se sirve la última copia guardada en este
   dispositivo, y las páginas lo dicen con un aviso. Cada copia lleva la fecha en que se guardó (cabecera x-lex-guardado), para
   que el lector y las fichas puedan decir de cuándo es el texto que muestran sin conexión. No se guardan los PDF originales ni el visor de PDF (pesan varios MB):
   sin conexión, el lector ofrece el Texto. Nada sale del dispositivo: no hay seguimiento ni servicios externos. */
const VERSION = 'v1';
const BASE = 'lex-base-' + VERSION, LECTURAS = 'lex-lecturas-' + VERSION, FICHAS = 'lex-fichas-' + VERSION;
/* lo mínimo para abrir la biblioteca, el lector y las páginas de las normas sin conexión (unos 630 kB) */
const ESENCIAL = ['./', 'index.html', 'lector.html', 'metodologia.html', 'site.webmanifest', 'favicon.svg',
  'js/biblioteca.js', 'js/lector.js', 'js/nucleo/util.js', 'js/nucleo/datos.js', 'js/nucleo/etiquetas.js', 'js/nucleo/fichas.js', 'js/metodologia.js',
  'assets/fuentes/newsreader.woff2', 'assets/fuentes/newsreader-italic.woff2', 'assets/fuentes/archivo.woff2',
  'assets/marca/emblema.svg', 'biblioteca/catalogo.json', 'biblioteca/verificacion.json',
  'css/norma.css', 'js/norma.js', 'biblioteca/enlaces.json'];
/* lo que se guarda al usarlo: textos abiertos, el globo y las imágenes del sitio */
const AL_USAR = /\/(biblioteca\/(textos|compilaciones)\/.+\.json|js\/biblioteca\/globo\.js|assets\/(geo|icons|og|marca)\/[^/]+|biblioteca\/textos\/indice\.json)$/;
const NUNCA = /\.pdf$|\/js\/vendor\//;
/* páginas propias de las normas (normas/<nombre>/): se guardan al abrirlas, aparte y con su propio límite, para que hojear
   fichas no desplace de la caché los textos ya leídos */
const FICHA = /\/normas\/[a-z0-9-]{1,80}\/(index\.html)?$/;

/* con cientos de normas, lo leído no crece sin límite: se conservan las últimas MAXIMO copias (las más antiguas salen primero) */
const MAXIMO = 80, MAX_FICHAS = 60;
const recortar = (c, max) => c.keys().then(ks => Promise.all(ks.slice(0, Math.max(0, ks.length - max)).map(k => c.delete(k))));
/* la copia guardada lleva la fecha en que se guardó; una respuesta de la red nunca la lleva */
const sellar = res => { const h = new Headers(res.headers); h.set('x-lex-guardado', new Date().toISOString());
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h }); };
/* sin conexión, una página de norma que nunca se abrió en este dispositivo lleva a su ficha en la biblioteca guardada
   (servir index.html en normas/<nombre>/ no valdría: sus rutas relativas son las de la raíz) */
async function fichaGuardada(u) {
  const raiz = new URL('./', location.href), nombre = (u.pathname.match(/\/normas\/([a-z0-9-]{1,80})\//) || [])[1];
  let id = '';
  try { const j = await (await caches.match(new URL('biblioteca/enlaces.json', raiz).href)).json();
    id = Object.keys(j).find(k => /^(n\d{1,3}|t-[a-z0-9]{1,24})$/.test(k) && j[k] === nombre) || ''; } catch (e) { /* sin la lista: la biblioteca */ }
  return Response.redirect(new URL(id ? `index.html#ficha-${id}` : 'index.html', raiz).href, 302);
}

self.addEventListener('install', e => {
  /* cada archivo por separado: si uno falla, los demás quedan guardados igualmente */
  e.waitUntil(caches.open(BASE).then(c => Promise.all(ESENCIAL.map(u => fetch(new Request(u, { cache: 'reload' }))
    .then(res => res.ok && res.status === 200 ? c.put(u, sellar(res)) : null).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('lex-') && ![BASE, LECTURAS, FICHAS].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || NUNCA.test(u.pathname)) return;
  const pagina = r.mode === 'navigate';
  e.respondWith((async () => {
    try {
      const res = await fetch(r);
      /* se guarda la copia nueva de lo esencial y de lo leído; nunca respuestas de error ni parciales */
      if (res.ok && res.status === 200 && res.type === 'basic') {
        const ficha = pagina && FICHA.test(u.pathname), esencial = !ficha && (pagina || ESENCIAL.some(x => x !== './' && u.pathname.endsWith('/' + x)));
        const cache = ficha ? FICHAS : esencial ? BASE : AL_USAR.test(u.pathname) ? LECTURAS : '';
        if (cache) { const copia = sellar(res.clone()); caches.open(cache).then(c => c.put(pagina ? u.pathname : r, copia).then(() => cache === BASE || recortar(c, ficha ? MAX_FICHAS : MAXIMO))).catch(() => {}); }
      }
      return res;
    } catch (err) {
      /* sin conexión: la última copia guardada; una página se busca sin sus parámetros (lector.html?n=… → lector.html) */
      const hit = pagina ? await caches.match(u.pathname, { ignoreSearch: true }) : await caches.match(r, { ignoreSearch: false });
      if (hit) return hit;
      if (pagina && FICHA.test(u.pathname)) return fichaGuardada(u);
      const inicio = pagina && await caches.match('index.html', { ignoreSearch: true });
      if (inicio) return inicio;
      throw err;
    }
  })());
});

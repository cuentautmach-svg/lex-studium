/* Lex Studium · trabajador de servicio: lectura sin conexión de lo ya abierto.
   Criterio: la red manda. Con conexión, cada página, dato y texto jurídico se pide siempre a GitHub Pages, así que nunca se
   muestra una versión vieja de una norma por estar guardada. Solo sin conexión se sirve la última copia guardada en este
   dispositivo, y las páginas lo dicen con un aviso. No se guardan los PDF originales ni el visor de PDF (pesan varios MB):
   sin conexión, el lector ofrece el Texto. Nada sale del dispositivo: no hay seguimiento ni servicios externos. */
const VERSION = 'v1';
const BASE = 'lex-base-' + VERSION, LECTURAS = 'lex-lecturas-' + VERSION;
/* lo mínimo para abrir la biblioteca y el lector sin conexión (unos 600 kB) */
const ESENCIAL = ['./', 'index.html', 'lector.html', 'metodologia.html', 'site.webmanifest', 'favicon.svg',
  'js/biblioteca.js', 'js/lector.js', 'js/nucleo/util.js', 'js/nucleo/datos.js', 'js/nucleo/etiquetas.js', 'js/nucleo/fichas.js', 'js/metodologia.js',
  'assets/fuentes/newsreader.woff2', 'assets/fuentes/newsreader-italic.woff2', 'assets/fuentes/archivo.woff2',
  'assets/marca/emblema.svg', 'biblioteca/catalogo.json', 'biblioteca/verificacion.json'];
/* lo que se guarda al usarlo: textos abiertos, el globo y las imágenes del sitio */
const AL_USAR = /\/(biblioteca\/(textos|compilaciones)\/.+\.json|js\/biblioteca\/globo\.js|assets\/(geo|icons|og|marca)\/[^/]+|biblioteca\/textos\/indice\.json)$/;
const NUNCA = /\.pdf$|\/js\/vendor\//;

/* con cientos de normas, lo leído no crece sin límite: se conservan las últimas MAXIMO copias (las más antiguas salen primero) */
const MAXIMO = 80;
const recortar = c => c.keys().then(ks => Promise.all(ks.slice(0, Math.max(0, ks.length - MAXIMO)).map(k => c.delete(k))));

self.addEventListener('install', e => {
  /* cada archivo por separado: si uno falla, los demás quedan guardados igualmente */
  e.waitUntil(caches.open(BASE).then(c => Promise.all(ESENCIAL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('lex-') && k !== BASE && k !== LECTURAS).map(k => caches.delete(k)))).then(() => self.clients.claim()));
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
        const esencial = pagina || ESENCIAL.some(x => x !== './' && u.pathname.endsWith('/' + x));
        if (esencial || AL_USAR.test(u.pathname)) { const copia = res.clone(); caches.open(esencial ? BASE : LECTURAS).then(c => c.put(pagina ? u.pathname : r, copia).then(() => esencial || recortar(c))).catch(() => {}); }
      }
      return res;
    } catch (err) {
      /* sin conexión: la última copia guardada; una página se busca sin sus parámetros (lector.html?n=… → lector.html) */
      const hit = pagina ? (await caches.match(u.pathname, { ignoreSearch: true }) || await caches.match('index.html', { ignoreSearch: true }))
        : await caches.match(r, { ignoreSearch: false });
      if (hit) return hit;
      throw err;
    }
  })());
});

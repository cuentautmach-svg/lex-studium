/* Página propia de una norma (normas/<nombre>/): compartir, copiar las citas con la fecha de hoy, seguir el índice y llevar
   un enlace a un artículo (#art-…) al lector. La página funciona sin este archivo; solo añade estas ayudas. */
const id = document.body.dataset.id || '';
const aviso = m => { const t = document.getElementById('toast'); if (!t) return; t.textContent = m; t.classList.add('on'); clearTimeout(aviso.h); aviso.h = setTimeout(() => t.classList.remove('on'), 2200); };
const copiar = async (texto, ok) => {
  try { await navigator.clipboard.writeText(texto); aviso(ok); }
  catch { aviso('No se pudo copiar: selecciona el texto y cópialo'); }
};

/* un enlace a un artículo (…/normas/coip/#art-140) abre ese artículo en el lector */
const alLector = () => { if (/^#art-[\w.-]{1,40}$/.test(location.hash) && /^n\d{1,3}$/.test(id) && document.querySelector(`a[href$="lector.html?n=${id}"]`))
  location.replace(`../../lector.html?n=${id}${location.hash}`); };
alLector(); addEventListener('hashchange', alLector);

/* la cita de Lex Studium lleva la fecha de consulta: la de hoy */
const hoy = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
const clex = document.getElementById('clex');
if (clex) clex.textContent = clex.textContent.replace('[fecha de consulta]', hoy);

document.addEventListener('click', e => {
  const b = e.target.closest('[data-copy]');
  if (b) { const t = document.getElementById(b.dataset.copy); if (t) copiar(t.textContent.trim(), b.dataset.ok || 'Copiado'); }
});

/* compartir: la hoja del sistema donde la hay; si no, se copia el enlace */
const comp = document.getElementById('fshare');
if (comp) {
  comp.hidden = false;
  comp.addEventListener('click', async () => {
    const url = document.querySelector('link[rel=canonical]')?.href || location.href;
    const title = document.title;
    if (navigator.share) { try { await navigator.share({ title, url }); return; } catch (err) { if (err && err.name === 'AbortError') return; } }
    copiar(url, 'Enlace de la ficha copiado');
  });
}

/* índice: marca el apartado que se está leyendo */
const enlaces = new Map([...document.querySelectorAll('.fx-i a[href^="#"]')].map(a => [a.getAttribute('href').slice(1), a]));
if (enlaces.size && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver(es => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      enlaces.forEach(a => a.removeAttribute('aria-current'));
      enlaces.get(e.target.id)?.setAttribute('aria-current', 'location');
    }
  }, { rootMargin: '-18% 0px -72% 0px' });
  enlaces.forEach((_, k) => { const s = document.getElementById(k); if (s) io.observe(s); });
}

/* sin conexión: esta página es la copia guardada en el dispositivo (sw.js); se dice de cuándo es, porque el estado de la
   norma o sus fuentes pueden haber cambiado después */
const fecha = d => new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
async function sinRed() {
  let el = document.querySelector('.sin-red');
  if (navigator.onLine) { el?.remove(); return; }
  if (el) return;
  el = document.createElement('p'); el.className = 'sin-red'; el.setAttribute('role', 'status');
  el.textContent = 'Sin conexión: ves la copia de esta ficha guardada en el dispositivo. Su estado y sus fuentes pueden haber cambiado.';
  document.body.append(el);
  try {
    const c = await window.caches?.match(location.pathname), g = c && c.headers.get('x-lex-guardado');
    if (g && !isNaN(new Date(g))) el.textContent = `Sin conexión: ves la copia de esta ficha guardada el ${fecha(new Date(g))}. Su estado y sus fuentes pueden haber cambiado.`;
  } catch { /* sin caché accesible: queda el aviso sin fecha */ }
}
addEventListener('online', sinRed); addEventListener('offline', sinRed); sinRed();

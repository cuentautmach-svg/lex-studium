/* Metodología: el índice marca el apartado que se está leyendo. Es solo una ayuda: sin este archivo la página funciona igual. */
const enlaces = new Map([...document.querySelectorAll('.toc a[href^="#"]')].map(a => [a.getAttribute('href').slice(1), a]));
if (enlaces.size && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver(es => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      enlaces.forEach(a => a.removeAttribute('aria-current'));
      enlaces.get(e.target.id)?.setAttribute('aria-current', 'location');
    }
  }, { rootMargin: '-20% 0px -70% 0px' });
  enlaces.forEach((_, id) => { const s = document.getElementById(id); if (s) io.observe(s); });
}

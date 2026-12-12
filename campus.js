/* Navegación: estado de presentación. Las claves de almacenamiento y los registros jurídicos no cambian. */
function syncCampusNavigation(page) {
  const currentPage = page || document.querySelector('.page.active')?.id || 'biblioteca';
  const currentSection = currentPage === 'biblioteca' ? lexShelf : currentPage;
  document.body.dataset.section = currentSection;
  document.querySelectorAll('.lex-nav button').forEach(button => {
    if (button.dataset.section === currentSection) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
}
const lexIsReading = () => document.getElementById('catalog').classList.contains('reading');

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && lexIsReading()) { event.preventDefault(); returnToCatalog(); }
  /* "/" lleva al buscador, como en las herramientas de consulta habituales. */
  const typing = event.target.closest?.('input, textarea, select, [contenteditable="true"]');
  if (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const search = document.getElementById('lawSearch');
    if (!search.offsetParent) return;
    event.preventDefault();
    search.focus();
    search.select();
  }
});
window.addEventListener('popstate', () => {
  const match = location.hash.match(/^#norma-(\d+)$/);
  if (history.state?.lexRecord && match && laws[Number(match[1])] && !lexIsReading()) {
    lexSelectedLaw = Number(match[1]);
    lexLibraryLimit = Math.max(lexLibraryLimit, laws.length);
    renderLibrary();
    setLibraryReading(true);
    document.getElementById('recordTitle')?.focus({ preventScroll: true });
  } else if (!history.state?.lexRecord && lexIsReading()) {
    returnToCatalog(true);
  }
});
/* Al cruzar 1024 px la ficha pasa de página completa a columna (y viceversa) sin perder la norma. */
lexSplitView.addEventListener('change', () => {
  if (lexSplitView.matches && lexIsReading()) {
    setLibraryReading(false);
    if (history.state?.lexRecord) history.replaceState(null, '', '#norma-' + lexSelectedLaw);
  }
});

syncCampusNavigation('biblioteca');
lexInitHome();
renderLibrary();
const initialRecord = location.hash.match(/^#norma-(\d+)$/);
if (initialRecord && laws[Number(initialRecord[1])]) {
  lexLibraryLimit = laws.length;
  openLaw(Number(initialRecord[1]));
}

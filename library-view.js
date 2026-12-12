/* Biblioteca: lista, ficha y estantes. Los registros jurídicos de index.html son la única fuente. */
'use strict';
const LEX_PAGE_SIZE = 10;
const LEX_SAVED_ENABLED = false; /* Mis lecturas en preparación: se oculta el botón de guardar. */
let lexLibraryLimit = LEX_PAGE_SIZE;
let lexLibraryFilter = '';
let lexSelectedLaw = 0;
let lexShelf = 'leyes';
let lexCatalogScroll = 0;
let lexAnimateList = true;
const lexSplitView = matchMedia('(min-width:1024px)');
const lexNormalizeSearch = value => String(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('es');
const lexIcon = path => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const lexExternal = lexIcon('<path d="M7 17 17 7M8 7h9v9"/>');
const lexBookmark = () => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v17l-6-4-6 4Z"/></svg>';
const lexMonths = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const lexTypeCodes = { 'Constitución': 'CRE', 'Código': 'CÓD', 'Ley orgánica': 'LO', 'Ley': 'LEY', 'Normativa': 'NOR', 'Reglamento': 'REG', 'Jurisprudencia': 'JUR' };
const lexTypeCode = type => lexTypeCodes[type] || type.slice(0, 3).toUpperCase();
/* Clave sin acentos para el color propio de cada tipo de norma. */
const lexTypeKey = type => ({ 'Constitución': 'cre', 'Código': 'cod', 'Ley orgánica': 'lo', 'Ley': 'ley', 'Normativa': 'nor', 'Reglamento': 'reg', 'Jurisprudencia': 'jur' })[type] || 'otro';
const lexQuickSearches = [['Constitución', 'constitucion'], ['COIP', 'coip'], ['Código Civil', 'codigo civil'], ['COGEP', 'cogep'], ['Código del Trabajo', 'codigo del trabajo'], ['Datos personales', 'datos personales']];

/* Accesos rápidos y cifras reales del catálogo. Se llama cuando los datos ya están cargados. */
function lexInitHome() {
  const quick = document.getElementById('lexQuick');
  if (quick) quick.innerHTML = lexQuickSearches.map(([label, query]) => `<button class="lex-chip" type="button" data-query="${esc(query)}" aria-pressed="false" onclick="lexQuickSearch(this.dataset.query)">${esc(label)}</button>`).join('');
  const stats = document.getElementById('lexStats');
  if (stats) {
    const latest = lawSources.map(source => lexReviewDate(source.review)).filter(Boolean).sort((a, b) => b.iso.localeCompare(a.iso))[0];
    stats.innerHTML = latest ? `Enlaces revisados al <time datetime="${latest.iso}">${latest.text}</time>` : '';
  }
  lexSyncQuick();
}
function lexSyncQuick() {
  const query = lexNormalizeSearch(document.getElementById('lawSearch')?.value || '').trim();
  document.querySelectorAll('.lex-chip[data-query]').forEach(chip => chip.setAttribute('aria-pressed', String(chip.dataset.query === query)));
}
function lexQuickSearch(query) {
  const input = document.getElementById('lawSearch');
  input.value = lexNormalizeSearch(input.value).trim() === query ? '' : query;
  lexAnimateList = true;
  renderLibrary();
}
function lexSearchChanged() { renderLibrary(); }

function lexMotionAllowed() {
  return document.documentElement.dataset.input !== 'keyboard' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function lexPlayEntrance(element) {
  if (!element || !lexMotionAllowed()) return;
  element.classList.remove('is-entering');
  void element.offsetWidth;
  element.classList.add('is-entering');
  clearTimeout(element.lexEnterTimer);
  element.lexEnterTimer = setTimeout(() => element.classList.remove('is-entering'), 600);
}
/* "08/11/2026" → { iso: "2026-11-08", text: "8 nov 2026" } */
function lexReviewDate(value) {
  const match = String(value || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, day, month, year] = match;
  const monthName = lexMonths[Number(month) - 1];
  return monthName ? { iso: `${year}-${month}-${day}`, text: `${Number(day)} ${monthName} ${year}` } : null;
}

function renderLibrary() {
  const query = lexNormalizeSearch(document.getElementById('lawSearch')?.value || '').trim();
  const area = document.getElementById('lawArea')?.value || 'Todas las áreas';
  const type = document.getElementById('lawType')?.value || 'Todos los tipos';
  const savedOnly = document.getElementById('lawSaved')?.value === 'saved';
  const signature = JSON.stringify([query, area, type, savedOnly]);
  if (signature !== lexLibraryFilter) { lexLibraryLimit = LEX_PAGE_SIZE; lexLibraryFilter = signature; }
  const favorites = new Set(store().savedLaws || []);
  const words = query.split(/\s+/).filter(Boolean);
  const filtered = laws.map((law, index) => ({ law, index })).filter(({ law }) =>
    words.every(word => lexNormalizeSearch(law.join(' ')).includes(word)) &&
    (area === 'Todas las áreas' || law[1] === area) &&
    (type === 'Todos los tipos' || law[2] === type) && (!savedOnly || favorites.has(law[0])));
  const shown = filtered.slice(0, lexLibraryLimit);
  const grid = document.getElementById('lawGrid');
  if (!grid) return;
  const active = document.activeElement;
  const focusedFavorite = active?.matches('.lex-row-save') ? active.dataset.lawIndex : null;
  const focusedDetailSave = active?.id === 'detailSave';
  if (!shown.some(item => item.index === lexSelectedLaw)) lexSelectedLaw = shown[0]?.index ?? null;
  grid.innerHTML = shown.length ? shown.map(({ law, index }, position) => {
    const saved = favorites.has(law[0]);
    const selected = index === lexSelectedLaw;
    return `<li class="lex-row catalog-entry${selected ? ' selected' : ''}" data-law-index="${index}" style="--i:${Math.min(position, 7)}">
      <button class="lex-row-open catalog-select" type="button" data-law-index="${index}" aria-controls="lawDetail"${selected ? ' aria-current="true"' : ''} onclick="openLaw(${index}, this)"><span class="lex-doc-badge" data-kind="${lexTypeKey(law[2])}" aria-hidden="true">${esc(lexTypeCode(law[2]))}</span><span class="lex-row-text"><span class="lex-row-title catalog-title" id="lawTitle${index}">${esc(law[0])}</span><span class="lex-row-meta"><span class="lex-tag">${esc(law[1])}</span><span>${esc(law[2])}</span></span></span></button>
      ${LEX_SAVED_ENABLED ? `<button class="lex-row-save save-law${saved ? ' saved' : ''}" type="button" data-law-index="${index}" aria-label="${saved ? 'Quitar de Mis lecturas' : 'Guardar en Mis lecturas'}: ${esc(law[0])}" aria-pressed="${saved}" onclick="toggleSavedByIndex(${index})">${lexBookmark()}</button>` : ''}
    </li>`;
  }).join('') : `<li class="lex-empty catalog-empty"><h3>${savedOnly ? 'Aún no guardas ninguna norma.' : 'No encontramos esa norma.'}</h3><p>${savedOnly ? 'Usa el marcador junto a cada norma para tenerla aquí.' : 'Prueba con otra palabra o cambia los filtros.'}</p><button class="lex-link" type="button" onclick="${savedOnly ? "openLibrary('leyes')" : 'resetLibraryFilters()'}">${savedOnly ? 'Explorar la biblioteca' : 'Limpiar búsqueda y filtros'}</button></li>`;
  const status = document.getElementById('libraryResultStatus');
  if (status) status.textContent = filtered.length ? `${shown.length} de ${filtered.length} ${filtered.length === 1 ? 'norma' : 'normas'}` : 'Sin resultados';
  const more = document.getElementById('lawLoadMore');
  if (more) more.hidden = shown.length >= filtered.length;
  document.getElementById('catalog').classList.toggle('no-results', !shown.length);
  if (lexShelf !== 'archivos') lexShelf = savedOnly ? 'guardadas' : 'leyes';
  renderLawDetail();
  updateLibraryHeading();
  const savedCount = document.getElementById('savedNavCount');
  if (savedCount) { savedCount.textContent = favorites.size; savedCount.dataset.count = favorites.size; savedCount.setAttribute('aria-label', `${favorites.size} guardadas`); }
  if (typeof syncCampusNavigation === 'function') syncCampusNavigation();
  lexSyncQuick();
  if (lexAnimateList) { lexAnimateList = false; lexPlayEntrance(grid); }
  if (focusedFavorite !== null) {
    const replacement = grid.querySelector(`.lex-row-save[data-law-index="${focusedFavorite}"]`);
    (replacement || grid.querySelector('.lex-empty button'))?.focus({ preventScroll: true });
  } else if (focusedDetailSave) {
    (document.getElementById('detailSave') || grid.querySelector('.lex-empty button'))?.focus({ preventScroll: true });
  }
}

function renderLawDetail() {
  const pane = document.getElementById('lawDetail');
  if (!pane) return;
  const back = `<button class="lex-back" type="button" onclick="returnToCatalog()">${lexIcon('<path d="M19 12H5m6-6-6 6 6 6"/>')}Volver a la lista</button>`;
  if (lexSelectedLaw === null || !laws[lexSelectedLaw]) {
    pane.innerHTML = `${back}<div class="lex-record-body lex-record-empty"><h2 id="recordTitle" tabindex="-1">Ninguna norma seleccionada.</h2><p>Elige una norma de la lista para leer su ficha y abrir su fuente.</p></div>`;
    return;
  }
  const index = lexSelectedLaw, law = laws[index], reference = lawSources[index];
  const saved = isLawSaved(law[0]);
  const url = /^https:\/\//.test(reference.url) ? reference.url : '';
  const pdf = /^https:\/\//.test(reference.pdf || '') ? reference.pdf : '';
  const reviewed = lexReviewDate(reference.review);
  const reviewedText = reviewed ? `<time datetime="${reviewed.iso}">${reviewed.text}</time>` : esc(reference.review);
  pane.innerHTML = `${back}<div class="lex-record-body">
    <div class="lex-record-kind"><span class="lex-doc-badge" data-kind="${lexTypeKey(law[2])}" aria-hidden="true">${esc(lexTypeCode(law[2]))}</span><span><b>${esc(law[2])}</b>${esc(law[1])}</span></div>
    <h2 id="recordTitle" class="lex-record-title" tabindex="-1">${esc(law[0])}</h2>
    <p class="lex-record-summary">${esc(law[3])}</p>
    <div class="lex-record-actions">${url ? `<a class="lex-button primary record-source" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Consultar fuente oficial${lexExternal}</a>` : '<span class="lex-unavailable">Fuente no disponible</span>'}${pdf ? `<a class="lex-button record-pdf" href="${esc(pdf)}" target="_blank" rel="noopener noreferrer">Abrir PDF${lexExternal}</a>` : ''}${LEX_SAVED_ENABLED ? `<button id="detailSave" class="lex-button lex-save${saved ? ' saved' : ''}" type="button" aria-pressed="${saved}" onclick="toggleSavedByIndex(${index})">${lexBookmark()}${saved ? 'Guardada' : 'Guardar'}</button>` : ''}</div>
    <dl class="lex-facts"><div><dt>Materia</dt><dd>${esc(law[1])}</dd></div><div><dt>Tipo de fuente</dt><dd>${esc(law[2])}</dd></div>${reference.edition ? `<div><dt>Edición o referencia</dt><dd>${esc(reference.edition)}</dd></div>` : ''}</dl>
    <p class="lex-note law-note">${esc(reference.note)}</p>
    <div class="lex-verified">${lexIcon('<path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6l-7-3Z"/><path d="m9 12 2.2 2.2L15.5 10"/>')}<p>Enlace revisado el ${reviewedText}<span>Contrasta siempre las reformas vigentes en el Registro Oficial.</span></p></div>
  </div>`;
}

/* Por debajo de 1024 px la ficha ocupa la página; desde 1024 px se lee junto a la lista. */
function setLibraryReading(on) {
  const catalog = document.getElementById('catalog');
  const reading = Boolean(on) && !lexSplitView.matches;
  catalog.classList.toggle('reading', reading);
  document.querySelector('.library-heading').hidden = reading;
  document.getElementById('catalogToolbar').hidden = reading || lexShelf === 'archivos';
}
function openLaw(index, trigger) {
  if (!laws[index]) return;
  lexSelectedLaw = index;
  renderLibrary();
  const pane = document.getElementById('lawDetail');
  if (lexSplitView.matches) {
    if (location.hash !== '#norma-' + index) history.replaceState(null, '', '#norma-' + index);
    pane.scrollTop = 0;
  } else {
    lexCatalogScroll = scrollY;
    setLibraryReading(true);
    if (!history.state?.lexRecord) history.pushState({ lexRecord: true }, '', '#norma-' + index);
    else history.replaceState({ lexRecord: true }, '', '#norma-' + index);
    scrollTo({ top: 0, behavior: 'instant' });
  }
  lexPlayEntrance(pane);
  document.getElementById('recordTitle')?.focus({ preventScroll: true });
}
function returnToCatalog(fromHistory = false) {
  const wasReading = document.getElementById('catalog').classList.contains('reading');
  setLibraryReading(false);
  if (history.state?.lexRecord && !fromHistory) history.back();
  if (wasReading) scrollTo({ top: lexCatalogScroll, behavior: 'instant' });
  const replacement = document.querySelector(`.lex-row-open[data-law-index="${lexSelectedLaw}"]`) || document.querySelector('.lex-empty button');
  replacement?.focus({ preventScroll: true });
}
function loadMoreLaws() {
  const previousCount = document.querySelectorAll('#lawGrid .lex-row').length;
  lexLibraryLimit += LEX_PAGE_SIZE;
  renderLibrary();
  document.querySelectorAll('#lawGrid .lex-row-open')[previousCount]?.focus({ preventScroll: true });
}
function lexFilterChanged() { lexAnimateList = true; renderLibrary(); }
function resetLibraryFilters() {
  document.getElementById('lawSearch').value = '';
  document.getElementById('lawArea').selectedIndex = 0;
  document.getElementById('lawType').selectedIndex = 0;
  document.getElementById('lawSaved').value = lexShelf === 'guardadas' ? 'saved' : 'all';
  lexAnimateList = true;
  renderLibrary();
  document.getElementById('lawSearch').focus({ preventScroll: true });
}
function updateLibraryHeading() {
  const headings = {
    leyes: ['El Derecho ecuatoriano, en una sola búsqueda.', `${laws.length} normas con enlace a su fuente oficial, organizadas por materia y tipo. Abre la ficha y consulta el texto vigente.`],
    guardadas: ['Mis lecturas', 'Las normas que guardaste en este dispositivo.'],
    archivos: ['Material compartido', 'Apuntes, guías y documentos subidos por la administración. Consúltalos y descárgalos gratis.']
  };
  const copy = headings[lexShelf] || headings.leyes;
  document.getElementById('libraryHeading').textContent = copy[0];
  document.getElementById('libraryIntro').textContent = copy[1];
  document.getElementById('catalogIndexTitle').textContent = lexShelf === 'guardadas' ? 'Guardadas' : 'Normas';
}
function openLibrary(which = 'leyes', reset = true) {
  const previous = document.getElementById('biblioteca').classList.contains('active') ? lexShelf : null;
  if (/^#norma-/.test(location.hash) || history.state?.lexRecord) history.replaceState(null, '', location.pathname + location.search);
  lexShelf = ['leyes', 'guardadas', 'archivos'].includes(which) ? which : 'leyes';
  document.getElementById('lexShelfLaws').hidden = lexShelf === 'archivos';
  document.getElementById('lexShelfFiles').hidden = lexShelf !== 'archivos';
  if (reset && lexShelf !== 'archivos') {
    document.getElementById('lawSearch').value = '';
    document.getElementById('lawArea').selectedIndex = 0;
    document.getElementById('lawType').selectedIndex = 0;
  }
  if (lexShelf !== 'archivos') document.getElementById('lawSaved').value = lexShelf === 'guardadas' ? 'saved' : 'all';
  goById('biblioteca');
  setLibraryReading(false);
  lexAnimateList = previous !== lexShelf;
  if (lexShelf === 'archivos') lexLoadDocuments(false); else renderLibrary();
  updateLibraryHeading();
  syncCampusNavigation('biblioteca');
  if (previous !== lexShelf) document.getElementById('libraryHeading').focus({ preventScroll: true });
}

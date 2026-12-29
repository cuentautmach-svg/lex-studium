/* Comprueba la política de seguridad de contenido (CSP) de las páginas publicadas:
   - ninguna fuente, hoja de estilo ni script de terceros (las fuentes están en assets/fuentes);
   - object-src 'none', base-uri 'self' y form-action 'self' en todas;
   - en index.html, frame-src admite solo el propio sitio y los portales oficiales cuyos PDF se pueden mostrar en la ficha
     (campo «pdf» de biblioteca/catalogo.json, más los destinos de sus redirecciones conocidas): si se añade una norma de
     otro portal, esta prueba avisa.
   - las páginas propias de las normas (normas/<nombre>/index.html) cumplen las mismas reglas.
   Uso: node scripts/comprobar-csp.mjs (npm run test:csp) */
import { readFile, readdir } from 'node:fs/promises';
const raiz = new URL('../', import.meta.url);
let fallos = 0;
const ok = (c, m, extra = '') => { console.log(`${c ? '✓' : '✗'} ${m}${c || !extra ? '' : ' — ' + extra}`); if (!c) fallos++; };
const politica = html => { const m = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/); if (!m) return null;
  return Object.fromEntries(m[1].split(';').map(x => x.trim().split(/\s+/)).filter(x => x[0]).map(([k, ...v]) => [k, v])); };
/* las páginas propias de las normas (normas/<nombre>/, scripts/paginas-normas.mjs) cumplen lo mismo */
const normas = (await readdir(new URL('normas/', raiz), { withFileTypes: true }).catch(() => [])).filter(e => e.isDirectory()).map(e => `normas/${e.name}/index.html`);
ok(normas.length > 0, `páginas propias de las normas: ${normas.length}`);
for (const pagina of ['index.html', 'lector.html', 'metodologia.html', ...normas]) {
  const html = await readFile(new URL(pagina, raiz), 'utf8'), p = politica(html);
  if (!p) { ok(false, `${pagina}: tiene CSP`); continue; }
  for (const d of ['script-src', 'style-src', 'font-src']) ok((p[d] || []).every(v => !/^https?:/.test(v)), `${pagina}: ${d} sin orígenes de terceros`, (p[d] || []).join(' '));
  ok(!/https?:\/\/fonts\.(googleapis|gstatic)\.com/.test(html), `${pagina}: no carga fuentes de Google`);
  ok(String(p['object-src']) === "'none'" && String(p['base-uri']) === "'self'" && String(p['form-action']) === "'self'", `${pagina}: object-src 'none', base-uri y form-action 'self'`);
  ok(!(p['script-src'] || []).some(v => v === "'unsafe-inline'" || v === "'unsafe-eval'"), `${pagina}: script-src sin 'unsafe-inline' ni 'unsafe-eval'`);
  if (pagina === 'index.html') {
    const cat = JSON.parse(await readFile(new URL('biblioteca/catalogo.json', raiz), 'utf8'));
    const lista = Array.isArray(cat) ? cat : Object.values(cat).find(Array.isArray);
    /* destinos de redirecciones comprobadas (curl -L, 25-XII-2026): la CSP se aplica también al destino de una redirección */
    const REDIRIGE_A = { 'https://www.educacionsuperior.gob.ec': ['https://educacion.gob.ec'] };
    const iniciales = [...new Set(lista.map(x => x && x.pdf).filter(u => /^https?:/.test(u || '')).map(u => new URL(u).origin))];
    const usados = [...new Set(iniciales.flatMap(o => [o, ...(REDIRIGE_A[o] || [])]))].sort();
    const fs = p['frame-src'] || [];
    ok(usados.every(o => fs.includes(o)), 'index.html: frame-src incluye cada portal oficial con PDF embebible', usados.filter(o => !fs.includes(o)).join(' '));
    ok(fs.every(v => v === "'self'" || usados.includes(v)), 'index.html: frame-src no admite orígenes que no se usan', fs.filter(v => v !== "'self'" && !usados.includes(v)).join(' '));
  }
}
console.log(fallos ? `${fallos} comprobaciones fallidas` : 'CSP comprobada');
process.exit(fallos ? 1 : 0);

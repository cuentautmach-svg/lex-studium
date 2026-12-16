/* Script de cabecera de Lex Studium: fuente del bloque <script data-cabecera> que llevan index.html, lector.html y metodologia.html.
   Va incrustado, y no como archivo aparte, porque un script externo en <head> obliga a esperar su descarga antes de la primera
   pintura: en red lenta (Slow 4G) retrasaba el primer contenido unos 0,6 s. La CSP de cada página lo autoriza por su huella SHA-256
   ('sha256-…' en script-src), de modo que solo este texto exacto puede ejecutarse en línea.
   No se edita en las páginas: se edita aquí y se ejecuta `node scripts/cabecera.mjs`, que copia el código y actualiza la huella;
   `npm run test:cabecera` comprueba que las tres páginas coinciden con este archivo.

   Lo que decide antes de pintar (los módulos corren después de la primera pintura):
   - el tema elegido en Mi espacio › Preferencias (lexv2.theme: light, dark o, si falta, el del sistema) y el color de la barra
     del navegador a juego, para que no destelle el tema equivocado;
   - en el lector, el tema de lectura (papel, sepia, noche);
   - en la biblioteca, la vista que pide la dirección (#indice o #catalogo, #tratados, #mi-espacio; sin la consulta que sigue a «?»): se muestra desde la primera pintura
     en lugar de enseñar antes la Sala; js/biblioteca.js retira la marca al tomar el control;
   - la clase js en <html>, que usan las reservas de espacio mientras llegan los datos. */
// --- código incrustado ---
(()=>{const R=document.documentElement,leer=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}};
R.classList.add('js');
/* color de la barra: con un tema elegido, las dos etiquetas theme-color toman el de ese tema; js/biblioteca.js la llama al cambiarlo */
const barra=t=>document.querySelectorAll('meta[name="theme-color"][media]').forEach((m,_,ms)=>{
 if(!m.dataset.c)ms.forEach(x=>x.dataset.c=x.content);
 const de=v=>[...ms].find(x=>x.media.includes(v))?.dataset.c;
 m.content=t==='light'||t==='dark'?de(t)||m.dataset.c:m.dataset.c});
self.lexBarra=barra;
const t=leer('lexv2.theme');if(t==='light'||t==='dark'){R.dataset.theme=t;barra(t)}
if(/\/lector(\.html)?$/.test(location.pathname)){const p=leer('lexv2.lectorpref');if(p&&['papel','sepia','noche'].includes(p.tema))R.dataset.lectura=p.tema}
if(R.hasAttribute('data-comp')){let h=location.hash.slice(1).split('?')[0];try{h=decodeURIComponent(h)}catch(e){}
 const v={catalogo:'catalogo',indice:'catalogo',tratados:'tratados','mi-espacio':'espacio',lecturas:'espacio',espacio:'espacio'}[h]||(/^e-(lecturas|col|notas|perfil|pref)$/.test(h)?'espacio':'');
 if(v)R.dataset.vistaInicial=v}
})();

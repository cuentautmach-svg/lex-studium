/* Lo que dibuja la imagen para compartir de cada norma (scripts/imagen-normas.mjs) y su huella. paginas-normas.mjs compara
   la huella guardada en assets/og/normas/indice.json con la actual para avisar de una imagen que ya no corresponde a su
   ficha. La imagen no muestra el estado de verificación ni fechas: solo cambia si cambian el título, la portada o la marca. */
import { createHash } from 'node:crypto';
import * as F from '../js/nucleo/fichas.js';
export const VERSION_IMAGEN = 1;   /* súbela si cambia el diseño de la imagen: todas se regeneran */
export const cejaImagen = d => [F.signatura(d), d.org || d.area, d.org ? d.sub : d.ty].filter(Boolean);
/* la portada lleva un número de orden en el id de su trama (cambia según cuántas se dibujaron antes): no cuenta */
export const huellaImagen = d => createHash('sha256').update(JSON.stringify([VERSION_IMAGEN, d.t, d.ab || '', cejaImagen(d), F.coverSVG(d).replace(/(id="t|url\(#t)\d+/g, '$1'), F.pal(d).c])).digest('hex').slice(0, 16);

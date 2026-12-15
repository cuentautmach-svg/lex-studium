# Lector jurídico · fase 3 (rama `fase-3/lector-juridico`, sin publicar)

## Qué hay
- `lector.html?n=n1` + `js/lector.js`: índice anidado (títulos, capítulos, secciones, parágrafos con su intervalo de artículos), artículos con enlace propio (`#art-66`, `#dt-5`, `#rt-16`, `#dd`, `#df`), búsqueda por número («66», «transitoria quinta», «transición 16») o por palabras (todas deben aparecer en el artículo), cita y enlace de cada artículo, «continúa donde lo dejaste» y tamaño del texto.
- Datos locales: `lexv2.lectura` (último artículo visible por norma) y `lexv2.lectorfs` (tamaño). Ambos se validan al importar copias de datos (`js/biblioteca.js`, `clean`).
- La ficha de la Constitución muestra «Leer aquí» (`TEXTOS=['n1']` en `js/biblioteca.js`).
- `biblioteca/textos/n1.json`: generado por `scripts/lector/convertir-constitucion.py` desde el PDF de la Asamblea Nacional (reformas de 2011). El script comprueba la numeración (444 artículos, 30 transitorias, 30 artículos del régimen de transición) y no escribe nada si falla. Conserva el texto tal como está en el PDF, erratas incluidas.

## Límites conocidos
- El texto no incorpora las enmiendas de 2021 y 2024: la página lo advierte antes del texto y en cada cita.
- Las compilaciones de Ediciones Legales/Defensoría llevan reserva expresa de derechos: no se usan.

## Decisiones pendientes para la persona responsable
1. Fuente del texto para las demás normas (y para la Constitución con las enmiendas de 2021 y 2024).
2. Si se consulta a la Defensoría sobre el uso de sus compilaciones.
3. Notas y subrayados dentro del lector (siguiente paso técnico).

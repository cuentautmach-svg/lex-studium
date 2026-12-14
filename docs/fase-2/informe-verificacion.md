# Fase 2 · Verificación jurídica de la biblioteca

Verificado el 14 de diciembre de 2026, en la rama `fase-2/verificacion-juridica`. Este documento es interno: `docs/` no se publica en GitHub Pages.

Los datos completos están en `biblioteca/verificacion.json`. Este informe los resume.

## 1. Procedimiento

1. **Publicación y reformas.** Se toma el número y la fecha que dan las fuentes del catálogo. Luego se busca la edición en el índice público del Registro Oficial (`wp-sitemap.xml`, 26.327 ediciones). Los números se repiten entre periodos, así que la edición se identifica por número, tipo (Registro Oficial, Suplemento, Segundo Suplemento…, Edición Constitucional) **y fecha**.
2. **Cotejo del sumario.** La página de cada edición publica su sumario, pero no el PDF. Un dato queda como «revisado» solo si el sumario nombra la norma. Si la edición existe pero el sumario no la nombra, o no tiene sumario (frecuente antes de 2009), el dato queda como «referencia».
3. **Compilaciones.** Los PDF de la Biblioteca de la Defensoría Pública son compilaciones de Ediciones Legales/FielWeb. Su encabezado dice «Última reforma: …». Se usan como referencia, nunca como texto oficial.
4. **Vigilancia de reformas.** Se descargaron los sumarios de las 8.128 ediciones indexadas desde 2021-01-01 (`scripts/vigilar-registro-oficial.mjs`). En ellos se buscaron leyes reformatorias, enmiendas, derogatorias y sentencias de inconstitucionalidad posteriores a la fecha de corte de cada texto.
5. **Tratados.** Se consultó el registro del depositario: Colección de Tratados de la ONU y tablas de estado de la HCCH. Los portales de la OEA y de la OIT (NORMLEX) rechazan clientes automáticos: sus datos quedan pendientes, salvo lo que publica la Defensoría Pública como referencia.
6. **Enlaces.** `scripts/verificar-enlaces.mjs` revisa cada enlace del catálogo y de las fuentes.

### Niveles

| Nivel | Significado |
|---|---|
| ✔ revisado | El número y la fecha constan en la edición oficial cuyo sumario nombra la norma, en un facsímil oficial o en el depositario. |
| ◐ referencia | Dato de una compilación o documento alojado en un portal oficial, o edición que existe pero cuyo sumario no nombra la norma. |
| ○ pendiente | No se pudo verificar. |

### Límites

- Que una ley reformatoria aparezca en el sumario prueba que se publicó, no qué artículos cambió.
- Las leyes «reformatorias de varios cuerpos legales» no siempre nombran cada código en el sumario: pueden escaparse.
- La vigilancia cubre 2021–2026. Para textos con corte anterior (p. ej., COOTAD 2015, Defensa del Consumidor 2011), las reformas de esos años intermedios no están revisadas.
- «Sin derogación detectada» no equivale a confirmar la vigencia de todo el articulado.

## 2. Hallazgos principales

- **No existe un texto consolidado oficial.** Ningún portal oficial ecuatoriano publica textos consolidados con valor oficial. El portal del Registro Oficial ofrece sumarios. La Asamblea aloja algunos facsímiles originales y la Defensoría aloja compilaciones privadas.
- **Publicación original:** 24 de 37 normas revisadas en el sumario oficial, 8 como referencia (ediciones sin sumario o que no nombran la norma) y 5 pendientes (ediciones no localizadas: COPFP 2S 306, Defensa del Consumidor S 116, Compañías RO 312, Inquilinato RO 196, Seguridad Social S 465).
- **Textos desactualizados.** Hay leyes reformatorias o enmiendas publicadas después del texto que enlaza la biblioteca en 12 normas: Constitución (enmiendas de 2021 y 2024), COOTAD (5 leyes reformatorias), COMF, COPFP, COESCCI (2), Código del Ambiente (2), COPCI, Participación Ciudadana, Código de la Democracia, Movilidad Humana (4), Seguridad Social (2) y LRTI (2). Además hay una fe de erratas de la reforma a la LOSNCP (7S 141, 8-oct-2025).
- **Recursos Hídricos:** la sentencia 45-15-IN/22 (EC 34, 6-may-2022) declara, según el sumario, la inconstitucionalidad por la forma de la ley y su reglamento. Su vigencia queda **pendiente** hasta leer los efectos de la sentencia.
- **Código del Trabajo:** la compilación dice «última reforma S 286, 18-05-2026», pero ningún sumario de esa fecha muestra una reforma laboral. Queda pendiente.
- **Errores del catálogo actual:**
  - n22 LOTAIP usa la fecha 07/07/2023, tomada de metadatos erróneos de la Defensoría. La publicación es el 2S 245 de 7-feb-2023.
  - n29 dice 07/02/2023, pero el PDF enlazado tiene corte 27-08-2021.
  - n27 muestra «2024», que es la carpeta de carga del archivo.
  - n8 usa el corte 2025-06-26, aunque hay una compilación de 2026-10-02.


## Resultados por norma

En la columna «Reformas posteriores detectadas» se listan las publicadas después del corte del texto que enlaza la biblioteca.

| Id | Norma | Publicación original | Estado | Última reforma conocida | Estado | Reformas posteriores detectadas | Vigencia |
|---|---|---|---|---|---|---|---|
| n1 | Constitución de la República del Ecuador | RO 449, 2008-10-20 | ◐ referencia | — | ○ pendiente | 2021-01-26 (enmienda); 2024-05-30 (enmienda) | ◐ referencia |
| n2 | Código Civil | S 46 (codificación), 2005-06-24 | ◐ referencia | EC 15, 2022-03-14 | ◐ referencia | ninguna posterior al corte | ◐ referencia |
| n3 | Código Orgánico Integral Penal (COIP) | S 180, 2014-02-10 | ✔ revisado | 7S 382, 2026-10-02 | ◐ referencia | ninguna posterior al corte | ◐ referencia |
| n4 | Código Orgánico General de Procesos (COGEP) | S 506, 2015-05-22 | ✔ revisado | 9S 392, 2026-10-19 | ◐ referencia | ninguna posterior al corte | ◐ referencia |
| n5 | Código de la Niñez y Adolescencia | RO 737, 2003-01-03 | ✔ revisado | 8S 347, 2026-08-14 | ◐ referencia | ninguna posterior al corte | ◐ referencia |
| n6 | Código del Trabajo | S 167 (codificación), 2005-12-16 | ◐ referencia | S 286, 2026-05-18 | ○ pendiente | ninguna posterior al corte | ◐ referencia |
| n7 | Código Orgánico Administrativo (COA) | 2S 31, 2017-07-07 | ✔ revisado | EC 149, 2026-01-13 | ◐ referencia | ninguna posterior al corte | ◐ referencia |
| n8 | Código Orgánico de la Función Judicial | S 544, 2009-03-09 | ✔ revisado | 7S 382, 2026-10-02 | ◐ referencia | ninguna posterior al corte | ◐ referencia |
| n9 | Código Orgánico de Organización Territorial, Autonomía y Descentralización (COOTAD) | S 303, 2010-10-19 | ✔ revisado | — | ○ pendiente | 2021-12-21 (ley reformatoria); 2023-01-04 (ley reformatoria); 2023-05-12 (ley reformatoria); 2026-02-23 (ley reformatoria); 2026-12-09 (ley reformatoria) | ◐ referencia |
| n10 | Código Orgánico Monetario y Financiero | 2S 332, 2014-09-12 | ✔ revisado | S 1, 2022-02-11 | ◐ referencia | 2025-10-13 (ley reformatoria) | ◐ referencia |
| n11 | Código Orgánico de Planificación y Finanzas Públicas | 2S 306, 2010-10-22 | ○ pendiente | 3S 587, 2021-11-29 | ◐ referencia | 2022-11-23 (ley reformatoria) | ◐ referencia |
| n12 | Código Orgánico de la Economía Social de los Conocimientos, Creatividad e Innovación | S 899, 2016-12-09 | ✔ revisado | — | ○ pendiente | 2022-01-21 (ley reformatoria); 2025-06-19 (ley reformatoria) | ◐ referencia |
| n13 | Código Orgánico del Ambiente | S 983, 2017-04-12 | ✔ revisado | — | ○ pendiente | 2021-12-21 (ley reformatoria); 2026-09-02 (ley reformatoria) | ◐ referencia |
| n14 | Código Orgánico de la Producción, Comercio e Inversiones | S 351, 2010-12-29 | ✔ revisado | — | ○ pendiente | 2026-07-29 (ley reformatoria) | ◐ referencia |
| n15 | Código Tributario | S 38 (codificación), 2005-06-14 | ◐ referencia | 9S 392, 2026-10-19 | ✔ revisado | ninguna posterior al corte | ◐ referencia |
| n16 | Ley Orgánica de Garantías Jurisdiccionales y Control Constitucional | 2S 52, 2009-10-22 | ✔ revisado | S 554, 2024-05-09 | ○ pendiente | ninguna posterior al corte | ◐ referencia |
| n17 | Ley Orgánica de Participación Ciudadana | S 175, 2010-04-20 | ✔ revisado | — | ○ pendiente | 2024-06-21 (ley reformatoria) | ◐ referencia |
| n18 | Ley Orgánica Electoral y de Organizaciones Políticas (Código de la Democracia) | S 578, 2009-04-27 | ✔ revisado | S 134, 2020-02-03 | ✔ revisado | 2025-07-24 (ley reformatoria) | ◐ referencia |
| n19 | Ley Orgánica de Educación Superior | S 298, 2010-10-12 | ✔ revisado | — | ○ pendiente | ninguna posterior al corte | ◐ referencia |
| n20 | Ley Orgánica de Educación Intercultural | 5S 689 (codificación), 2024-11-22 | ✔ revisado | — | ○ pendiente | ninguna posterior al corte | ◐ referencia |
| n21 | Ley Orgánica de Protección de Datos Personales | 5S 459, 2021-05-26 | ✔ revisado | — | ○ pendiente | ninguna posterior al corte | ◐ referencia |
| n22 | Ley Orgánica de Transparencia y Acceso a la Información Pública | 2S 245, 2023-02-07 | ✔ revisado | EC 367, 2024-05-29 | ◐ referencia | ninguna posterior al corte | ◐ referencia |
| n23 | Ley Orgánica de Defensa del Consumidor | S 116, 2000-07-10 | ○ pendiente | — | ○ pendiente | ninguna posterior al corte | ◐ referencia |
| n24 | Ley Orgánica del Sistema Nacional de Contratación Pública | S 395, 2008-08-04 | ◐ referencia | 4S 140, 2025-10-07 | ✔ revisado | 2025-10-08 (fe de erratas) | ◐ referencia |
| n25 | Ley de Compañías | RO 312 (codificación), 1999-11-05 | ○ pendiente | 6S 223, 2026-02-11 | ◐ referencia | ninguna posterior al corte | ◐ referencia |
| n26 | Ley de Inquilinato | RO 196 (codificación), 2000-11-01 | ○ pendiente | — | ○ pendiente | ninguna posterior al corte | ◐ referencia |
| n27 | Ley de Propiedad Horizontal | RO 119 (codificación), 2005-10-06 | ◐ referencia | — | ○ pendiente | ninguna posterior al corte | ◐ referencia |
| n28 | Ley de Arbitraje y Mediación | RO 417 (codificación), 2006-12-14 | ◐ referencia | — | ○ pendiente | ninguna posterior al corte | ◐ referencia |
| n29 | Ley de Comercio Electrónico, Firmas Electrónicas y Mensajes de Datos | S 557, 2002-04-17 | ✔ revisado | 3S 245, 2023-02-07 | ◐ referencia | ninguna posterior al corte | ◐ referencia |
| n30 | Ley Orgánica Integral para Prevenir y Erradicar la Violencia contra las Mujeres | S 175, 2018-02-05 | ✔ revisado | 3S 588, 2024-06-27 | ◐ referencia | ninguna posterior al corte | ◐ referencia |
| n31 | Ley Orgánica de las Personas con Discapacidad | 4S 73, 2025-07-03 | ✔ revisado | — | ○ pendiente | ninguna posterior al corte | ◐ referencia |
| n32 | Ley Orgánica de Movilidad Humana | S 938, 2017-02-06 | ✔ revisado | 3S 386, 2021-02-06 | ✔ revisado | 2023-02-09 (ley reformatoria); 2023-03-14 (ley reformatoria); 2024-06-19 (ley reformatoria); 2025-10-24 (ley reformatoria) | ◐ referencia |
| n33 | Ley Orgánica del Servicio Público (LOSEP) | 2S 294, 2010-10-06 | ✔ revisado | EC 212, 2026-04-09 | ◐ referencia | ninguna posterior al corte | ◐ referencia |
| n34 | Ley Orgánica de Empresas Públicas | S 48, 2009-10-16 | ✔ revisado | — | ○ pendiente | ninguna posterior al corte | ◐ referencia |
| n35 | Ley de Seguridad Social | S 465, 2001-11-30 | ○ pendiente | 2S 36, 2022-04-05 | ✔ revisado | 2022-11-01 (ley reformatoria); 2024-07-22 (ley reformatoria) | ◐ referencia |
| n36 | Ley de Régimen Tributario Interno | S 463 (codificación), 2004-11-17 | ◐ referencia | — | ○ pendiente | 2021-07-03 (ley reformatoria); 2026-04-01 (ley reformatoria) | ◐ referencia |
| n37 | Ley Orgánica de Recursos Hídricos, Usos y Aprovechamiento del Agua | 2S 305, 2014-08-06 | ✔ revisado | — | ○ pendiente | 2022-05-06 (sentencia de inconstitucionalidad) | ○ pendiente |
| n38 | Normativa forestal (Código Orgánico del Ambiente) | — | portal | — | — | — | — |
| n39 | Reglamentos y normativa secundaria | — | portal | — | — | — | — |
| n40 | Jurisprudencia constitucional | — | portal | — | — | — | — |
| n41 | Jurisprudencia nacional | — | portal | — | — | — | — |

### Discrepancias entre fuentes

- **n6** La última reforma que indica la compilación (S 286, 18-05-2026) no aparece en los sumarios del Registro Oficial de esa fecha.
- **n8** Tres fuentes oficiales dan cortes distintos: Consejo de la Judicatura 3S 68 (26-06-2025); Defensoría ítem 3818 EC 189 (26-03-2026); Defensoría ítem 3363 7S 382 (02-10-2026).
- **n16** Los metadatos de la Defensoría dicen Segundo Suplemento; el encabezado del PDF dice Suplemento.
- **n22** Los metadatos de la Defensoría dan como publicación «No. 31, 7-jul-2023», que el catálogo tomó como fecha de edición; el sumario del Registro Oficial confirma la publicación en el Segundo Suplemento 245 de 7-feb-2023.
- **n29** La compilación de la Defensoría (corte 27-08-2021) es anterior a la reforma que indica el Ministerio de Telecomunicaciones (07-02-2023).
- **n32** El portal del Registro Oficial fecha el 3S 386 el 6-feb-2021; la Defensoría Pública indica 5-feb-2021.

### Sentencias de la Corte Constitucional detectadas en los sumarios (2021–2026)

- **n3** 2021-06-29 · [Edicion Constitucional No. 194](https://www.registroficial.gob.ec/edicion-constitucional-no-194-3/) — el caso n 34-19-in y acumulados declarese la inconstitucionalidad por el fondo del articulo 150 numeral 2 del codigo organico integral penal
- **n3** 2022-01-25 · [Edicion Constitucional No. 267](https://www.registroficial.gob.ec/edicion-constitucional-no-267-3/) — -20-in 21 en el caso no. 53-20-in declarese la inconstitucionalidad por el fondo articulo 47, numeral 20, del codigo organico integral penal 3240-17-ep 21 en el caso no. 3240-17-ep desestimese la acci
- **n4** 2022-07-15 · [Edición Constitucional No. 53](https://www.registroficial.gob.ec/edicion-constitucional-no-53/) — nte la demanda en la causa no. 39-17-in, y por lo tanto declarese la inconstitucionalidad del articulo 27 del cogep 3212-17-ep 22 en el caso no. 3212-17-ep desestimese la accion extra
- **n6** 2026-04-09 · [Edición Constitucional No. 212](https://www.registroficial.gob.ec/edicion-constitucional-no-212-4/) — 6 en el caso no. 99-22-in se declara la inconstitucionalidad aditiva del segundo inciso del articulo 46.1 del codigo del trabajo 1-23-ia 26 en el caso no. 1-23-ia se acepta la demanda de accion pu
- **n33** 2022-04-05 · [Edición Constitucional No. 26](https://www.registroficial.gob.ec/edicion-constitucional-no-26/) — -21-in 22 en el caso no. 102-21-in declarese lainconstitucionalidad por omision relativa del articulo 3 de la losep por ser contrario a la autonomia y a la independencia de la corte rec
- **n37** 2022-05-06 · [Edición Constitucional No. 34](https://www.registroficial.gob.ec/edicion-constitucional-no-34/) — lidad no. 38-21-in 45-15-in 22 en el caso no. 45-15-in declarese la inconstitucionalidad por la forma de la ley organica de recursos hidricos, usos y aprovechamiento del agua y su reglamento 117-21-is

## Tratados

| Id | Depositario | Firma | Ratificación / adhesión | Vigor general | Vigor para Ecuador | Estado |
|---|---|---|---|---|---|---|
| t-pidcp (PIDCP) | ONU | 1968-04-04 | ratificación 1969-03-06 | 1976-03-23 | pendiente | ✔ revisado |
| t-pidesc (PIDESC) | ONU | 1967-09-29 | ratificación 1969-03-06 | 1976-01-03 | pendiente | ✔ revisado |
| t-cdn (CDN) | ONU | 1990-01-26 | ratificación 1990-03-23 | 1990-09-02 | pendiente | ✔ revisado |
| t-cedaw (CEDAW) | ONU | 1980-07-17 | ratificación 1981-11-09 | 1981-09-03 | pendiente | ✔ revisado |
| t-cvdt (CVDT) | ONU | 1969-05-23 | ratificación 2005-02-11 | 1980-01-27 | pendiente | ✔ revisado |
| t-apost (Apostilla) | HCCH | — | adhesión 2004-07-02 | — | 2005-04-02 | ✔ revisado |
| t-sustr (Sustracción) | HCCH | — | adhesión 1992-01-22 | — | 1992-04-01 | ✔ revisado |
| t-cadh (CADH) | OEA | — | ratificación pendiente | — | pendiente | ◐ referencia |
| t-belem (Belém do Pará) | OEA | — | ratificación pendiente | — | pendiente | ◐ referencia |
| t-c169 (C169) | OIT | — | ratificación pendiente | — | pendiente | ○ pendiente |
| t-c87 (C87) | OIT | — | ratificación pendiente | — | pendiente | ○ pendiente |
| t-cartagena (Cartagena) | CAN | — | ratificación pendiente | — | pendiente | ◐ referencia |

## Normas importantes que faltan en la biblioteca

| Norma | Publicación | Estado |
|---|---|---|
| Código de Comercio | S 497, 2019-05-29 | ✔ revisado |
| COESCOP | 2S 19, 2017-06-21 | ○ pendiente |
| Ley Orgánica de la Función Legislativa | S 642, 2009-07-27 | ✔ revisado |
| Ley Orgánica de Salud | S 423, 2006-12-22 | ○ pendiente |
| Ley Orgánica de Comunicación | 3S 22, 2013-06-25 | ✔ revisado |
| LOOTUGS | S 790, 2016-07-05 | ✔ revisado |
| Ley Orgánica de Gestión de la Identidad y Datos Civiles | 2S 684, 2016-02-04 | ✔ revisado |
| Ley Orgánica de Economía Popular y Solidaria | RO 444, 2011-05-10 | ○ pendiente |
| Ley Orgánica de Regulación y Control del Poder de Mercado | S 555, 2011-10-13 | ○ pendiente |
| Ley Orgánica de Tierras Rurales y Territorios Ancestrales | S 711, 2016-03-14 | ✔ revisado |
| Ley Orgánica de la Contraloría General del Estado | S 595, 2002-06-12 | ✔ revisado |
| Ley de Seguridad Pública y del Estado | S 35, 2009-09-28 | ✔ revisado |
| Ley Orgánica de Emprendimiento e Innovación | S 151, 2020-02-28 | ✔ revisado |

## Enlaces

Revisados 67 enlaces el 2026-12-14: 3 bloqueado, 59 ok, 1 redirige, 4 sin respuesta.

| Estado | HTTP | Usos | Dirección |
|---|---|---|---|
| bloqueado | 403 | t-c169 depositario, t-c87 depositario | https://normlex.ilo.org |
| bloqueado | 403 | n18 enlace | https://www.cne.gob.ec/codigo-de-la-democracia/ |
| bloqueado | 403 | n18 pdf | https://www.cne.gob.ec/wp-content/uploads/2022/09/cod-de-la-democracia.pdf |
| redirige | 200 | t-cvdt depositario | https://treaties.un.org/Pages/ViewDetails.aspx?src=TREATY&mtdsg_no=XXIII-1&chapter=23&clan |
| sin respuesta | 0 | n24 enlace | https://portal.compraspublicas.gob.ec/sercop/normativa/losncp/ley-organica-del-sistema-nac (UND_ERR_CONNECT_TIMEOUT) |
| sin respuesta | 0 | n24 pdf | https://portal.compraspublicas.gob.ec/sercop/wp-content/uploads/2025/12/LOSNCP.pdf (UND_ERR_CONNECT_TIMEOUT) |
| sin respuesta | 0 | n37 enlace, n37 pdf | https://www.ambiente.gob.ec/wp-content/uploads/downloads/2018/05/Ley-Organica-Recursos-Hid (ERR_SSL_TLSV1_UNRECOGNIZED_NAME) |
| sin respuesta | 0 | n19 enlace, n19 pdf | https://www.educacionsuperior.gob.ec/wp-content/uploads/downloads/2022/12/LEY-ORGANICA-DE- (fetch failed) |

## 3. Propuestas para el catálogo (no aplicadas)

Estos cambios requieren tu aprobación. No se modificó el catálogo publicado.

| Norma | Problema | Propuesta |
|---|---|---|
| n1 Constitución | El PDF de la Asamblea solo incluye las reformas de 2011 | Mantener el enlace y advertir de las enmiendas de 2021 y 2024 en la ficha. Pendiente: hallar un texto oficial actualizado. |
| n8 COFJ | Corte de 2025-06-26 | Enlazar la compilación de la Defensoría ítem 3363 (corte 2026-10-02) |
| n15 Código Tributario | PDF del SRI de 2019; reforma del 9S 392 (19-10-2026) | Advertir en la ficha; buscar texto actualizado |
| n19 LOES | El enlace redirige a educacion.gob.ec | Revisar a mano; probable nueva dirección en ese portal |
| n22 LOTAIP | Fecha 07/07/2023 errónea | Usar 2S 245, 07/02/2023 (revisado) |
| n24 LOSNCP | Portal del SERCOP sin respuesta | Añadir como alternativa la Defensoría ítem 3824 (mismo corte) |
| n27 Propiedad Horizontal | «2024» no es la fecha del texto | Usar «últ. mod. 27-09-2011 (según el PDF)» |
| n29 Comercio Electrónico | La fecha del catálogo no coincide con el PDF enlazado | Corregir a 27/08/2021 o enlazar el PDF del Ministerio de Telecomunicaciones (corte 07/02/2023) |
| n37 Recursos Hídricos | Sentencia 45-15-IN/22; enlace con error de certificado | Marcar la vigencia como pendiente en la ficha hasta leer la sentencia |
| Fichas | Datos verificados | Mostrar en la ficha técnica: publicación, última reforma conocida y estado (✔/◐/○), leídos de `verificacion.json` |

## 4. Mantenimiento a largo plazo

Rutina mensual, unos 30 minutos de revisión humana:

1. `node scripts/vigilar-registro-oficial.mjs --desde <primer día del mes anterior> --salida docs/vigilancia/AAAA-MM.md`. Detrás de un proxy, anteponer `NODE_USE_ENV_PROXY=1`.
2. Abrir cada coincidencia en el Registro Oficial y confirmar qué cambia. Actualizar `biblioteca/verificacion.json` (fecha, estado, fuente) y, si corresponde, la ficha del catálogo.
3. `node scripts/verificar-enlaces.mjs --json docs/vigilancia/enlaces-AAAA-MM.json` y corregir los enlaces rotos.
4. Registrar los cambios en un historial (commit con el resumen del mes).

Automatizar con GitHub Actions es posible: un trabajo mensual que ejecute los dos scripts y abra una incidencia con el informe. Requiere tu autorización; no se configuró. Los scripts no usan dependencias: Node 18 o superior.

## 5. Pendientes que requieren revisión manual

- Datos de la OEA (CADH, Belém do Pará: fechas de depósito) y de la OIT (C169, C87): sus portales bloquean clientes automáticos.
- Entrada en vigor de los tratados de la ONU para Ecuador: el depositario solo da la fecha general.
- Las 5 ediciones originales no localizadas y las 19 «últimas reformas» pendientes.
- Efectos de la sentencia 45-15-IN/22 (Recursos Hídricos).
- Ratificación del Acuerdo de Cartagena.

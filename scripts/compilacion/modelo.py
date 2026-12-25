"""Modelo de verificación de Lex Studium: dimensiones separadas por artículo y formato de las referencias oficiales.

Ninguna dimensión pasa a «comprobada» de forma automática: lo automático solo llega a «coincide con las fuentes
oficiales»; la comprobación la declara la persona responsable de Lex Studium (revisión editorial, nivel A) (decisiones.json, normalmente desde el panel).
"""
import hashlib, json, re

AVISO_BORRADOR = 'BORRADOR DE COMPILACIÓN · VIGENCIA NO VERIFICADA · NO DIFUNDIR'

TEXTO = {
    'original_comprobado': 'Texto original comprobado: coincide literalmente con la publicación oficial original.',
    'reformado_coincide': 'Texto reformado que coincide literalmente con las fuentes oficiales disponibles (original y reformas); '
                          'falta la confirmación de la persona responsable de Lex Studium.',
    'reformado_comprobado': 'Texto reformado comprobado por la persona responsable de Lex Studium con las publicaciones oficiales de sus reformas.',
    'pendiente': 'Texto pendiente de verificación: proviene de una fuente no oficial o aún no se ha cotejado.',
    'en_conflicto': 'Texto en conflicto: el original oficial y la fuente de consulta difieren sin una reforma conocida. '
                    'No se elige ninguno hasta la decisión de la persona responsable de Lex Studium.',
}
REFORMAS = {
    'sin_reformas_registradas': 'Ninguna reforma registrada en las fuentes consultadas (no excluye reformas no detectadas).',
    'por_cotejar': 'Tiene reformas registradas que aún no se han cotejado con su publicación oficial.',
    'coinciden_fuentes': 'Su texto coincide con la publicación oficial de las reformas registradas; falta la confirmación de la persona responsable de Lex Studium.',
    'comprobadas': 'Reformas comprobadas por la persona responsable de Lex Studium.',
}
VIGENCIA = {
    'no_comprobada': 'Vigencia no comprobada.',
    'comprobada': 'Vigencia comprobada por la persona responsable de Lex Studium a la fecha de corte indicada.',
}
DEROGACION = {
    'sin_indicios': 'Sin indicios de derogación en las fuentes consultadas.',
    'posible': 'Posible derogación según las reformas registradas: falta comprobarla con el texto oficial derogatorio.',
    'comprobada': 'Derogación comprobada por la persona responsable de Lex Studium.',
    'descartada': 'Indicio de derogación descartado por la persona responsable de Lex Studium.',
}
JURISPRUDENCIA = {
    'sin_indicios': 'Sin referencias a sentencias o resoluciones en las fuentes consultadas.',
    'posible_afectacion': 'Posible afectación por sentencias constitucionales o resoluciones citadas: falta comprobarla.',
    'afectacion_comprobada': 'Afectación comprobada por la persona responsable de Lex Studium.',
    'descartada': 'Posible afectación descartada por la persona responsable de Lex Studium.',
}
DIMENSIONES = {'texto': TEXTO, 'reformas': REFORMAS, 'vigencia': VIGENCIA, 'derogacion': DEROGACION, 'jurisprudencia': JURISPRUDENCIA}
# lo que solo puede fijar una persona desde decisiones.json
SOLO_REVISION = {('texto', 'reformado_comprobado'), ('reformas', 'comprobadas'), ('vigencia', 'comprobada'),
                 ('derogacion', 'comprobada'), ('derogacion', 'descartada'), ('jurisprudencia', 'afectacion_comprobada'),
                 ('jurisprudencia', 'descartada')}
EVIDENCIA = {
    'no_hallada': 'edición no hallada en el Registro Oficial',
    'edicion_localizada': 'edición localizada; contenido sin cotejar',
    'sumario_menciona': 'el sumario oficial menciona la norma; contenido sin cotejar',
    'texto_obtenido': 'texto oficial de la reforma obtenido; cotejo pendiente',
    'cotejada': 'cotejada literalmente con el texto oficial de la reforma',
    'sin_verificar': 'sin verificar',
}

# ---------- ediciones del Registro Oficial ----------
EDICION = {'': 'Registro Oficial', 'S': 'Suplemento del Registro Oficial', 'E.C.': 'Edición Constitucional del Registro Oficial',
           'E': 'Edición Especial del Registro Oficial'}
ORDS = ['', '', 'Segundo', 'Tercer', 'Cuarto', 'Quinto', 'Sexto', 'Séptimo', 'Octavo', 'Noveno', 'Décimo']
ORDN = {'PRIMER': 1, 'PRIMERO': 1, 'SEGUNDO': 2, 'TERCER': 3, 'TERCERO': 3, 'CUARTO': 4, 'QUINTO': 5, 'SEXTO': 6,
        'SEPTIMO': 7, 'SÉPTIMO': 7, 'OCTAVO': 8, 'NOVENO': 9, 'DECIMO': 10, 'DÉCIMO': 10}
MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']


def tipo_edicion(e):
    """Mismo criterio que verificar-ro.mjs: '' · 'S' · '2S'… · 'E.C.' · 'E'."""
    t = re.sub(r'[.\s]+', ' ', (e or '').upper()).strip()
    if not t: return ''
    if re.fullmatch(r'\d?S', t.replace(' ', '')): return t.replace(' ', '')
    if t.replace(' ', '') == 'EC' or 'CONSTITUCIONAL' in t: return 'E.C.'
    if t == 'E' or 'ESPECIAL' in t: return 'E'
    m = re.match(r'^(\w+)?\s*SUPLEMENTO', t)
    if m:
        n = ORDN.get(m.group(1) or '', 1)
        return 'S' if n == 1 else '%dS' % n
    return t


def nombre_edicion(tipo):
    if tipo in EDICION: return EDICION[tipo]
    m = re.fullmatch(r'(\d+)S', tipo or '')
    return '%s Suplemento del Registro Oficial' % ORDS[int(m.group(1))] if m and int(m.group(1)) < len(ORDS) else 'Registro Oficial (%s)' % tipo


def fecha_larga(f):
    a, m, d = f.split('-')
    return '%d de %s de %s' % (int(d), MESES[int(m) - 1], a)


def ro_texto(tipo, numero, fecha):
    return '%s n.º %s, %s' % (nombre_edicion(tipo), numero, fecha_larga(fecha) if fecha else 'fecha pendiente')


def huella(obj):
    return hashlib.sha256(json.dumps(obj, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def etiqueta(dim, valor):
    return DIMENSIONES[dim].get(valor, valor)

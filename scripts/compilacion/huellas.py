"""Huellas de aportaciones editoriales que NO deben aparecer en el texto de una compilación de Lex Studium.

Las usan extraer.py (informe del candidato) y verificar.mjs (comprobación antes de publicar; misma lista en JSON:
scripts/compilacion/huellas.json). Si una huella aparece en el texto normativo, la compilación no se publica
hasta que la persona responsable de la revisión editorial confirme que es texto oficial.
"""
import json, re
from pathlib import Path

HUELLAS = json.load(open(Path(__file__).with_name('huellas.json'), encoding='utf-8'))
RX = [(h['id'], re.compile(h['re'], re.I if h.get('i') else 0)) for h in HUELLAS['texto']]


def buscar(partes):
    """[(id_parte, id_huella, fragmento)] para cada huella encontrada en epígrafes, párrafos o nombres."""
    out = []
    for p in partes:
        textos = [p.get('tit', ''), p.get('nombre', '')] + list(p.get('p', []))
        for t in textos:
            for hid, rx in RX:
                m = rx.search(t or '')
                if m: out.append((p['id'], hid, t[max(0, m.start() - 30):m.end() + 30]))
    return out

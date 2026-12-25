"""Paso 6 · Lleva al repositorio público una versión APROBADA de un borrador; nunca un borrador.

Uso:  python3 scripts/compilacion/publicar.py <norma>                 publica la versión aprobada
      python3 scripts/compilacion/publicar.py <norma> --restaurar N    vuelve a poner en uso una versión publicada antes
      python3 scripts/compilacion/publicar.py <norma> --retirar        la quita del sitio (se guarda en lex-studium-interno)
Requisitos para publicar (si falta uno, no se escribe nada):
  · lex-studium-interno/datos/decisiones.json → normas.<norma>.aprobacion = {version, huella, revisado_por, aprobado_el},
    escrita por la persona responsable de la revisión editorial (el panel lo hace con un formulario). Este script no aprueba.
  · la aprobación corresponde a la versión VIGENTE del borrador (misma versión y misma huella);
  · ninguna parte con texto «en_conflicto»; lo «comprobado» solo con revisión registrada; ninguna huella editorial.
Escribe biblioteca/compilaciones/<norma>/ (texto, fuentes, informe, historial, v/ y el PDF público con pdf.mjs --publico)
y ejecuta verificar.mjs; si algo falla, deja la carpeta como estaba. No hace commit ni push (lo hace lex.py publicar).
Registro privado de cada operación: lex-studium-interno/datos/publicaciones.json.
"""
import argparse, copy, datetime, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from comun import RAIZ, borradores, datos, interno, leer_json, escribir_json
from huellas import buscar
from modelo import SOLO_REVISION, fecha_larga

FECHA = re.compile(r'\d{4}-\d{2}-\d{2}')
AQUI = Path(__file__).resolve().parent


def registrar(norma, accion, **extra):
    r = leer_json(datos('publicaciones.json'), {'nota': 'Registro de publicaciones, restauraciones y retiradas (publicar.py).', 'eventos': []})
    r['eventos'].append({'fecha': datetime.datetime.now().isoformat(timespec='seconds'), 'norma': norma, 'accion': accion, **extra})
    escribir_json(datos('publicaciones.json'), r)


def node_env():
    env = dict(os.environ)
    if 'NODE_PATH' not in env and Path('/opt/node-tools/node_modules').exists(): env['NODE_PATH'] = '/opt/node-tools/node_modules'
    return env


def ejecutar(args):
    r = subprocess.run(args, cwd=RAIZ, env=node_env(), capture_output=True, text=True, encoding='utf-8', errors='replace')
    return r.returncode == 0, (r.stdout + r.stderr).strip()


def con_respaldo(dest, operacion):
    """Ejecuta la operación y verificar.mjs; si algo falla, deja la carpeta pública como estaba."""
    tmp = Path(tempfile.mkdtemp(prefix='lex-pub-'))
    copia = tmp / 'antes'
    if dest.exists(): shutil.copytree(dest, copia)
    try:
        operacion()
        ok, out = ejecutar(['node', 'scripts/compilacion/verificar.mjs'])
        if not ok: raise RuntimeError('verificar.mjs no aprobó el resultado:\n' + out[-3000:])
        print(out.splitlines()[-1] if out else '')
    except BaseException as e:
        if dest.exists(): shutil.rmtree(dest)
        if copia.exists(): shutil.copytree(copia, dest)
        shutil.rmtree(tmp, ignore_errors=True)
        sys.exit('No se publicó nada; la carpeta pública queda como estaba.\n%s' % e)
    shutil.rmtree(tmp, ignore_errors=True)


def publicar(norma):
    apro = (leer_json(datos('decisiones.json'), {'normas': {}})['normas'].get(norma) or {}).get('aprobacion')
    if not apro: sys.exit('%s no tiene aprobación editorial registrada en datos/decisiones.json: no se publica.' % norma)
    if not apro.get('revisado_por') or not FECHA.fullmatch(apro.get('aprobado_el') or '') or not apro.get('huella'):
        sys.exit('La aprobación de %s necesita «revisado_por», «aprobado_el» (AAAA-MM-DD), «version» y «huella».' % norma)
    B = borradores() / norma
    hb = leer_json(B / 'historial.json')
    vig = hb['versiones'][-1]
    if apro.get('version') != vig['version'] or apro['huella'] != vig['huella']:
        sys.exit('La aprobación corresponde a la versión %s, pero el borrador vigente es la %s (huella distinta): revisa y aprueba la versión vigente.'
                 % (apro.get('version'), vig['version']))
    T = leer_json(B / 'texto.json')
    C = T['compilacion']
    if C.get('huella') != apro['huella']: sys.exit('texto.json del borrador no corresponde a la huella aprobada.')
    err = []
    for p in T['partes']:
        if p['tipo'] == 'h': continue
        d = p.get('d') or {}
        if d.get('texto') == 'en_conflicto' or p.get('alt'): err.append('%s: conflicto de texto sin resolver' % p['id'])
        for k, v in d.items():
            if (k, v) in SOLO_REVISION and not (p.get('rev') or {}).get('por'): err.append('%s: %s=%s sin revisión registrada' % (p['id'], k, v))
    hu = buscar([p for p in T['partes']])
    if hu: err.append('huellas editoriales: %s' % [(a, b) for a, b, _ in hu[:10]])
    if err: sys.exit('No se publica %s:\n  · %s' % (norma, '\n  · '.join(err[:60])))

    dest = RAIZ / 'biblioteca/compilaciones' / norma
    hp = leer_json(dest / 'historial.json', {'norma': norma, 'versiones': [], 'eventos': []})
    hp['nota'] = ('Versiones de esta compilación no oficial aprobadas editorialmente por la persona responsable de Lex Studium (nivel A; no es una revisión jurídica profesional). «vigente» es la que está en uso '
                  '(texto.json); las demás se conservan en v/<versión>.json.')
    if any(v['version'] == vig['version'] for v in hp['versiones']):
        sys.exit('La versión %d de %s ya se publicó; para volver a ella usa --restaurar %d.' % (vig['version'], norma, vig['version']))
    hoy = datetime.date.today().isoformat()

    def operar():
        if hp['versiones']: archivar(dest, hp)
        T2 = copy.deepcopy(T)
        c = T2['compilacion']
        c.pop('borrador', None)
        for p in T2['partes']: p.pop('ri', None)          # las instrucciones de reforma son una ayuda interna de la revisión
        c.update({'estado_revision': 'aprobada', 'revisado_por': apro['revisado_por'], 'aprobado_el': apro['aprobado_el'], 'publicado_el': hoy})
        T2['fuente']['aviso_titulo'] = 'Compilación no oficial de Lex Studium.'
        T2['fuente']['aviso'] = ('Texto reconstruido por Lex Studium y aprobado editorialmente por su persona responsable el %s (compilación documental verificada por Lex Studium; no es una revisión jurídica profesional ni una publicación oficial). No sustituye al Registro Oficial ni a '
                                 'las publicaciones oficiales. Cada artículo indica por separado la autenticidad de su texto, sus reformas, su '
                                 'vigencia, posibles derogaciones y posibles afectaciones por jurisprudencia.' % fecha_larga(apro['aprobado_el']))
        I = leer_json(B / 'informe.json'); I.pop('aviso', None)
        I.update({'estado_revision': 'aprobada', 'revisado_por': apro['revisado_por'], 'aprobado_el': apro['aprobado_el']})
        escribir_json(dest / 'texto.json', T2, compacto=True)
        escribir_json(dest / 'fuentes.json', leer_json(B / 'fuentes.json'))
        escribir_json(dest / 'informe.json', I)
        hp['versiones'].append({'version': vig['version'], 'compilada_el': C['fecha'], 'huella': vig['huella'], 'archivo': 'texto.json',
                                'pdf': '%s-lex-v%d.pdf' % (norma, vig['version']), 'corte': vig['corte'], 'resumen': vig['resumen'],
                                'pendientes': vig['pendientes'], 'estado_revision': 'aprobada', 'revisado_por': apro['revisado_por'],
                                'aprobado_el': apro['aprobado_el'], 'publicado_el': hoy})
        hp['vigente'] = vig['version']
        hp.setdefault('eventos', []).append({'fecha': hoy, 'accion': 'publicada', 'version': vig['version']})
        escribir_json(dest / 'historial.json', hp)
        ok, out = ejecutar(['node', 'scripts/compilacion/pdf.mjs', norma, '--publico'])
        if not ok: raise RuntimeError('pdf.mjs: ' + out[-1500:])
    con_respaldo(dest, operar)
    enlazar_oficial(norma, True)
    registrar(norma, 'publicada', version=vig['version'], huella=vig['huella'], revisado_por=apro['revisado_por'], aprobado_el=apro['aprobado_el'])
    print('%s · versión %d publicada en biblioteca/compilaciones/%s (falta commit y push: lex.py publicar)' % (norma, vig['version'], norma))


def enlazar_oficial(norma, activo):
    """Pone o quita en la edición oficial (biblioteca/textos/<norma>.json) el enlace a la compilación publicada:
    el lector oficial solo ofrece «Consultar la compilación actualizada (no oficial)» cuando hay una versión aprobada en el sitio."""
    ruta = RAIZ / 'biblioteca/textos' / ('%s.json' % norma)
    if not ruta.exists(): return
    d = leer_json(ruta)
    if activo: d['fuente']['compilacion'] = 'biblioteca/compilaciones/%s/texto.json' % norma
    else: d['fuente'].pop('compilacion', None)
    escribir_json(ruta, d, compacto=True)


def archivar(dest, hp):
    """Guarda la versión en uso en v/<n>.json (y sus fuentes e informe) antes de cambiarla."""
    cur = hp['vigente']
    (dest / 'v').mkdir(exist_ok=True)
    for f, suf in (('texto.json', ''), ('fuentes.json', '-fuentes'), ('informe.json', '-informe')):
        shutil.copyfile(dest / f, dest / 'v' / ('%d%s.json' % (cur, suf)))
    for v in hp['versiones']:
        if v['version'] == cur: v['archivo'] = 'v/%d.json' % cur


def restaurar(norma, n):
    dest = RAIZ / 'biblioteca/compilaciones' / norma
    hp = leer_json(dest / 'historial.json', None) if (dest / 'historial.json').exists() else sys.exit('%s no está publicada.' % norma)
    if hp.get('vigente') == n: sys.exit('La versión %d ya es la vigente.' % n)
    v = next((x for x in hp['versiones'] if x['version'] == n), None) or sys.exit('La versión %d no se publicó nunca.' % n)
    hoy = datetime.date.today().isoformat()

    def operar():
        archivar(dest, hp)
        for f, suf in (('texto.json', ''), ('fuentes.json', '-fuentes'), ('informe.json', '-informe')):
            src = dest / 'v' / ('%d%s.json' % (n, suf))
            if not src.exists(): raise RuntimeError('falta %s' % src.relative_to(RAIZ))
            shutil.copyfile(src, dest / f)
        v['archivo'] = 'texto.json'
        hp['vigente'] = n
        hp['eventos'].append({'fecha': hoy, 'accion': 'restaurada', 'version': n})
        escribir_json(dest / 'historial.json', hp)
        ok, out = ejecutar(['node', 'scripts/compilacion/pdf.mjs', norma, '--publico'])
        if not ok: raise RuntimeError('pdf.mjs: ' + out[-1500:])
    con_respaldo(dest, operar)
    registrar(norma, 'restaurada', version=n)
    print('%s · versión %d restaurada (falta commit y push: lex.py publicar)' % (norma, n))


def retirar(norma):
    dest = RAIZ / 'biblioteca/compilaciones' / norma
    if not dest.exists(): sys.exit('%s no está publicada.' % norma)
    guarda = interno() / 'trabajo' / 'retiradas' / ('%s-%s' % (norma, datetime.datetime.now().strftime('%Y%m%d-%H%M%S')))
    guarda.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(dest, guarda)
    con_respaldo(dest, lambda: shutil.rmtree(dest))
    enlazar_oficial(norma, False)
    registrar(norma, 'retirada', copia=str(guarda.relative_to(interno())))
    print('%s · retirada del sitio; copia en %s (falta commit y push: lex.py publicar)' % (norma, guarda))


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('norma')
    g = ap.add_mutually_exclusive_group()
    g.add_argument('--restaurar', type=int, metavar='N'); g.add_argument('--retirar', action='store_true')
    a = ap.parse_args()
    if not re.fullmatch(r'n\d{1,3}|t-[a-z0-9]{2,12}', a.norma): sys.exit('Norma no válida')
    if a.retirar: retirar(a.norma)
    elif a.restaurar: restaurar(a.norma, a.restaurar)
    else: publicar(a.norma)

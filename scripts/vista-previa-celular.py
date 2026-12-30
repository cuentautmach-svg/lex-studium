#!/usr/bin/env python3
"""Lex Studium · vista previa en el celular por la wifi de casa

Sirve esta copia del sitio (la carpeta que contiene index.html) solo dentro de la red local, para abrirla en un
teléfono conectado a la misma wifi y probar una rama antes de publicarla. No publica nada, no abre nada hacia
internet y no necesita dependencias: solo Python 3.8 o posterior.

Uso, desde la carpeta del sitio:
    Windows:          py scripts\\vista-previa-celular.py      (o: python scripts\\vista-previa-celular.py)
    macOS o Linux:    python3 scripts/vista-previa-celular.py

Opciones:
    --puerto N           puerto (8000 por omisión; si está ocupado, prueba los diez siguientes)
    --ip DIRECCIÓN       dirección privada de este equipo que se usará, si la detectada no es la de la wifi
    --minutos N          se apaga solo pasado este tiempo (120 por omisión)
    --solo-este-equipo   escucha en 127.0.0.1: solo se ve desde esta misma computadora

Garantías:
- Escucha solo en una dirección privada de la red local (10.x, 172.16–31.x o 192.168.x). Si no encuentra ninguna, no
  arranca. Un enrutador doméstico no deja entrar conexiones desde internet hacia esa dirección.
- Solo responde a GET y HEAD, no lista carpetas, no sirve archivos ni carpetas ocultos (.git, .github…) ni nada fuera de
  la carpeta del sitio, y envía cada archivo con su tipo correcto (los módulos .js deben llegar como JavaScript; algunos
  Windows anuncian .js como texto y el servidor estándar de Python fallaría).
- Sin caché: cada recarga del teléfono trae la versión actual.
- Windows puede preguntar si permite que Python se comunique en la red: marca solo «Redes privadas». Detén la vista
  previa con Ctrl+C o cerrando la ventana.

Lo que se guarde en el teléfono durante la prueba (notas, favoritos) queda solo en esta dirección local; no se mezcla
con lo guardado en el sitio publicado.
"""
import argparse
import http.server
import ipaddress
import os
import socket
import sys
import threading
import time
import urllib.parse
from functools import partial

RAIZ = os.path.realpath(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TIPOS = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
    '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
    '.otf': 'font/otf', '.pdf': 'application/pdf', '.wasm': 'application/wasm', '.map': 'application/json',
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif',
    '.gif': 'image/gif', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
    '.xml': 'application/xml', '.csv': 'text/csv; charset=utf-8',
}
PRIVADAS = [ipaddress.ip_network(r) for r in ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16')]


def es_privada(ip):
    try:
        a = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return a.version == 4 and any(a in r for r in PRIVADAS)


def direcciones_privadas():
    """Direcciones IPv4 privadas de este equipo; primero, la de la interfaz que usa para salir a la red."""
    vistas = []
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('10.255.255.255', 1))  # UDP: no envía nada; solo pregunta al sistema qué interfaz usaría
        vistas.append(s.getsockname()[0])
    except OSError:
        pass
    finally:
        s.close()
    try:
        vistas += [i[4][0] for i in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)]
    except OSError:
        pass
    unicas = []
    for ip in vistas:
        if es_privada(ip) and ip not in unicas:
            unicas.append(ip)
    return unicas


class Manejador(http.server.SimpleHTTPRequestHandler):
    server_version = 'LexStudiumVistaPrevia'
    sys_version = ''
    clientes = set()

    def guess_type(self, path):
        return TIPOS.get(os.path.splitext(path)[1].lower(), 'application/octet-stream')

    def send_head(self):
        fisica = self.translate_path(self.path)
        real = os.path.realpath(fisica)  # resuelve enlaces y, en Windows, nombres cortos (GITHUB~1 → .github)
        dentro = real == RAIZ or real.startswith(RAIZ + os.sep)
        if not dentro or any(p.startswith('.') for p in os.path.relpath(real, RAIZ).split(os.sep) if p != '.'):
            self.send_error(404, 'No encontrado')
            return None
        if os.path.isdir(fisica) and not os.path.isfile(os.path.join(fisica, 'index.html')):
            self.send_error(404, 'No encontrado')
            return None
        return super().send_head()

    def list_directory(self, path):  # nunca se listan carpetas
        self.send_error(404, 'No encontrado')
        return None

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

    def log_request(self, code='-', size='-'):
        ip = self.client_address[0]
        if ip not in Manejador.clientes:
            Manejador.clientes.add(ip)
            print(f'{time.strftime("%H:%M:%S")}  Se conectó {ip}', flush=True)
        ruta = urllib.parse.urlsplit(self.path).path
        if ruta.endswith('/') or ruta.endswith('.html'):
            print(f'{time.strftime("%H:%M:%S")}  {ip}  abre {ruta}', flush=True)

    def log_error(self, formato, *args):
        if args and args[0] == 404 and 'icon' in self.path:  # los navegadores piden iconos que el sitio no usa
            return
        print(f'{time.strftime("%H:%M:%S")}  {self.client_address[0]}  {self.command} {self.path}: {formato % args}', flush=True)


class Servidor(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = os.name != 'nt'  # en Windows, reutilizar permitiría ocupar un puerto que ya usa otro programa

    def handle_error(self, request, client_address):
        if isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError, socket.timeout)):
            return  # el teléfono cerró la conexión (cambio de página, recarga): no es un fallo
        super().handle_error(request, client_address)


def main():
    if sys.version_info < (3, 8):
        sys.exit('Hace falta Python 3.8 o posterior.')
    op = argparse.ArgumentParser(description='Vista previa de Lex Studium en el celular, solo por la red local.')
    op.add_argument('--puerto', type=int, default=8000)
    op.add_argument('--ip')
    op.add_argument('--minutos', type=float, default=120)
    op.add_argument('--solo-este-equipo', action='store_true')
    a = op.parse_args()
    if not os.path.isfile(os.path.join(RAIZ, 'index.html')):
        sys.exit(f'No encuentro index.html en {RAIZ}. Ejecuta el programa desde la carpeta del sitio que descargaste.')

    privadas = direcciones_privadas()
    if a.solo_este_equipo:
        ip = '127.0.0.1'
    elif a.ip:
        if not es_privada(a.ip):
            sys.exit(f'{a.ip} no es una dirección privada de red local (10.x, 172.16–31.x o 192.168.x). No arranco.')
        ip = a.ip
    elif privadas:
        ip = privadas[0]
    else:
        sys.exit('No encuentro una dirección privada de red local: ¿está la computadora conectada a la wifi?\n'
                 'Para verla solo en esta computadora: añade --solo-este-equipo')

    servidor = None
    for puerto in range(a.puerto, a.puerto + 11):
        try:
            servidor = Servidor((ip, puerto), partial(Manejador, directory=RAIZ))
            break
        except OSError as e:
            ultimo = e
    if servidor is None:
        sys.exit(f'No pude abrir la vista previa en {ip} (puertos {a.puerto}–{a.puerto + 10}): {ultimo}')

    fin = time.time() + a.minutos * 60
    reloj = threading.Timer(a.minutos * 60, servidor.shutdown)
    reloj.daemon = True
    reloj.start()

    url = f'http://{ip}:{servidor.server_address[1]}/'
    print('\nLex Studium · vista previa')
    print(f'Carpeta: {RAIZ}\n')
    if ip == '127.0.0.1':
        print(f'Ábrela en esta computadora:  {url}\n')
    else:
        print('En el navegador del celular, conectado a la misma wifi, escribe:\n')
        print(f'    {url}\n')
        print('Solo se ve dentro de esta red: no se publica nada.')
        print('Si Windows pregunta si permite que Python se comunique, marca solo «Redes privadas».')
        otras = [x for x in privadas if x != ip]
        if otras:
            print(f'Si el celular no la abre, prueba con otra dirección de este equipo: --ip {otras[0]}')
    print('Deja esta ventana abierta mientras pruebas.')
    print(f'Se apaga sola a las {time.strftime("%H:%M", time.localtime(fin))}, o antes con Ctrl+C.\n', flush=True)
    try:
        servidor.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        reloj.cancel()
        servidor.server_close()
    print('\nVista previa detenida.')


if __name__ == '__main__':
    main()

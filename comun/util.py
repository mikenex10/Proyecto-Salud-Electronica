"""Funciones compartidas por los servicios en Python: ficheros del almacén y llamadas HTTP."""
import json
import logging
import os

import httpx
import joblib
from fastapi import HTTPException

# Cada servicio tiene su propio volumen; lo que se pasan entre ellos va por HTTP.
ALMACEN = os.environ.get("ALMACEN_DIR", "/almacen")
DATOS = os.environ.get("DATOS_DIR", "/datos")
os.makedirs(ALMACEN, exist_ok=True)

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(name)s] %(message)s")


def log(nombre):
    return logging.getLogger(nombre)


def ruta(nombre):
    return os.path.join(ALMACEN, nombre)


class Artefacto:
    """Un .joblib que se recarga solo cuando cambia el fichero (p. ej. al importar un modelo nuevo)."""

    def __init__(self, ruta_fichero):
        self.ruta, self._mtime, self._obj = ruta_fichero, None, None

    def existe(self):
        return os.path.exists(self.ruta)

    def get(self):
        if not self.existe():
            raise FileNotFoundError(f"Aún no existe {os.path.basename(self.ruta)} en este servicio.")
        m = os.path.getmtime(self.ruta)
        if m != self._mtime:
            self._obj, self._mtime = joblib.load(self.ruta), m
        return self._obj

    def version(self):
        return self._mtime


# Se escribe en un .tmp y se renombra, para que nadie lea un fichero a medias
def guardar_joblib(obj, destino):
    joblib.dump(obj, destino + ".tmp")
    os.replace(destino + ".tmp", destino)


def guardar_json(obj, destino):
    with open(destino + ".tmp", "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
    os.replace(destino + ".tmp", destino)


def leer_json(origen):
    with open(origen, encoding="utf-8") as f:
        return json.load(f)


def descargar(url, destino, timeout=600):
    tmp = destino + ".descarga"
    with httpx.stream("GET", url, timeout=timeout) as r:
        if r.status_code != 200:
            r.read()
            raise HTTPException(r.status_code, f"No se pudo descargar {url}: {r.text[:200]}")
        with open(tmp, "wb") as f:
            for trozo in r.iter_bytes(1 << 20):
                f.write(trozo)
    os.replace(tmp, destino)
    return os.path.getsize(destino)


def llamar(url, metodo="GET", json=None, params=None, timeout=60, servicio=""):
    """Llama a otro servicio y convierte los fallos en HTTPException con un mensaje legible."""
    try:
        r = httpx.request(metodo, url, json=json, params=params, timeout=timeout)
    except httpx.HTTPError as e:
        raise HTTPException(503, f"El servicio {servicio or url} no responde ({type(e).__name__}).")
    if r.status_code >= 400:
        try:
            detalle = r.json().get("detail", r.text)
        except Exception:
            detalle = r.text
        raise HTTPException(r.status_code, f"{servicio}: {detalle}" if servicio else detalle)
    return r.json()

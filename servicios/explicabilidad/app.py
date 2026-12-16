import os
import threading

import numpy as np
import pandas as pd
import shap
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from comun import esquema as E
from comun.util import Artefacto, descargar, guardar_json, leer_json, llamar, log, ruta

L = log("explicabilidad")
app = FastAPI(title="Explicabilidad", description="Explicaciones SHAP, globales y por persona.")
RUTA_MODELO, RUTA_SHAP_GLOBAL = ruta("modelo.joblib"), ruta("shap_global.json")
MODELO = Artefacto(RUTA_MODELO)
URL_PREPRO = os.environ.get("URL_PREPROCESADO", "http://preprocesado:8000")
URL_ENTRENAMIENTO = os.environ.get("URL_ENTRENAMIENTO", "http://entrenamiento:8000")
N_MUESTRA_GLOBAL = 2000
_cache = {"version": None, "explicadores": {}}
_lock = threading.Lock()


class Peticion(BaseModel):
    features: list[float]
    entrada: dict = {}
    modelo: str | None = None


def _explicador(nombre):
    p = MODELO.get()
    if _cache["version"] != MODELO.version():
        _cache.update(version=MODELO.version(), explicadores={})
    if nombre not in _cache["explicadores"]:
        m = p["modelos"][nombre]["modelo"]
        if nombre == "LightGBM":
            _cache["explicadores"][nombre] = ("arbol", shap.TreeExplainer(m))
        else:
            # En la regresión logística la contribución exacta es coeficiente x variable estandarizada
            _cache["explicadores"][nombre] = ("lineal", m)
    return _cache["explicadores"][nombre]


def shap_por_clase(nombre, X: pd.DataFrame):
    """Devuelve (valores [n, columnas, clases], valor_base [clases])."""
    tipo, ex = _explicador(nombre)
    if tipo == "arbol":
        v = ex.shap_values(X)
        v = np.stack(v, axis=-1) if isinstance(v, list) else np.asarray(v)
        base = np.atleast_1d(ex.expected_value)
    else:
        escalado, logistica = ex.named_steps["escalado"], ex.named_steps["modelo"]
        v = escalado.transform(X)[:, :, None] * logistica.coef_.T[None, :, :]
        base = logistica.intercept_
    return v, base


def agregar(valores_cols: np.ndarray, columnas):
    """Suma las columnas del one-hot en su variable original. valores_cols: [columnas, clases]."""
    df = pd.DataFrame(valores_cols, index=[E.variable_original(c) for c in columnas])
    return df.groupby(level=0).sum()


def legible(nombre, valor):
    if valor is None or (isinstance(valor, float) and np.isnan(valor)):
        return "No contesta (imputado)"
    meta = E.POR_NOMBRE[nombre]
    if "opciones" in meta:
        return meta["opciones"].get(int(valor), str(valor))
    return f"{valor:g}"


@app.get("/salud")
def salud():
    g = leer_json(RUTA_SHAP_GLOBAL) if os.path.exists(RUTA_SHAP_GLOBAL) else {}
    return {"servicio": "explicabilidad", "ok": True, "modelo_listo": MODELO.existe(),
            "version_modelo": MODELO.get()["entrenado_en"] if MODELO.existe() else None,
            "version_global": g.get("version_modelo")}


@app.post("/modelo/importar")
def importar():
    mb = descargar(f"{URL_ENTRENAMIENTO}/modelo/exportar?formato=joblib", RUTA_MODELO) / 1e6
    p = MODELO.get()
    L.info("Modelo importado de Entrenamiento: versión %s (%.1f MB)", p["entrenado_en"], mb)
    return {"importado": True, "version_modelo": p["entrenado_en"], "elegido": p["elegido"], "mb": round(mb, 1)}


@app.post("/explicar")
def explicar(body: Peticion):
    try:
        p = MODELO.get()
    except FileNotFoundError as e:
        raise HTTPException(503, str(e) + " Ejecuta /modelo/importar.")
    nombre = body.modelo or p["elegido"]
    if nombre not in p["modelos"]:
        raise HTTPException(422, f"Modelo desconocido: {nombre}")
    if len(body.features) != len(p["columnas"]):
        raise HTTPException(400, f"Se esperan {len(p['columnas'])} valores en el orden de las columnas del modelo.")
    X = pd.DataFrame([body.features], columns=p["columnas"])
    v, base = shap_por_clase(nombre, X)
    agg = agregar(v[0], p["columnas"])
    por_clase = {}
    for c, etiqueta in p["clases"].items():
        c = int(c)
        contrib = [{"variable": var, "etiqueta": E.POR_NOMBRE[var]["etiqueta"],
                    "valor": legible(var, body.entrada.get(var)), "shap": round(float(agg.loc[var, c]), 4)}
                   for var in agg.index]
        contrib.sort(key=lambda d: abs(d["shap"]), reverse=True)
        por_clase[etiqueta] = {"valor_base": round(float(base[c]), 4), "contribuciones": contrib}
    return {"modelo": nombre, "version_modelo": p["entrenado_en"], "explicaciones": por_clase,
            "nota": "Valores SHAP en log-odds: positivo acerca a la clase, negativo la aleja."}


def calcular_global():
    p = MODELO.get()
    nombre = p["elegido"]
    m = llamar(f"{URL_PREPRO}/muestra_test", params={"n": N_MUESTRA_GLOBAL}, timeout=600, servicio="preprocesado")
    X = pd.DataFrame(m["filas"], columns=m["columnas"])[p["columnas"]]
    v, _ = shap_por_clase(nombre, X)                       # [n, columnas, clases]
    agg_abs = agregar(np.abs(v).mean(axis=0), list(X.columns))
    res = {"modelo": nombre, "muestra": len(X), "version_modelo": p["entrenado_en"], "por_clase": {}}
    for c, etiqueta in p["clases"].items():
        orden = agg_abs[int(c)].sort_values(ascending=False)
        res["por_clase"][etiqueta] = [{"variable": var, "etiqueta": E.POR_NOMBRE[var]["etiqueta"],
                                       "importancia": round(float(val), 4)} for var, val in orden.items()]
    total = agg_abs.sum(axis=1).sort_values(ascending=False)
    res["total"] = [{"variable": var, "etiqueta": E.POR_NOMBRE[var]["etiqueta"], "importancia": round(float(val), 4)}
                    for var, val in total.items()]
    guardar_json(res, RUTA_SHAP_GLOBAL)
    L.info("Importancia global calculada (%s, %d personas)", nombre, len(X))
    return res


@app.get("/global")
def global_(recalcular: bool = False):
    with _lock:
        try:
            p = MODELO.get()
        except FileNotFoundError as e:
            raise HTTPException(503, str(e))
        if not recalcular and os.path.exists(RUTA_SHAP_GLOBAL):
            g = leer_json(RUTA_SHAP_GLOBAL)
            if g.get("version_modelo") == p["entrenado_en"]:
                return g
        return calcular_global()

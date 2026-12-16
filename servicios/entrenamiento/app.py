import os
import threading
import time

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse

import entrenador as T
from comun.util import leer_json, ruta
from exportacion_onnx import ARCHIVO_ONNX

app = FastAPI(title="Entrenamiento", description="Entrena y evalúa los modelos de salud autopercibida (3 clases).")


@app.get("/salud")
def salud():
    return {"servicio": "entrenamiento", "ok": True, "modelo_listo": T.MODELO.existe(),
            "version_modelo": T.MODELO.get()["entrenado_en"] if T.MODELO.existe() else None,
            "entrenando": T.estado["entrenando"]}


@app.get("/estado")
def estado():
    s = dict(T.estado)
    if s["inicio"] and s["entrenando"]:
        s["segundos"] = round(time.time() - s["inicio"])
    return s


@app.post("/entrenar")
def entrenar(cv: bool = False, esperar: bool = True):
    """cv=true añade validación cruzada de 5 folds; esperar=false lo lanza en segundo plano (ver /estado)."""
    if T.estado["entrenando"]:
        raise HTTPException(409, "Ya hay un entrenamiento en marcha.")
    if esperar:
        return T.entrenar_con_estado(cv)
    threading.Thread(target=T.entrenar_con_estado, args=(cv,), daemon=True).start()
    return {"lanzado": True}


def _sin_modelo():
    return HTTPException(404, "Todavía no hay ningún modelo entrenado.")


@app.get("/modelo/info")
def modelo_info():
    if not T.MODELO.existe():
        raise _sin_modelo()
    p = T.MODELO.get()
    return {"version": p["entrenado_en"], "elegido": p["elegido"], "disponibles": list(p["modelos"])}


@app.get("/modelo/exportar")
def modelo_exportar(formato: str = "onnx", modelo: str = "LightGBM"):
    """onnx: lo usa Inferencia (Node.js). joblib: lo usa Explicabilidad (SHAP necesita los árboles)."""
    if not T.MODELO.existe():
        raise _sin_modelo()
    if formato == "joblib":
        return FileResponse(T.RUTA_MODELO, media_type="application/octet-stream", filename="modelo.joblib")
    if formato != "onnx" or modelo not in ARCHIVO_ONNX:
        raise HTTPException(422, f"Usa formato=onnx|joblib y modelo={list(ARCHIVO_ONNX)}")
    return FileResponse(ruta(ARCHIVO_ONNX[modelo]), media_type="application/octet-stream",
                        filename=ARCHIVO_ONNX[modelo])


@app.get("/modelo/metadatos")
def modelo_metadatos():
    if not os.path.exists(T.RUTA_METADATOS):
        raise _sin_modelo()
    return leer_json(T.RUTA_METADATOS)


@app.get("/metricas")
def get_metricas():
    if not os.path.exists(T.RUTA_METRICAS):
        raise _sin_modelo()
    return leer_json(T.RUTA_METRICAS)

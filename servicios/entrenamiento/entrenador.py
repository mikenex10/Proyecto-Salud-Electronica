"""Entrenamiento completo: descarga los datos, entrena, evalúa, guarda y exporta el modelo."""
import os
import threading
import time
from datetime import datetime, timezone

import lightgbm as lgb
import numpy as np
import sklearn
from sklearn.dummy import DummyClassifier
from sklearn.model_selection import train_test_split

from comun import esquema as E
from comun.util import Artefacto, descargar, guardar_joblib, guardar_json, ruta
from exportacion_onnx import ARCHIVO_ONNX, comprobar_onnx, exportar_onnx
from modelos import L, N_CLASES, crear_lgbm, crear_logistica, elegir_regla, metricas, validacion_cruzada

RUTA_DATOS, RUTA_MODELO = ruta("datos_preparados.joblib"), ruta("modelo.joblib")
RUTA_METRICAS, RUTA_METADATOS = ruta("metricas.json"), ruta("metadatos.json")
DATOS, MODELO = Artefacto(RUTA_DATOS), Artefacto(RUTA_MODELO)
URL_PREPRO = os.environ.get("URL_PREPROCESADO", "http://preprocesado:8000")
estado = {"entrenando": False, "fase": None, "inicio": None, "error": None}
_lock = threading.Lock()


def entrenar(cv=False):
    t0 = time.time()
    estado["fase"] = "descargando datos del preprocesado"
    mb = descargar(f"{URL_PREPRO}/datos_preparados", RUTA_DATOS) / 1e6
    L.info("Datos preparados descargados del servicio de preprocesado (%.0f MB)", mb)
    d = DATOS.get()
    X, y, X_te, y_te = d["X_train"], d["y_train"], d["X_test"], d["y_test"]
    priors = np.bincount(y, minlength=N_CLASES) / len(y)
    X_tr, X_val, y_tr, y_val = train_test_split(X, y, test_size=0.2, stratify=y, random_state=42)
    res = {"modelos": {}, "validacion_cruzada": None}
    modelos = {}

    estado["fase"] = "baseline"
    dummy = DummyClassifier(strategy="prior").fit(X_tr, y_tr)
    res["modelos"]["Baseline trivial"] = {"test": metricas(y_te, dummy.predict_proba(X_te), "argmax", priors)}

    estado["fase"] = "regresión logística"
    logistica = crear_logistica().fit(X_tr, y_tr)
    regla, f_val = elegir_regla(y_val, logistica.predict_proba(X_val), priors)
    res["modelos"]["Regresión logística"] = {"regla": regla, "f1_macro_validacion": f_val,
                                             "test": metricas(y_te, logistica.predict_proba(X_te), regla, priors)}
    modelos["Regresión logística"] = {"modelo": logistica, "regla": regla}

    estado["fase"] = "LightGBM"
    lgbm = crear_lgbm()
    lgbm.fit(X_tr, y_tr, eval_set=[(X_val, y_val)], eval_metric="multi_logloss",
             callbacks=[lgb.early_stopping(100, verbose=False)])
    regla, f_val = elegir_regla(y_val, lgbm.predict_proba(X_val), priors)
    res["modelos"]["LightGBM"] = {"regla": regla, "f1_macro_validacion": f_val, "arboles": int(lgbm.best_iteration_),
                                  "test": metricas(y_te, lgbm.predict_proba(X_te), regla, priors)}
    modelos["LightGBM"] = {"modelo": lgbm, "regla": regla}

    if cv:
        estado["fase"] = "validación cruzada"
        res["validacion_cruzada"] = validacion_cruzada(X, y, priors, int(lgbm.best_iteration_),
                                                       {k: v["regla"] for k, v in modelos.items()})

    elegido = max(modelos, key=lambda k: res["modelos"][k]["f1_macro_validacion"][modelos[k]["regla"]])
    paquete = {
        "modelos": modelos, "elegido": elegido, "priors": priors, "columnas": list(X.columns), "clases": E.CLASES,
        "versiones": {"sklearn": sklearn.__version__, "lightgbm": lgb.__version__},
        "entrenado_en": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    guardar_joblib(paquete, RUTA_MODELO)
    estado["fase"] = "exportando a ONNX"
    diferencias = {}
    for nombre, m in modelos.items():
        exportar_onnx(nombre, m["modelo"], X.shape[1])
        diferencias[nombre] = comprobar_onnx(nombre, m["modelo"], X_te.iloc[:2000])
    guardar_json({
        "version": paquete["entrenado_en"], "elegido": elegido, "columnas": list(X.columns),
        "clases": {str(k): v for k, v in E.CLASES.items()}, "priors": priors.tolist(),
        "modelos": {n: {"archivo": ARCHIVO_ONNX[n], "regla": m["regla"]} for n, m in modelos.items()},
        "entrada_onnx": "features (float32, [n, %d])" % X.shape[1], "salida_onnx": "probabilities (float32, [n, 3])",
    }, RUTA_METADATOS)
    res.update({
        "onnx_diferencia_maxima": diferencias, "elegido": elegido, "clases": E.CLASES,
        "reparto_clases_train": {E.CLASES[k]: float(priors[k]) for k in range(N_CLASES)},
        "filas": {"entrenamiento": int(len(X_tr)), "validacion": int(len(X_val)), "test": int(len(X_te))},
        "entrenado_en": paquete["entrenado_en"], "segundos": round(time.time() - t0, 1),
    })
    guardar_json(res, RUTA_METRICAS)
    L.info("Entrenamiento terminado en %.0f s. Elegido: %s", time.time() - t0, elegido)
    return res


def entrenar_con_estado(cv=False):
    with _lock:
        estado.update(entrenando=True, inicio=time.time(), error=None)
        try:
            return entrenar(cv)
        except Exception as e:
            estado["error"] = str(e)
            L.exception("Fallo en el entrenamiento")
            raise
        finally:
            estado.update(entrenando=False, fase=None)

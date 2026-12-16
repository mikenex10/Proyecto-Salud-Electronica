import os
import threading
import time
from datetime import datetime, timezone

import lightgbm as lgb
import numpy as np
import onnxruntime as ort
import sklearn
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from onnxmltools import convert_lightgbm
from onnxmltools.convert.common.data_types import FloatTensorType as FloatLGBM
from skl2onnx import convert_sklearn
from skl2onnx.common.data_types import FloatTensorType as FloatSk
from sklearn.dummy import DummyClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, balanced_accuracy_score, confusion_matrix, f1_score,
                             precision_recall_fscore_support, roc_auc_score)
from sklearn.model_selection import StratifiedKFold, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from comun import esquema as E
from comun.util import Artefacto, descargar, guardar_joblib, guardar_json, leer_json, log, ruta

L = log("entrenamiento")
app = FastAPI(title="Entrenamiento", description="Entrena y evalúa los modelos de salud autopercibida (3 clases).")
RUTA_DATOS, RUTA_MODELO = ruta("datos_preparados.joblib"), ruta("modelo.joblib")
RUTA_METRICAS, RUTA_METADATOS = ruta("metricas.json"), ruta("metadatos.json")
DATOS, MODELO = Artefacto(RUTA_DATOS), Artefacto(RUTA_MODELO)
ARCHIVO_ONNX = {"LightGBM": "modelo_lightgbm.onnx", "Regresión logística": "modelo_logistica.onnx"}
URL_PREPRO = os.environ.get("URL_PREPROCESADO", "http://preprocesado:8000")
N_CLASES = len(E.CLASES)
_estado = {"entrenando": False, "fase": None, "inicio": None, "error": None}
_lock = threading.Lock()


def crear_logistica():
    return Pipeline([("escalado", StandardScaler()), ("modelo", LogisticRegression(max_iter=3000))])


def crear_lgbm(n_estimators=3000):
    return lgb.LGBMClassifier(objective="multiclass", n_estimators=n_estimators, learning_rate=0.05,
                              num_leaves=63, min_child_samples=100, subsample=0.8, subsample_freq=1,
                              colsample_bytree=0.8, reg_lambda=1.0, random_state=42, n_jobs=-1, verbose=-1)


def predecir(P, regla, priors):
    """argmax normal, o argmax corregido por la frecuencia de cada clase (favorece las minoritarias)."""
    return (P / priors if regla == "priors" else P).argmax(axis=1)


def metricas(y, P, regla, priors):
    pred = predecir(P, regla, priors)
    prec, rec, f1, _ = precision_recall_fscore_support(y, pred, labels=range(N_CLASES), zero_division=0)
    cm = confusion_matrix(y, pred, labels=range(N_CLASES))
    return {
        "accuracy": float(accuracy_score(y, pred)),
        "balanced_accuracy": float(balanced_accuracy_score(y, pred)),
        "f1_macro": float(f1_score(y, pred, average="macro")),
        "roc_auc_ovr_macro": float(roc_auc_score(y, P, multi_class="ovr", average="macro")),
        # Errores "graves": confundir salud alta con salud baja (saltarse la clase del medio)
        "error_extremo": float(np.mean(np.abs(np.asarray(y) - pred) == 2)),
        "por_clase": {E.CLASES[k]: {"precision": float(prec[k]), "recall": float(rec[k]), "f1": float(f1[k])}
                      for k in range(N_CLASES)},
        "matriz_confusion": cm.tolist(),
        "regla": regla,
    }


def elegir_regla(y_val, P_val, priors):
    """La regla con mejor F1 macro en validación. El test no se usa para decidir nada."""
    f = {r: f1_score(y_val, predecir(P_val, r, priors), average="macro") for r in ("argmax", "priors")}
    return max(f, key=f.get), {k: float(v) for k, v in f.items()}


def exportar_onnx(nombre, modelo, n_columnas):
    """ONNX es un formato estándar: así Inferencia puede ejecutar el modelo desde Node.js."""
    if nombre == "LightGBM":
        onx = convert_lightgbm(modelo.booster_, initial_types=[("features", FloatLGBM([None, n_columnas]))],
                               zipmap=False, target_opset=15)
    else:
        onx = convert_sklearn(modelo, initial_types=[("features", FloatSk([None, n_columnas]))],
                              options={id(modelo): {"zipmap": False}}, target_opset=15)
    destino = ruta(ARCHIVO_ONNX[nombre])
    with open(destino + ".tmp", "wb") as f:
        f.write(onx.SerializeToString())
    os.replace(destino + ".tmp", destino)


def comprobar_onnx(nombre, modelo, X):
    """Diferencia máxima entre las probabilidades del ONNX y las del modelo original."""
    sesion = ort.InferenceSession(ruta(ARCHIVO_ONNX[nombre]))
    P = sesion.run(["probabilities"], {"features": X.to_numpy().astype(np.float32)})[0]
    return float(np.abs(P - modelo.predict_proba(X)).max())


def entrenar(cv=False):
    t0 = time.time()
    _estado["fase"] = "descargando datos del preprocesado"
    mb = descargar(f"{URL_PREPRO}/datos_preparados", RUTA_DATOS) / 1e6
    L.info("Datos preparados descargados del servicio de preprocesado (%.0f MB)", mb)
    d = DATOS.get()
    X, y, X_te, y_te = d["X_train"], d["y_train"], d["X_test"], d["y_test"]
    priors = np.bincount(y, minlength=N_CLASES) / len(y)
    X_tr, X_val, y_tr, y_val = train_test_split(X, y, test_size=0.2, stratify=y, random_state=42)
    res = {"modelos": {}, "validacion_cruzada": None}
    modelos = {}

    _estado["fase"] = "baseline"
    dummy = DummyClassifier(strategy="prior").fit(X_tr, y_tr)
    res["modelos"]["Baseline trivial"] = {"test": metricas(y_te, dummy.predict_proba(X_te), "argmax", priors)}

    _estado["fase"] = "regresión logística"
    logistica = crear_logistica().fit(X_tr, y_tr)
    regla, f_val = elegir_regla(y_val, logistica.predict_proba(X_val), priors)
    res["modelos"]["Regresión logística"] = {"regla": regla, "f1_macro_validacion": f_val,
                                             "test": metricas(y_te, logistica.predict_proba(X_te), regla, priors)}
    modelos["Regresión logística"] = {"modelo": logistica, "regla": regla}

    _estado["fase"] = "LightGBM"
    lgbm = crear_lgbm()
    lgbm.fit(X_tr, y_tr, eval_set=[(X_val, y_val)], eval_metric="multi_logloss",
             callbacks=[lgb.early_stopping(100, verbose=False)])
    regla, f_val = elegir_regla(y_val, lgbm.predict_proba(X_val), priors)
    res["modelos"]["LightGBM"] = {"regla": regla, "f1_macro_validacion": f_val, "arboles": int(lgbm.best_iteration_),
                                  "test": metricas(y_te, lgbm.predict_proba(X_te), regla, priors)}
    modelos["LightGBM"] = {"modelo": lgbm, "regla": regla}

    if cv:
        _estado["fase"] = "validación cruzada"
        res["validacion_cruzada"] = validacion_cruzada(X, y, priors, int(lgbm.best_iteration_),
                                                       {k: v["regla"] for k, v in modelos.items()})

    elegido = max(modelos, key=lambda k: res["modelos"][k]["f1_macro_validacion"][modelos[k]["regla"]])
    paquete = {
        "modelos": modelos, "elegido": elegido, "priors": priors, "columnas": list(X.columns), "clases": E.CLASES,
        "versiones": {"sklearn": sklearn.__version__, "lightgbm": lgb.__version__},
        "entrenado_en": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    guardar_joblib(paquete, RUTA_MODELO)
    _estado["fase"] = "exportando a ONNX"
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


def validacion_cruzada(X, y, priors, n_arboles, reglas):
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    filas = {"Regresión logística": [], "LightGBM": []}
    for k, (a, b) in enumerate(skf.split(X, y), 1):
        for nombre, m in (("Regresión logística", crear_logistica()), ("LightGBM", crear_lgbm(n_arboles))):
            P = m.fit(X.iloc[a], y.iloc[a]).predict_proba(X.iloc[b])
            pred = predecir(P, reglas[nombre], priors)
            filas[nombre].append({"f1_macro": f1_score(y.iloc[b], pred, average="macro"),
                                  "roc_auc_ovr_macro": roc_auc_score(y.iloc[b], P, multi_class="ovr")})
        L.info("Validación cruzada: fold %d de 5", k)
    return {n: {m: {"media": float(np.mean([f[m] for f in v])), "desv": float(np.std([f[m] for f in v]))}
                for m in ("f1_macro", "roc_auc_ovr_macro")} for n, v in filas.items()}


def _entrenar_con_estado(cv=False):
    with _lock:
        _estado.update(entrenando=True, inicio=time.time(), error=None)
        try:
            return entrenar(cv)
        except Exception as e:
            _estado["error"] = str(e)
            L.exception("Fallo en el entrenamiento")
            raise
        finally:
            _estado.update(entrenando=False, fase=None)


@app.get("/salud")
def salud():
    return {"servicio": "entrenamiento", "ok": True, "modelo_listo": MODELO.existe(),
            "version_modelo": MODELO.get()["entrenado_en"] if MODELO.existe() else None,
            "entrenando": _estado["entrenando"]}


@app.get("/estado")
def estado():
    s = dict(_estado)
    if s["inicio"] and s["entrenando"]:
        s["segundos"] = round(time.time() - s["inicio"])
    return s


@app.post("/entrenar")
def post_entrenar(cv: bool = False, esperar: bool = True):
    if _estado["entrenando"]:
        raise HTTPException(409, "Ya hay un entrenamiento en marcha.")
    if esperar:
        return _entrenar_con_estado(cv)
    threading.Thread(target=_entrenar_con_estado, args=(cv,), daemon=True).start()
    return {"lanzado": True}


def _sin_modelo():
    return HTTPException(404, "Todavía no hay ningún modelo entrenado.")


@app.get("/modelo/info")
def modelo_info():
    if not MODELO.existe():
        raise _sin_modelo()
    p = MODELO.get()
    return {"version": p["entrenado_en"], "elegido": p["elegido"], "disponibles": list(p["modelos"])}


@app.get("/modelo/exportar")
def modelo_exportar(formato: str = "onnx", modelo: str = "LightGBM"):
    if not MODELO.existe():
        raise _sin_modelo()
    if formato == "joblib":
        return FileResponse(RUTA_MODELO, media_type="application/octet-stream", filename="modelo.joblib")
    if formato != "onnx" or modelo not in ARCHIVO_ONNX:
        raise HTTPException(422, f"Usa formato=onnx|joblib y modelo={list(ARCHIVO_ONNX)}")
    return FileResponse(ruta(ARCHIVO_ONNX[modelo]), media_type="application/octet-stream",
                        filename=ARCHIVO_ONNX[modelo])


@app.get("/modelo/metadatos")
def modelo_metadatos():
    if not os.path.exists(RUTA_METADATOS):
        raise _sin_modelo()
    return leer_json(RUTA_METADATOS)


@app.get("/metricas")
def get_metricas():
    if not os.path.exists(RUTA_METRICAS):
        raise _sin_modelo()
    return leer_json(RUTA_METRICAS)

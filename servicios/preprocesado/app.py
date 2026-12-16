import os
import threading
import time

import numpy as np
import pandas as pd
import sklearn
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

from comun import esquema as E
from comun.util import DATOS, Artefacto, guardar_joblib, log, ruta

L = log("preprocesado")
app = FastAPI(title="Preprocesado", description="Limpieza, imputación y codificación de los datos del BRFSS 2025.")
RUTA_PREPRO, RUTA_PREPARADOS = ruta("preprocesador.joblib"), ruta("datos_preparados.joblib")
PREPRO, PREPARADOS = Artefacto(RUTA_PREPRO), Artefacto(RUTA_PREPARADOS)
CSV = os.path.join(DATOS, "brfss_2025_extracto_bruto.csv")
_estado = {"ajustando": False, "ultimo": None}
_lock = threading.Lock()


def crear_preprocesador():
    return ColumnTransformer([
        ("num", SimpleImputer(strategy="median"), E.NUMERICAS),
        ("ord", SimpleImputer(strategy="median"), E.ORDINALES),
        ("ing", SimpleImputer(strategy="median", add_indicator=True), E.INGRESOS),
        ("bin", SimpleImputer(strategy="most_frequent"), E.BINARIAS),
        ("nom", Pipeline([("imp", SimpleImputer(strategy="most_frequent")),
                          ("ohe", OneHotEncoder(handle_unknown="ignore", sparse_output=False, dtype=float))]),
         E.NOMINALES),
    ], verbose_feature_names_out=False).set_output(transform="pandas")


def _renombrar(df):
    return df.rename(columns={"missingindicator_ingresos": "ingresos_faltante"})


def ajustar():
    with _lock:
        _estado["ajustando"] = True
        try:
            t0 = time.time()
            raw = pd.read_csv(CSV)
            X, y = E.decodificar(raw), E.decodificar_objetivo(raw)
            validas = y.notna()
            X, y = X[validas], y[validas].astype(int)
            X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2, stratify=y, random_state=42)
            pre = crear_preprocesador()
            Xt_tr = _renombrar(pre.fit_transform(X_tr))      # se ajusta solo con train
            Xt_te = _renombrar(pre.transform(X_te))
            guardar_joblib({"X_train": Xt_tr, "X_test": Xt_te, "y_train": y_tr, "y_test": y_te}, RUTA_PREPARADOS)
            guardar_joblib({"preprocesador": pre, "columnas": list(Xt_tr.columns),
                            "sklearn": sklearn.__version__}, RUTA_PREPRO)
            resumen = {
                "filas_en_bruto": int(len(raw)),
                "filas_sin_objetivo_eliminadas": int((~validas).sum()),
                "filas_train": int(len(Xt_tr)), "filas_test": int(len(Xt_te)),
                "variables": len(E.NOMBRES), "columnas_finales": int(Xt_tr.shape[1]),
                "reparto_clases_train": {E.CLASES[k]: round(float(v), 4)
                                         for k, v in y_tr.value_counts(normalize=True).sort_index().items()},
                "segundos": round(time.time() - t0, 1),
            }
            _estado["ultimo"] = resumen
            L.info("Ajuste terminado: %s", resumen)
            return resumen
        finally:
            _estado["ajustando"] = False


@app.get("/salud")
def salud():
    return {"servicio": "preprocesado", "ok": True, "preprocesador_listo": PREPRO.existe(),
            "datos_preparados": PREPARADOS.existe(), "ajustando": _estado["ajustando"]}


@app.get("/esquema")
def esquema():
    return {"clases": E.CLASES, "variables": E.VARIABLES}


@app.post("/ajustar")
def post_ajustar():
    if _estado["ajustando"]:
        raise HTTPException(409, "Ya hay un ajuste en marcha.")
    return ajustar()


@app.get("/datos_preparados")
def datos_preparados():
    if not PREPARADOS.existe():
        ajustar()
    return FileResponse(RUTA_PREPARADOS, media_type="application/octet-stream", filename="datos_preparados.joblib")


@app.get("/muestra_test")
def muestra_test(n: int = 2000):
    if not PREPARADOS.existe():
        ajustar()
    X = PREPARADOS.get()["X_test"].sample(min(n, 20000), random_state=0)
    return {"columnas": list(X.columns), "filas": X.to_numpy().tolist()}


class Personas(BaseModel):
    personas: list[dict]


def _transformar(X):
    p = PREPRO.get()
    Xt = _renombrar(p["preprocesador"].transform(X))[p["columnas"]]
    return {"columnas": p["columnas"], "filas": Xt.to_numpy().tolist(),
            "entrada_decodificada": X.replace({np.nan: None}).to_dict(orient="records")}


@app.post("/transformar")
def transformar(body: Personas):
    try:
        X = pd.concat([E.validar_persona(p) for p in body.personas], ignore_index=True)
        return _transformar(X)
    except FileNotFoundError as e:
        raise HTTPException(503, str(e))
    except ValueError as e:
        raise HTTPException(422, str(e))


COLUMNAS_CDC = ["_AGE80", "_SEX", "_RACE", "MARITAL", "EDUCA", "RENTHOM1", "EMPLOY1", "INCOME3", "_BMI5", "SLEPTIM1",
                "_DRNKWK3", "_FRUTSU1", "_VEGESU1", "_TOTINDA", "_RFBING6", "_SMOKER3", "ECIGNOW3", "PRIMINS2",
                "PERSDOC3", "MEDCOST1", "CHECKUP1", "BPHIGH6", "DIABETE4", "TOLDHI3", "CVDINFR4", "CVDCRHD4",
                "CVDSTRK3", "ASTHMA3", "CHCCOPD3", "ADDEPEV3", "CHCKDNY2", "HAVARTH4", "DIFFWALK"]


@app.post("/transformar_cdc")
def transformar_cdc(body: Personas):
    """Como /transformar, pero con los códigos del CDC (p. ej. {"_AGE80": 45, "SLEPTIM1": 77})."""
    try:
        raw = pd.DataFrame(body.personas).reindex(columns=COLUMNAS_CDC)
        return _transformar(E.decodificar(raw))
    except FileNotFoundError as e:
        raise HTTPException(503, str(e))

"""Lógica del preprocesado: ajustar la imputación y el one-hot y transformar personas nuevas."""
import os
import threading
import time

import numpy as np
import pandas as pd
import sklearn
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

from comun import esquema as E
from comun.util import DATOS, Artefacto, guardar_joblib, log, ruta

L = log("preprocesado")
RUTA_PREPRO, RUTA_PREPARADOS = ruta("preprocesador.joblib"), ruta("datos_preparados.joblib")
PREPRO, PREPARADOS = Artefacto(RUTA_PREPRO), Artefacto(RUTA_PREPARADOS)
CSV = os.path.join(DATOS, "brfss_2025_extracto_bruto.csv")
estado = {"ajustando": False, "ultimo": None}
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
    """Lee el CSV en bruto, separa train/test (80/20 estratificado) y ajusta el preprocesador solo con train."""
    with _lock:
        estado["ajustando"] = True
        try:
            t0 = time.time()
            raw = pd.read_csv(CSV)
            X, y = E.decodificar(raw), E.decodificar_objetivo(raw)
            validas = y.notna()
            X, y = X[validas], y[validas].astype(int)
            X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2, stratify=y, random_state=42)
            pre = crear_preprocesador()
            Xt_tr = _renombrar(pre.fit_transform(X_tr))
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
            estado["ultimo"] = resumen
            L.info("Ajuste terminado: %s", resumen)
            return resumen
        finally:
            estado["ajustando"] = False


def asegurar_datos():
    """Si todavía no hay datos preparados, ajusta primero."""
    if not PREPARADOS.existe():
        ajustar()


def muestra_test(n):
    asegurar_datos()
    X = PREPARADOS.get()["X_test"].sample(min(n, 20000), random_state=0)
    return {"columnas": list(X.columns), "filas": X.to_numpy().tolist()}


def _transformar(X):
    p = PREPRO.get()
    Xt = _renombrar(p["preprocesador"].transform(X))[p["columnas"]]
    return {"columnas": p["columnas"], "filas": Xt.to_numpy().tolist(),
            "entrada_decodificada": X.replace({np.nan: None}).to_dict(orient="records")}


def transformar_personas(personas):
    """Personas con las variables del formulario (edad, imc, fumador...)."""
    return _transformar(pd.concat([E.validar_persona(p) for p in personas], ignore_index=True))


def transformar_cdc(filas):
    """Filas con los códigos originales del CDC (p. ej. {"_AGE80": 45, "SLEPTIM1": 77})."""
    raw = pd.DataFrame(filas).reindex(columns=E.COLUMNAS_CDC)
    return _transformar(E.decodificar(raw))

"""Modelos, regla de decisión y métricas."""
import lightgbm as lgb
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, balanced_accuracy_score, confusion_matrix, f1_score,
                             precision_recall_fscore_support, roc_auc_score)
from sklearn.model_selection import StratifiedKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from comun import esquema as E
from comun.util import log

L = log("entrenamiento")
N_CLASES = len(E.CLASES)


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

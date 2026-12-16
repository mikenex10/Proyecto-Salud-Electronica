"""El modelo exportado a ONNX (el que usa Inferencia) da las mismas probabilidades que el original."""
import json

import joblib
import numpy as np
import onnxruntime as ort
import pandas as pd
import pytest

DIR = "volumenes/entrenamiento"


@pytest.fixture(scope="module")
def modelo():
    return joblib.load(f"{DIR}/modelo.joblib"), json.load(open(f"{DIR}/metadatos.json"))


def test_metadatos_coherentes(modelo):
    m, meta = modelo
    assert meta["version"] == m["entrenado_en"]
    assert len(meta["columnas"]) == 58
    assert set(meta["modelos"]) == set(m["modelos"])


@pytest.mark.parametrize("nombre", ["LightGBM", "Regresión logística"])
def test_onnx_igual_que_el_original(modelo, nombre):
    m, meta = modelo
    rng = np.random.default_rng(0)
    X = rng.normal(size=(200, 58)).astype(np.float32)
    sesion = ort.InferenceSession(f"{DIR}/{meta['modelos'][nombre]['archivo']}")
    p_onnx = sesion.run(["probabilities"], {"features": X})[0]
    p_orig = m["modelos"][nombre]["modelo"].predict_proba(pd.DataFrame(X, columns=meta["columnas"]))
    assert np.allclose(p_onnx.sum(axis=1), 1, atol=1e-5)
    assert np.abs(p_onnx - p_orig).max() < 1e-4

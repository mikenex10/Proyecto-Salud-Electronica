"""Exportación a ONNX, el formato que carga Inferencia desde Node.js."""
import os

import numpy as np
import onnxruntime as ort
from onnxmltools import convert_lightgbm
from onnxmltools.convert.common.data_types import FloatTensorType as FloatLGBM
from skl2onnx import convert_sklearn
from skl2onnx.common.data_types import FloatTensorType as FloatSk

from comun.util import ruta

ARCHIVO_ONNX = {"LightGBM": "modelo_lightgbm.onnx", "Regresión logística": "modelo_logistica.onnx"}


def exportar_onnx(nombre, modelo, n_columnas):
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

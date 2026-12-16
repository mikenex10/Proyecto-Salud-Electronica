from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

import explicador as X

app = FastAPI(title="Explicabilidad", description="Explicaciones SHAP, globales y por persona.")


class Peticion(BaseModel):
    features: list[float]
    entrada: dict = {}
    modelo: str | None = None


@app.get("/salud")
def salud():
    return {"servicio": "explicabilidad", "ok": True, "modelo_listo": X.MODELO.existe(),
            "version_modelo": X.MODELO.get()["entrenado_en"] if X.MODELO.existe() else None,
            "version_global": X.version_global()}


@app.post("/modelo/importar")
def importar():
    """Descarga el modelo de Entrenamiento (/modelo/exportar?formato=joblib)."""
    return X.importar_modelo()


@app.post("/explicar")
def explicar(body: Peticion):
    """Explicación de una persona ya transformada por Preprocesado."""
    try:
        p = X.MODELO.get()
    except FileNotFoundError as e:
        raise HTTPException(503, str(e) + " Ejecuta /modelo/importar.")
    nombre = body.modelo or p["elegido"]
    if nombre not in p["modelos"]:
        raise HTTPException(422, f"Modelo desconocido: {nombre}")
    if len(body.features) != len(p["columnas"]):
        raise HTTPException(400, f"Se esperan {len(p['columnas'])} valores en el orden de las columnas del modelo.")
    return X.explicar(p, nombre, body.features, body.entrada)


@app.get("/global")
def importancia_global(recalcular: bool = False):
    """Importancia media (|SHAP|) de cada variable en 2.000 personas del test."""
    try:
        return X.importancia_global(recalcular)
    except FileNotFoundError as e:
        raise HTTPException(503, str(e))

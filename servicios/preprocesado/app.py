from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

import preprocesador as P
from comun import esquema as E

app = FastAPI(title="Preprocesado", description="Limpieza, imputación y codificación de los datos del BRFSS 2025.")


class Personas(BaseModel):
    personas: list[dict]


@app.get("/salud")
def salud():
    return {"servicio": "preprocesado", "ok": True, "preprocesador_listo": P.PREPRO.existe(),
            "datos_preparados": P.PREPARADOS.existe(), "ajustando": P.estado["ajustando"]}


@app.get("/esquema")
def esquema():
    """Variables, opciones y clases: la web construye su formulario con esto."""
    return {"clases": E.CLASES, "variables": E.VARIABLES}


@app.post("/ajustar")
def ajustar():
    if P.estado["ajustando"]:
        raise HTTPException(409, "Ya hay un ajuste en marcha.")
    return P.ajustar()


@app.get("/datos_preparados")
def datos_preparados():
    """Train y test ya preparados (los descarga Entrenamiento)."""
    P.asegurar_datos()
    return FileResponse(P.RUTA_PREPARADOS, media_type="application/octet-stream", filename="datos_preparados.joblib")


@app.get("/muestra_test")
def muestra_test(n: int = 2000):
    """Muestra del test ya transformada (la usa Explicabilidad para el SHAP global)."""
    return P.muestra_test(n)


@app.post("/transformar")
def transformar(body: Personas):
    try:
        return P.transformar_personas(body.personas)
    except FileNotFoundError as e:
        raise HTTPException(503, str(e))
    except ValueError as e:
        raise HTTPException(422, str(e))


@app.post("/transformar_cdc")
def transformar_cdc(body: Personas):
    """Como /transformar, pero con los códigos originales del CDC."""
    try:
        return P.transformar_cdc(body.personas)
    except FileNotFoundError as e:
        raise HTTPException(503, str(e))

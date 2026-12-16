"""API del microservicio de preprocesado, con el preprocesador ya ajustado que incluye el proyecto."""
import importlib
import shutil

import pytest
from fastapi.testclient import TestClient


@pytest.fixture(scope="module")
def cliente(tmp_path_factory):
    almacen = tmp_path_factory.mktemp("preprocesado")
    shutil.copy("volumenes/preprocesado/preprocesador.joblib", almacen)
    mp = pytest.MonkeyPatch()
    mp.setenv("ALMACEN_DIR", str(almacen))
    mp.setenv("DATOS_DIR", "datos")
    # Se recargan para que lean el almacén temporal
    import comun.util
    import preprocesador
    import servicios.preprocesado.app as app_mod
    for modulo in (comun.util, preprocesador, app_mod):
        importlib.reload(modulo)
    yield TestClient(app_mod.app)
    mp.undo()


def test_salud(cliente):
    r = cliente.get("/salud")
    assert r.status_code == 200 and r.json()["preprocesador_listo"]


def test_esquema_publica_las_33_variables(cliente):
    assert len(cliente.get("/esquema").json()["variables"]) == 33


def test_transformar_da_58_columnas_sin_vacios(cliente):
    r = cliente.post("/transformar", json={"personas": [{"edad": 58, "mujer": 1, "imc": 31}, {}]})
    assert r.status_code == 200
    filas = r.json()["filas"]
    assert len(filas) == 2 and all(len(f) == 58 for f in filas)
    assert all(v is not None for f in filas for v in f)   # la imputación rellena lo que falta


def test_transformar_rechaza_opcion_invalida(cliente):
    assert cliente.post("/transformar", json={"personas": [{"fumador": 9}]}).status_code == 422


def test_transformar_rechaza_edad_fuera_de_rango_con_mensaje(cliente):
    r = cliente.post("/transformar", json={"personas": [{"edad": 1121}]})
    assert r.status_code == 422
    assert "entre 18 y 80" in r.json()["detail"]

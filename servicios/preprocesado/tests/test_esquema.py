"""Reglas de decodificación del CDC (comun/esquema.py): las usa el preprocesado al entrenar y al predecir."""
import numpy as np
import pandas as pd
import pytest

from comun import esquema as E

CSV = "datos/brfss_2025_extracto_bruto.csv"


@pytest.fixture
def fila():
    return pd.read_csv(CSV, nrows=1)


def test_hay_33_variables_y_3_clases():
    assert len(E.VARIABLES) == 33
    assert list(E.CLASES.values()) == ["Alta", "Media", "Baja"]


def test_imc_con_decimales_implicitos(fila):
    fila["_BMI5"] = 2534                      # el CDC guarda 25,34 como 2534
    assert E.decodificar(fila)["imc"].iloc[0] == pytest.approx(25.34)


def test_no_sabe_no_contesta_pasa_a_vacio(fila):
    fila["SLEPTIM1"] = 77                     # 77 = no sabe
    fila["INCOME3"] = 99                      # 99 = no contesta
    d = E.decodificar(fila)
    assert np.isnan(d["horas_sueno"].iloc[0])
    assert np.isnan(d["ingresos"].iloc[0])


def test_binarias_si_no(fila):
    fila["DIFFWALK"], fila["ADDEPEV3"] = 2, 1  # 1 = sí, 2 = no
    d = E.decodificar(fila)
    assert d["dificultad_caminar"].iloc[0] == 0
    assert d["depresion"].iloc[0] == 1


def test_objetivo_en_3_clases():
    y = E.decodificar_objetivo(pd.DataFrame({"GENHLTH": [1, 2, 3, 4, 5, 7, 9]}))
    assert y.tolist()[:5] == [0, 0, 1, 2, 2]
    assert y.iloc[5:].isna().all()            # no sabe / no contesta se descartan


@pytest.mark.parametrize("persona", [{"edad": 1121}, {"edad": 5}, {"imc": 5}, {"edad": "abc"}])
def test_validar_persona_rechaza_valores_imposibles(persona):
    with pytest.raises(ValueError):
        E.validar_persona(persona)


def test_validar_persona_acepta_los_limites():
    p = E.validar_persona({"edad": 80, "imc": 15})
    assert p["edad"].iloc[0] == 80 and p["imc"].iloc[0] == 15


def test_validar_persona_rechaza_opciones_inexistentes():
    with pytest.raises(ValueError):
        E.validar_persona({"fumador": 9})


def test_campos_que_faltan_quedan_vacios_para_imputar():
    p = E.validar_persona({})
    assert p.shape == (1, 33)
    assert p.isna().all(axis=None)

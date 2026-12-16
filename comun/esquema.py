"""Clases del objetivo, las 33 variables del modelo y la traducción de los códigos del CDC.

Lo usan todos los servicios en Python, así que las variables se definen solo aquí.
"""
import numpy as np
import pandas as pd

CLASES = {
    0: "Alta",     # salud autopercibida excelente o muy buena
    1: "Media",    # buena
    2: "Baja",     # regular o mala
}
# GENHLTH: 1 excelente, 2 muy buena, 3 buena, 4 regular, 5 mala, 7/9 no sabe / no contesta
GENHLTH_A_CLASE = {1: 0, 2: 0, 3: 1, 4: 2, 5: 2}

SI_NO = {0: "No", 1: "Sí"}

VARIABLES = [
    # Perfil sociodemográfico
    dict(nombre="edad", etiqueta="Edad", grupo="Perfil", tipo="numerica", min=18, max=80, paso=1, defecto=45,
         ayuda="Años (80 = 80 o más)"),
    dict(nombre="mujer", etiqueta="Sexo", grupo="Perfil", tipo="binaria", opciones={0: "Hombre", 1: "Mujer"}, defecto=1),
    dict(nombre="raza", etiqueta="Raza / etnia", grupo="Perfil", tipo="nominal", defecto=1, opciones={
        1: "Blanca no hispana", 2: "Negra no hispana", 3: "Indígena americana o nativa de Alaska",
        4: "Asiática", 5: "Nativa de Hawái o islas del Pacífico", 6: "Otra", 7: "Multirracial", 8: "Hispana"}),
    dict(nombre="estado_civil", etiqueta="Estado civil", grupo="Perfil", tipo="nominal", defecto=1, opciones={
        1: "Casado/a", 2: "Divorciado/a", 3: "Viudo/a", 4: "Separado/a", 5: "Nunca casado/a", 6: "Pareja no casada"}),
    dict(nombre="educacion", etiqueta="Estudios", grupo="Perfil", tipo="ordinal", defecto=6, opciones={
        1: "Sin estudios", 2: "Primaria", 3: "Secundaria incompleta", 4: "Secundaria completa",
        5: "Universidad incompleta", 6: "Universidad completa"}),
    dict(nombre="empleo", etiqueta="Situación laboral", grupo="Perfil", tipo="nominal", defecto=1, opciones={
        1: "Asalariado/a", 2: "Autónomo/a", 3: "Sin trabajo (1 año o más)", 4: "Sin trabajo (menos de 1 año)",
        5: "Tareas del hogar", 6: "Estudiante", 7: "Jubilado/a", 8: "No puede trabajar"}),
    dict(nombre="ingresos", etiqueta="Ingresos del hogar ($/año)", grupo="Perfil", tipo="ordinal", defecto=7,
         permite_vacio=True, opciones={
        1: "Menos de 10.000", 2: "10.000-15.000", 3: "15.000-20.000", 4: "20.000-25.000", 5: "25.000-35.000",
        6: "35.000-50.000", 7: "50.000-75.000", 8: "75.000-100.000", 9: "100.000-150.000",
        10: "150.000-200.000", 11: "200.000 o más"}),
    dict(nombre="vivienda", etiqueta="Vivienda", grupo="Perfil", tipo="nominal", defecto=1,
         opciones={1: "Propia", 2: "Alquiler", 3: "Otra situación"}),
    # Hábitos
    dict(nombre="horas_sueno", etiqueta="Horas de sueño al día", grupo="Hábitos", tipo="numerica",
         min=3, max=16, paso=0.5, defecto=7),
    dict(nombre="actividad_fisica", etiqueta="Actividad física en el último mes", grupo="Hábitos",
         tipo="binaria", opciones=SI_NO, defecto=1),
    dict(nombre="fumador", etiqueta="Tabaco", grupo="Hábitos", tipo="nominal", defecto=4,
         opciones={1: "Fuma a diario", 2: "Fuma algunos días", 3: "Exfumador/a", 4: "Nunca ha fumado"}),
    dict(nombre="vapea_actualmente", etiqueta="Usa cigarrillo electrónico", grupo="Hábitos", tipo="binaria",
         opciones=SI_NO, defecto=0),
    dict(nombre="bebidas_semana", etiqueta="Bebidas alcohólicas por semana", grupo="Hábitos", tipo="numerica",
         min=0, max=100, paso=1, defecto=2),
    dict(nombre="atracones_alcohol", etiqueta="Atracones de alcohol (5+ bebidas seguidas)", grupo="Hábitos",
         tipo="binaria", opciones=SI_NO, defecto=0),
    dict(nombre="fruta_dia", etiqueta="Raciones de fruta al día", grupo="Hábitos", tipo="numerica",
         min=0, max=10, paso=0.5, defecto=1),
    dict(nombre="verdura_dia", etiqueta="Raciones de verdura al día", grupo="Hábitos", tipo="numerica",
         min=0, max=15, paso=0.5, defecto=2),
    dict(nombre="imc", etiqueta="Índice de masa corporal (IMC)", grupo="Hábitos", tipo="numerica",
         min=15, max=60, paso=0.1, defecto=25, ayuda="peso (kg) / altura (m)²"),
    # Acceso sanitario
    dict(nombre="tiene_seguro", etiqueta="Tiene seguro médico", grupo="Acceso sanitario", tipo="binaria",
         opciones=SI_NO, defecto=1),
    dict(nombre="tiene_medico", etiqueta="Tiene médico habitual", grupo="Acceso sanitario", tipo="binaria",
         opciones=SI_NO, defecto=1),
    dict(nombre="no_medico_coste", etiqueta="No fue al médico por el coste (último año)", grupo="Acceso sanitario",
         tipo="binaria", opciones=SI_NO, defecto=0),
    dict(nombre="ultimo_chequeo", etiqueta="Último chequeo médico", grupo="Acceso sanitario", tipo="ordinal",
         defecto=1, opciones={1: "Hace menos de 1 año", 2: "Hace 1-2 años", 3: "Hace 2-5 años",
                              4: "Hace 5 años o más", 5: "Nunca"}),
    # Enfermedades crónicas (diagnosticadas alguna vez)
    dict(nombre="hipertension", etiqueta="Hipertensión", grupo="Enfermedades", tipo="binaria", opciones=SI_NO, defecto=0),
    dict(nombre="colesterol_alto", etiqueta="Colesterol alto", grupo="Enfermedades", tipo="binaria", opciones=SI_NO, defecto=0),
    dict(nombre="diabetes", etiqueta="Diabetes", grupo="Enfermedades", tipo="binaria", opciones=SI_NO, defecto=0),
    dict(nombre="infarto", etiqueta="Infarto", grupo="Enfermedades", tipo="binaria", opciones=SI_NO, defecto=0),
    dict(nombre="cardiopatia", etiqueta="Cardiopatía coronaria", grupo="Enfermedades", tipo="binaria", opciones=SI_NO, defecto=0),
    dict(nombre="ictus", etiqueta="Ictus", grupo="Enfermedades", tipo="binaria", opciones=SI_NO, defecto=0),
    dict(nombre="asma", etiqueta="Asma", grupo="Enfermedades", tipo="binaria", opciones=SI_NO, defecto=0),
    dict(nombre="epoc", etiqueta="EPOC", grupo="Enfermedades", tipo="binaria", opciones=SI_NO, defecto=0),
    dict(nombre="depresion", etiqueta="Depresión", grupo="Enfermedades", tipo="binaria", opciones=SI_NO, defecto=0),
    dict(nombre="enf_renal", etiqueta="Enfermedad renal", grupo="Enfermedades", tipo="binaria", opciones=SI_NO, defecto=0),
    dict(nombre="artritis", etiqueta="Artritis", grupo="Enfermedades", tipo="binaria", opciones=SI_NO, defecto=0),
    dict(nombre="dificultad_caminar", etiqueta="Dificultad para caminar o subir escaleras", grupo="Enfermedades",
         tipo="binaria", opciones=SI_NO, defecto=0),
]
NOMBRES = [v["nombre"] for v in VARIABLES]
POR_NOMBRE = {v["nombre"]: v for v in VARIABLES}

NUMERICAS = ["edad", "imc", "horas_sueno", "bebidas_semana", "fruta_dia", "verdura_dia"]
ORDINALES = ["educacion", "ultimo_chequeo"]
INGRESOS = ["ingresos"]
NOMINALES = ["raza", "estado_civil", "vivienda", "empleo", "fumador"]
BINARIAS = [n for n in NOMBRES if n not in NUMERICAS + ORDINALES + INGRESOS + NOMINALES]
assert len(NOMBRES) == 33


def variable_original(columna: str) -> str:
    """raza_3 -> raza, ingresos_faltante -> ingresos, imc -> imc."""
    if columna == "ingresos_faltante":
        return "ingresos"
    for nom in NOMINALES:
        if columna.startswith(nom + "_"):
            return nom
    return columna


# Decodificación de los datos en bruto (no depende del entrenamiento)
# Columnas del fichero del CDC que se usan para construir las 33 variables
COLUMNAS_CDC = ["_AGE80", "_SEX", "_RACE", "MARITAL", "EDUCA", "RENTHOM1", "EMPLOY1", "INCOME3", "_BMI5", "SLEPTIM1",
                "_DRNKWK3", "_FRUTSU1", "_VEGESU1", "_TOTINDA", "_RFBING6", "_SMOKER3", "ECIGNOW3", "PRIMINS2",
                "PERSDOC3", "MEDCOST1", "CHECKUP1", "BPHIGH6", "DIABETE4", "TOLDHI3", "CVDINFR4", "CVDCRHD4",
                "CVDSTRK3", "ASTHMA3", "CHCCOPD3", "ADDEPEV3", "CHCKDNY2", "HAVARTH4", "DIFFWALK"]

def _na(s, codigos):
    s = pd.to_numeric(s, errors="coerce")
    return s.where(~s.isin(codigos))


def _si_no(s):
    return _na(s, [7, 9]).map({1: 1, 2: 0})


def decodificar(raw: pd.DataFrame) -> pd.DataFrame:
    """Traduce los códigos en bruto del CDC a las 33 variables interpretables."""
    X = pd.DataFrame(index=raw.index)
    X["edad"] = pd.to_numeric(raw["_AGE80"], errors="coerce")
    X["mujer"] = pd.to_numeric(raw["_SEX"], errors="coerce").map({1: 0, 2: 1})
    X["raza"] = _na(raw["_RACE"], [9])
    X["estado_civil"] = _na(raw["MARITAL"], [9])
    X["educacion"] = _na(raw["EDUCA"], [9])
    X["vivienda"] = _na(raw["RENTHOM1"], [7, 9])
    X["empleo"] = _na(raw["EMPLOY1"], [9])
    X["ingresos"] = _na(raw["INCOME3"], [77, 99])
    X["imc"] = (pd.to_numeric(raw["_BMI5"], errors="coerce") / 100).clip(15, 60)
    X["horas_sueno"] = _na(raw["SLEPTIM1"], [77, 99]).clip(3, 16)
    X["bebidas_semana"] = (_na(raw["_DRNKWK3"], [99900]) / 100).clip(0, 100)
    X["fruta_dia"] = (pd.to_numeric(raw["_FRUTSU1"], errors="coerce") / 100).clip(0, 10)
    X["verdura_dia"] = (pd.to_numeric(raw["_VEGESU1"], errors="coerce") / 100).clip(0, 15)
    X["actividad_fisica"] = _na(raw["_TOTINDA"], [9]).map({1: 1, 2: 0})
    X["atracones_alcohol"] = _na(raw["_RFBING6"], [9]).map({1: 0, 2: 1})
    X["fumador"] = _na(raw["_SMOKER3"], [9])
    X["vapea_actualmente"] = _na(raw["ECIGNOW3"], [7, 9]).map({1: 0, 2: 1, 3: 1, 4: 0})
    seguro = _na(raw["PRIMINS2"], [77, 99])
    X["tiene_seguro"] = np.where(seguro.isna(), np.nan, (seguro != 88).astype(float))
    X["tiene_medico"] = _na(raw["PERSDOC3"], [7, 9]).map({1: 1, 2: 1, 3: 0})
    X["no_medico_coste"] = _si_no(raw["MEDCOST1"])
    X["ultimo_chequeo"] = _na(raw["CHECKUP1"], [7, 9]).replace(8, 5)
    X["hipertension"] = _na(raw["BPHIGH6"], [7, 9]).map({1: 1, 2: 0, 3: 0, 4: 0})
    X["diabetes"] = _na(raw["DIABETE4"], [7, 9]).map({1: 1, 2: 0, 3: 0, 4: 0})
    for nuevo, orig in [("colesterol_alto", "TOLDHI3"), ("infarto", "CVDINFR4"), ("cardiopatia", "CVDCRHD4"),
                        ("ictus", "CVDSTRK3"), ("asma", "ASTHMA3"), ("epoc", "CHCCOPD3"),
                        ("depresion", "ADDEPEV3"), ("enf_renal", "CHCKDNY2"), ("artritis", "HAVARTH4"),
                        ("dificultad_caminar", "DIFFWALK")]:
        X[nuevo] = _si_no(raw[orig])
    return X[NOMBRES].astype(float)


def decodificar_objetivo(raw: pd.DataFrame) -> pd.Series:
    """GENHLTH -> 0/1/2. No sabe, no contesta o vacío quedan como NaN."""
    return _na(raw["GENHLTH"], [7, 9]).map(GENHLTH_A_CLASE).rename("salud")


def validar_persona(persona: dict) -> pd.DataFrame:
    """Pasa el JSON de una persona a una fila con las 33 variables. Lo que falta queda como NaN."""
    fila = {}
    for nom in NOMBRES:
        v = persona.get(nom)
        if v is None or v == "":
            fila[nom] = np.nan
            continue
        meta = POR_NOMBRE[nom]
        try:
            v = float(v)
        except (TypeError, ValueError):
            raise ValueError(f"{meta['etiqueta']}: \"{v}\" no es un número.")
        if not np.isfinite(v):
            raise ValueError(f"{meta['etiqueta']}: valor no válido.")
        if meta["tipo"] == "numerica":
            if not meta["min"] <= v <= meta["max"]:
                raise ValueError(f"{meta['etiqueta']}: debe estar entre {meta['min']:g} y {meta['max']:g} (has puesto {v:g}).")
        elif v != int(v) or int(v) not in meta["opciones"]:
            raise ValueError(f"{meta['etiqueta']}: opción no válida ({v:g}).")
        fila[nom] = v
    return pd.DataFrame([fila], columns=NOMBRES).astype(float)

const { llamar } = require("../clients/microservicios.client");

// Simulador "¿y si...?": cambia un hábito cada vez y vuelve a predecir.
// Son asociaciones que ha aprendido el modelo, no efectos causales.
const ESCENARIOS = [
    { id: "actividad", titulo: "Hacer actividad física", aplica: (p) => Number(p.actividad_fisica) === 0,
      cambio: { actividad_fisica: 1 } },
    { id: "tabaco", titulo: "Dejar de fumar", aplica: (p) => [1, 2].includes(Number(p.fumador)),
      cambio: { fumador: 3 } },
    { id: "vapeo", titulo: "Dejar de vapear", aplica: (p) => Number(p.vapea_actualmente) === 1,
      cambio: { vapea_actualmente: 0 } },
    { id: "imc", titulo: "IMC en rango saludable (24,9)", aplica: (p) => Number(p.imc) > 25,
      cambio: { imc: 24.9 } },
    { id: "sueno", titulo: "Dormir 7,5 horas", aplica: (p) => Number(p.horas_sueno) < 7 || Number(p.horas_sueno) > 9,
      cambio: { horas_sueno: 7.5 } },
    { id: "atracones", titulo: "Sin atracones de alcohol", aplica: (p) => Number(p.atracones_alcohol) === 1,
      cambio: { atracones_alcohol: 0 } },
    { id: "alcohol", titulo: "Máximo 7 bebidas por semana", aplica: (p) => Number(p.bebidas_semana) > 7,
      cambio: { bebidas_semana: 7 } },
    { id: "dieta", titulo: "Fruta y verdura a diario (2 + 3 raciones)",
      aplica: (p) => Number(p.fruta_dia) < 2 || Number(p.verdura_dia) < 3,
      cambio: { fruta_dia: 2, verdura_dia: 3 } },
];

// Calcular cómo cambiaría la predicción con cada escenario
async function simular(persona, modelo) {
    const aplicables = ESCENARIOS.filter((e) => e.aplica(persona));
    const variantes = [{ id: "actual", titulo: "Situación actual", persona }];
    aplicables.forEach((e) => variantes.push({ id: e.id, titulo: e.titulo, persona: { ...persona, ...e.cambio } }));
    if (aplicables.length > 1) {
        const todo = Object.assign({}, persona, ...aplicables.map((e) => e.cambio));
        variantes.push({ id: "todo", titulo: "Todos los cambios a la vez", persona: todo });
    }
    // Todas las variantes se transforman en una sola llamada
    const t = await llamar("preprocesado", "/transformar", { metodo: "POST", cuerpo: { personas: variantes.map((v) => v.persona) } });
    const preds = await Promise.all(t.filas.map((features) =>
        llamar("inferencia", "/predict", { metodo: "POST", cuerpo: { features, modelo } })));
    const PEOR = "Baja", MEJOR = "Alta";
    const base = preds[0].probabilidades;
    return {
        modelo: preds[0].modelo,
        nota: "Según el modelo: son asociaciones aprendidas de la encuesta, no efectos causales.",
        actual: { etiqueta: preds[0].etiqueta, probabilidades: base },
        escenarios: variantes.slice(1).map((v, i) => {
            const p = preds[i + 1].probabilidades;
            return {
                id: v.id, titulo: v.titulo, etiqueta: preds[i + 1].etiqueta, probabilidades: p,
                cambio_baja: +(p[PEOR] - base[PEOR]).toFixed(4),
                cambio_alta: +(p[MEJOR] - base[MEJOR]).toFixed(4),
            };
        }).sort((a, b) => (a.id === "todo") - (b.id === "todo") || a.cambio_baja - b.cambio_baja),
    };
}

module.exports = { simular };

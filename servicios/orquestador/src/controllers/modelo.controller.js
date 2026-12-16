const { llamar } = require("../clients/microservicios.client");

// Consultar las métricas del último entrenamiento
async function metricas(req, res) {
    res.json(await llamar("entrenamiento", "/metricas"));
}

// Consultar la importancia global SHAP (si hay que recalcularla puede tardar)
async function global(req, res) {
    res.json(await llamar("explicabilidad", "/global", { timeoutMs: 30 * 60000 }));
}

module.exports = { metricas, global };

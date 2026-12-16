const { llamar } = require("../services/clientes.service");
const { manejar } = require("../utils/errores");

// Métricas del último entrenamiento
const metricas = manejar(() => llamar("entrenamiento", "/metricas"));

// Importancia global SHAP (si hay que recalcularla puede tardar)
const global = manejar(() => llamar("explicabilidad", "/global", { timeoutMs: 30 * 60000 }));

module.exports = { metricas, global };

const prediccionService = require("../services/prediccion.service");
const escenariosService = require("../services/escenarios.service");
const { llamar } = require("../clients/microservicios.client");

// Comprobar que el cuerpo de la petición trae una persona
function leerPersona(req) {
    const { persona, modelo } = req.body || {};
    if (!persona || typeof persona !== "object") {
        const error = new Error('Falta "persona" en el cuerpo de la petición.');
        error.status = 400;
        throw error;
    }
    return { persona, modelo };
}

// Consultar las variables del formulario (las publica el preprocesado)
async function esquema(req, res) {
    res.json(await llamar("preprocesado", "/esquema"));
}

// Procesar una petición de predicción
async function predecir(req, res) {
    const { persona, modelo } = leerPersona(req);
    res.json(await prediccionService.predecir(persona, modelo));
}

// Simulador "¿y si...?"
async function escenarios(req, res) {
    const { persona, modelo } = leerPersona(req);
    res.json(await escenariosService.simular(persona, modelo));
}

module.exports = { esquema, predecir, escenarios };

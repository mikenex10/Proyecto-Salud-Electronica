const prediccionService = require("../services/prediccion.service");
const escenariosService = require("../services/escenarios.service");
const { llamar } = require("../services/clientes.service");
const { error, manejar } = require("../utils/errores");

// Comprueba que el cuerpo trae una persona
function leerPersona(req) {
    const { persona, modelo } = req.body || {};
    if (!persona || typeof persona !== "object") throw error('Falta "persona" en el cuerpo de la petición.', 400);
    return { persona, modelo };
}

// Las variables del formulario las publica el preprocesado
const esquema = manejar(() => llamar("preprocesado", "/esquema"));

const predecir = manejar((req) => {
    const { persona, modelo } = leerPersona(req);
    return prediccionService.predecir(persona, modelo);
});

const escenarios = manejar((req) => {
    const { persona, modelo } = leerPersona(req);
    return escenariosService.simular(persona, modelo);
});

module.exports = { esquema, predecir, escenarios };

const orq = require("../services/orquestacion.service");
const historial = require("../services/historial.service");
const { llamar, error } = require("../services/clientes.service");

function manejar(fn) {
    return async (req, res) => {
        try {
            res.json(await fn(req));
        } catch (e) {
            if (!e.status) console.error(e);
            res.status(e.status || 500).json({ detail: e.message });
        }
    };
}

function leerPersona(req) {
    const { persona, modelo } = req.body || {};
    if (!persona || typeof persona !== "object") throw error('Falta "persona" en el cuerpo de la petición.', 400);
    return { persona, modelo };
}

module.exports = {
    salud: manejar(async () => ({ servicio: "orquestador", ok: true, tecnologia: "Node.js" })),
    estado: manejar(() => orq.estadoGeneral()),
    esquema: manejar(() => llamar("preprocesado", "/esquema")),
    prediccion: manejar((req) => {
        const { persona, modelo } = leerPersona(req);
        return orq.prediccion(persona, modelo);
    }),
    escenarios: manejar((req) => {
        const { persona, modelo } = leerPersona(req);
        return orq.escenarios(persona, modelo);
    }),
    metricas: manejar(() => llamar("entrenamiento", "/metricas")),
    global: manejar(() => llamar("explicabilidad", "/global", { timeoutMs: 30 * 60000 })),
    historial: manejar((req) => historial.listar(Number(req.query.limite) || 20, Number(req.query.pagina) || 1)),
    borrarHistorial: manejar((req) => historial.borrar(req.params.id)),
    lanzarPipeline: manejar(async () => orq.lanzarPipeline()),
    estadoPipeline: manejar(async () => orq.pipeline),
};

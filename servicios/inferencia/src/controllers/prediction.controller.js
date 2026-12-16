const service = require("../services/prediction.service");

// Responder con el error (los que no tienen código son errores internos)
function responderError(res, e) {
    if (!e.status) console.error(e);
    res.status(e.status || 500).json({ detail: e.status ? e.message : "Error al ejecutar la predicción" });
}

// Estado del servicio
function salud(req, res) {
    res.json({ servicio: "inferencia", ok: true, tecnologia: "Node.js + ONNX Runtime", ...service.estado() });
}

// Consultar características
function getFeatures(req, res) {
    try {
        res.json({ features: service.getFeatures() });
    } catch (e) {
        responderError(res, e);
    }
}

// Consultar el modelo cargado
function getModelo(req, res) {
    res.json(service.estado());
}

// Importar el modelo de Entrenamiento
async function importar(req, res) {
    try {
        res.json(await service.importarModelos());
    } catch (e) {
        responderError(res, e);
    }
}

// Procesar petición de predicción
async function predict(req, res) {
    try {
        const { features, modelo } = req.body || {};
        res.json(await service.predict(features, modelo));
    } catch (e) {
        responderError(res, e);
    }
}

module.exports = { salud, getFeatures, getModelo, importar, predict };

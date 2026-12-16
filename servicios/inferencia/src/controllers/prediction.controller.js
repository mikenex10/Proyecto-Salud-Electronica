const service = require("../services/prediction.service");

function responderError(res, e) {
    if (!e.status) console.error(e);
    res.status(e.status || 500).json({ detail: e.status ? e.message : "Error al ejecutar la predicción" });
}

function salud(req, res) {
    res.json({ servicio: "inferencia", ok: true, tecnologia: "Node.js + ONNX Runtime", ...service.estado() });
}

function getFeatures(req, res) {
    try {
        res.json({ features: service.getFeatures() });
    } catch (e) {
        responderError(res, e);
    }
}

function getModelo(req, res) {
    res.json(service.estado());
}

async function importar(req, res) {
    try {
        res.json(await service.importarModelos());
    } catch (e) {
        responderError(res, e);
    }
}

async function predict(req, res) {
    try {
        const { features, modelo } = req.body || {};
        res.json(await service.predict(features, modelo));
    } catch (e) {
        responderError(res, e);
    }
}

module.exports = { salud, getFeatures, getModelo, importar, predict };

const estadoService = require("../services/estado.service");
const pipelineService = require("../services/pipeline.service");

// Estado del orquestador
function salud(req, res) {
    res.json({ servicio: "orquestador", ok: true, tecnologia: "Node.js" });
}

// Estado de todos los servicios, del modelo y del pipeline
async function estado(req, res) {
    const general = await estadoService.estadoGeneral();
    res.json({ ...general, pipeline: pipelineService.progreso() });
}

// Lanzar el pipeline de entrenamiento
function lanzarPipeline(req, res) {
    res.json(pipelineService.lanzar());
}

// Consultar el progreso del pipeline
function progresoPipeline(req, res) {
    res.json(pipelineService.progreso());
}

module.exports = { salud, estado, lanzarPipeline, progresoPipeline };

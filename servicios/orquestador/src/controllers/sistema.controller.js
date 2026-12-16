const estadoService = require("../services/estado.service");
const pipelineService = require("../services/pipeline.service");
const { manejar } = require("../utils/errores");

const salud = manejar(async () => ({ servicio: "orquestador", ok: true, tecnologia: "Node.js" }));

const estado = manejar(async () => ({ ...(await estadoService.estadoGeneral()), pipeline: pipelineService.progreso() }));

const lanzarPipeline = manejar(async () => pipelineService.lanzar());

const progresoPipeline = manejar(async () => pipelineService.progreso());

module.exports = { salud, estado, lanzarPipeline, progresoPipeline };

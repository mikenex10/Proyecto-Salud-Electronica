const express = require("express");
const controller = require("../controllers/sistema.controller");

const router = express.Router();

router.get("/salud", controller.salud);
router.get("/estado", controller.estado);              // salud de cada servicio y versión del modelo en cada uno
router.post("/pipeline", controller.lanzarPipeline);   // preprocesado -> entrenamiento -> exportar -> SHAP global
router.get("/pipeline", controller.progresoPipeline);

module.exports = router;

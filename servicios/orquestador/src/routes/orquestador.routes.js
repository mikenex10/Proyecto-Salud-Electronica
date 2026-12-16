const express = require("express");
const c = require("../controllers/orquestador.controller");

const router = express.Router();

router.get("/salud", c.salud);
router.get("/estado", c.estado);              // salud de cada servicio y versión del modelo en cada uno
router.get("/esquema", c.esquema);            // variables del formulario (las publica Preprocesado)
router.post("/prediccion", c.prediccion);     // { "persona": {...}, "modelo"?: "..." }
router.post("/escenarios", c.escenarios);     // simulador "¿y si...?"
router.get("/metricas", c.metricas);          // métricas del último entrenamiento
router.get("/global", c.global);              // importancia global SHAP
router.get("/historial", c.historial);        // últimas predicciones guardadas en MongoDB
router.delete("/historial/:id", c.borrarHistorial);
router.post("/pipeline", c.lanzarPipeline);   // preprocesado -> entrenamiento -> exportar -> SHAP global
router.get("/pipeline", c.estadoPipeline);    // progreso del pipeline

module.exports = router;

const express = require("express");
const controller = require("../controllers/prediction.controller");

const router = express.Router();

router.get("/salud", controller.salud);
router.get("/features", controller.getFeatures);          // orden de las 58 columnas que espera el modelo
router.get("/modelo", controller.getModelo);              // versión del modelo cargado
router.post("/modelo/importar", controller.importar);     // descarga el ONNX de Entrenamiento
router.post("/predict", controller.predict);              // { "features": [...58 valores...], "modelo"?: "..." }

module.exports = router;

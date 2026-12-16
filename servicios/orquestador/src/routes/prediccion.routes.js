const express = require("express");
const controller = require("../controllers/prediccion.controller");

const router = express.Router();

router.get("/esquema", controller.esquema);            // variables del formulario
router.post("/prediccion", controller.predecir);       // { "persona": {...}, "modelo"?: "..." }
router.post("/escenarios", controller.escenarios);     // simulador "¿y si...?"

module.exports = router;

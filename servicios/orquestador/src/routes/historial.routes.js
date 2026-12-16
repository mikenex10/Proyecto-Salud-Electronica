const express = require("express");
const controller = require("../controllers/historial.controller");

const router = express.Router();

router.get("/historial", controller.listar);           // ?limite=20&pagina=1
router.delete("/historial/:id", controller.borrar);

module.exports = router;

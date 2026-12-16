const express = require("express");
const controller = require("../controllers/modelo.controller");

const router = express.Router();

router.get("/metricas", controller.metricas);
router.get("/global", controller.global);

module.exports = router;

const express = require("express");
const controller = require("../controllers/api.controller");

const router = express.Router();

router.use(controller.reenviar);       // cualquier /api/... va al orquestador

module.exports = router;

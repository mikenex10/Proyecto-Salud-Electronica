const historialService = require("../services/historial.service");
const { manejar } = require("../utils/errores");

const listar = manejar((req) => historialService.listar(Number(req.query.limite) || 20, Number(req.query.pagina) || 1));

const borrar = manejar((req) => historialService.borrar(req.params.id));

module.exports = { listar, borrar };

const historialService = require("../services/historial.service");

// Listar el historial de predicciones (?limite=20&pagina=1)
async function listar(req, res) {
    const limite = Number(req.query.limite) || 20;
    const pagina = Number(req.query.pagina) || 1;
    res.json(await historialService.listar(limite, pagina));
}

// Borrar una predicción del historial
async function borrar(req, res) {
    res.json(await historialService.borrar(req.params.id));
}

module.exports = { listar, borrar };

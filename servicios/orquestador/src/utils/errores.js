// Error con código HTTP: los servicios lo lanzan y el controlador lo convierte en respuesta
function error(mensaje, status) {
    const e = new Error(mensaje);
    e.status = status;
    return e;
}

// Envuelve un controlador: responde con lo que devuelva fn o con el error correspondiente
function manejar(fn) {
    return async (req, res) => {
        try {
            res.json(await fn(req));
        } catch (e) {
            if (!e.status) console.error(e);
            res.status(e.status || 500).json({ detail: e.message });
        }
    };
}

module.exports = { error, manejar };

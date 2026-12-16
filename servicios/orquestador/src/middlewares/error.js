// Gestión centralizada de errores: todos los controladores acaban aquí si algo falla
function manejarError(err, req, res, next) {
    if (!err.status) console.error(err);
    res.status(err.status || 500).json({ detail: err.message });
}

module.exports = manejarError;

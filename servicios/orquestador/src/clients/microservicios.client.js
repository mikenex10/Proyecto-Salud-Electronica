// Cliente HTTP para llamar a los demás microservicios
const { URL } = require("../config");

async function llamar(servicio, ruta, { metodo = "GET", cuerpo, timeoutMs = 60000 } = {}) {
    let r;
    try {
        r = await fetch(URL[servicio] + ruta, {
            method: metodo,
            headers: cuerpo ? { "Content-Type": "application/json" } : undefined,
            body: cuerpo ? JSON.stringify(cuerpo) : undefined,
            signal: AbortSignal.timeout(timeoutMs),
        });
    } catch (e) {
        // Fallo de red o tiempo agotado: el servicio no está disponible
        const motivo = e.name === "TimeoutError" ? "no ha respondido a tiempo" : "no responde";
        const error = new Error(`El servicio de ${servicio} ${motivo}.`);
        error.status = 503;
        throw error;
    }

    const datos = await r.json().catch(() => ({}));
    if (!r.ok) {
        const error = new Error(`${servicio}: ${datos.detail || "HTTP " + r.status}`);
        error.status = r.status;
        throw error;
    }
    return datos;
}

module.exports = { llamar };

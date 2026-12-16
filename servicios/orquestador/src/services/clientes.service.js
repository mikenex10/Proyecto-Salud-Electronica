// El orquestador es el único que conoce las direcciones de los demás servicios.
const URL = {
    preprocesado: process.env.URL_PREPROCESADO || "http://preprocesado:8000",
    entrenamiento: process.env.URL_ENTRENAMIENTO || "http://entrenamiento:8000",
    inferencia: process.env.URL_INFERENCIA || "http://inferencia:8000",
    explicabilidad: process.env.URL_EXPLICABILIDAD || "http://explicabilidad:8000",
};

function error(mensaje, status) {
    const e = new Error(mensaje);
    e.status = status;
    return e;
}

// Los fallos de red se convierten en un 503 con un mensaje legible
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
        const motivo = e.name === "TimeoutError" ? "no ha respondido a tiempo" : "no responde";
        throw error(`El servicio de ${servicio} ${motivo}.`, 503);
    }
    const datos = await r.json().catch(() => ({}));
    if (!r.ok) {
        throw error(`${servicio}: ${datos.detail || "HTTP " + r.status}`, r.status);
    }
    return datos;
}

module.exports = { URL, llamar, error };

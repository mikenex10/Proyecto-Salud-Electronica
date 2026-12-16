const { llamar } = require("../clients/microservicios.client");
const historial = require("./historial.service");

const SERVICIOS = ["preprocesado", "entrenamiento", "inferencia", "explicabilidad"];

// Salud de cada servicio y versión del modelo que tiene cada uno
async function estadoGeneral() {
    const salud = await Promise.all(SERVICIOS.map((s) =>
        llamar(s, "/salud", { timeoutMs: 3000 }).catch((e) => ({ ok: false, error: e.message }))));
    const res = { orquestador: { ok: true } };
    SERVICIOS.forEach((s, i) => { res[s] = salud[i]; });
    res.mongodb = await historial.estado();
    const versiones = ["entrenamiento", "inferencia", "explicabilidad"].map((s) => res[s].version_modelo || null);
    res.modelo = {
        version_entrenada: versiones[0],
        version_inferencia: versiones[1],
        version_explicabilidad: versiones[2],
        sincronizado: !!versiones[0] && versiones.every((v) => v === versiones[0]),
    };
    return res;
}

// Espera hasta que todos los servicios respondan a /salud
async function esperarServicios() {
    for (let intento = 1; ; intento++) {
        const ok = await Promise.all(SERVICIOS.map((s) =>
            llamar(s, "/salud", { timeoutMs: 3000 }).then(() => true).catch(() => false)));
        if (ok.every(Boolean)) return;
        if (intento % 5 === 1) console.log("Esperando a:", SERVICIOS.filter((_, i) => !ok[i]).join(", "));
        await new Promise((r) => setTimeout(r, 3000));
    }
}

module.exports = { estadoGeneral, esperarServicios };

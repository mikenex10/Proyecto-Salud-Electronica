const { llamar } = require("../clients/microservicios.client");
const historial = require("./historial.service");

// Apunta en la traza qué servicio se llamó, cuándo empezó y acabó, y si falló
async function medir(traza, t0, servicio, accion, fn) {
    const paso = { servicio, accion, inicio_ms: Date.now() - t0 };
    traza.push(paso);
    try {
        const r = await fn();
        paso.ok = true;
        return r;
    } catch (e) {
        paso.ok = false;
        paso.error = e.message;
        throw e;
    } finally {
        paso.fin_ms = Date.now() - t0;
    }
}

// Sin preprocesado o sin inferencia no hay predicción. Si falla explicabilidad se devuelve sin
// explicación, y si falla MongoDB no se guarda.
async function predecir(persona, modelo) {
    const t0 = Date.now();
    const traza = [];
    const avisos = [];
    const t = await medir(traza, t0, "preprocesado", "transformar", () =>
        llamar("preprocesado", "/transformar", { metodo: "POST", cuerpo: { personas: [persona] }, timeoutMs: 10000 }));
    const features = t.filas[0];
    const entrada = t.entrada_decodificada[0];
    // Inferencia y explicabilidad en paralelo; con allSettled, si una falla la otra no se pierde
    const [rPred, rExpl] = await Promise.allSettled([
        medir(traza, t0, "inferencia", "predict", () =>
            llamar("inferencia", "/predict", { metodo: "POST", cuerpo: { features, modelo }, timeoutMs: 10000 })),
        medir(traza, t0, "explicabilidad", "explicar", () =>
            llamar("explicabilidad", "/explicar", { metodo: "POST", cuerpo: { features, entrada, modelo }, timeoutMs: 10000 })),
    ]);
    if (rPred.status === "rejected") throw rPred.reason;
    const pred = rPred.value;
    const expl = rExpl.status === "fulfilled" ? rExpl.value : null;
    if (!expl) avisos.push("El servicio de explicabilidad no responde: se muestra la predicción sin explicación.");
    const guardado = await medir(traza, t0, "mongodb", "guardar", async () => {
        const r = await historial.guardar({
            persona: entrada, modelo: pred.modelo, version_modelo: pred.version_modelo,
            clase: pred.clase, etiqueta: pred.etiqueta, probabilidades: pred.probabilidades,
            principales_factores: expl ? expl.explicaciones[pred.etiqueta].contribuciones.slice(0, 3)
                .map((c) => ({ variable: c.etiqueta, valor: c.valor, shap: c.shap })) : [],
        });
        if (!r.ok) throw new Error(r.error || "MongoDB no disponible");
        return r;
    }).catch(() => { avisos.push("MongoDB no está disponible: la predicción no se ha guardado en el historial."); return null; });
    return {
        prediccion: pred,
        explicacion: expl,
        guardado: !!guardado,
        avisos,
        traza: { total_ms: Date.now() - t0, pasos: traza },
    };
}

// Una predicción de prueba (sin guardar) para que la primera petición real no sea lenta
async function calentar() {
    try {
        const t = await llamar("preprocesado", "/transformar", { metodo: "POST", cuerpo: { personas: [{}] } });
        await Promise.all([
            llamar("inferencia", "/predict", { metodo: "POST", cuerpo: { features: t.filas[0] } }),
            llamar("explicabilidad", "/explicar", { metodo: "POST", cuerpo: { features: t.filas[0], entrada: t.entrada_decodificada[0] } }),
        ]);
        console.log("Servicios calentados: listos para predecir.");
    } catch (e) {
        console.log("No se pudo calentar:", e.message);
    }
}

module.exports = { predecir, calentar };

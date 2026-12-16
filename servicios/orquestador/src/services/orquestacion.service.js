const { llamar, error } = require("./clientes.service");
const historial = require("./historial.service");

const SERVICIOS = ["preprocesado", "entrenamiento", "inferencia", "explicabilidad"];

const PASOS = [
    { id: "preprocesado", titulo: "Preprocesado: limpiar los datos del CDC y ajustar imputación y codificación",
      ejecutar: () => llamar("preprocesado", "/ajustar", { metodo: "POST", timeoutMs: 15 * 60000 }) },
    { id: "entrenamiento", titulo: "Entrenamiento: entrenar, validar (validación cruzada) y exportar a ONNX",
      ejecutar: () => llamar("entrenamiento", "/entrenar?esperar=true&cv=true", { metodo: "POST", timeoutMs: 60 * 60000 }) },
    { id: "exportar_inferencia", titulo: "Exportar el modelo ONNX al servicio de Inferencia",
      ejecutar: () => llamar("inferencia", "/modelo/importar", { metodo: "POST", timeoutMs: 5 * 60000 }) },
    { id: "exportar_explicabilidad", titulo: "Exportar el modelo al servicio de Explicabilidad",
      ejecutar: () => llamar("explicabilidad", "/modelo/importar", { metodo: "POST", timeoutMs: 5 * 60000 }) },
    { id: "global", titulo: "Explicabilidad: calcular la importancia global con SHAP",
      ejecutar: () => llamar("explicabilidad", "/global?recalcular=true", { timeoutMs: 30 * 60000 }) },
];

const pipeline = { en_marcha: false, inicio: null, fin: null, error: null, pasos: [] };

async function ejecutarPasos(pasos) {
    if (pipeline.en_marcha) throw error("Ya hay un pipeline en marcha.", 409);
    Object.assign(pipeline, {
        en_marcha: true, inicio: new Date().toISOString(), fin: null, error: null,
        pasos: pasos.map((p) => ({ id: p.id, titulo: p.titulo, estado: "pendiente" })),
    });
    try {
        for (const [i, paso] of pasos.entries()) {
            const registro = pipeline.pasos[i];
            registro.estado = "en curso";
            const t0 = Date.now();
            console.log(`Pipeline · ${paso.titulo}`);
            registro.resultado = await paso.ejecutar();
            registro.segundos = +((Date.now() - t0) / 1000).toFixed(1);
            registro.estado = "hecho";
        }
    } catch (e) {
        pipeline.error = e.message;
        const actual = pipeline.pasos.find((p) => p.estado === "en curso");
        if (actual) actual.estado = "error";
        console.error("Pipeline detenido:", e.message);
    } finally {
        pipeline.en_marcha = false;
        pipeline.fin = new Date().toISOString();
    }
}

function lanzarPipeline() {
    if (pipeline.en_marcha) throw error("Ya hay un pipeline en marcha.", 409);
    ejecutarPasos(PASOS);   // sin await: sigue en segundo plano
    return { lanzado: true, pasos: PASOS.map((p) => p.titulo) };
}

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
    res.pipeline = pipeline;
    return res;
}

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
async function prediccion(persona, modelo) {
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

// Simulador "¿y si...?": cambia un hábito cada vez y vuelve a predecir.
// Son asociaciones que ha aprendido el modelo, no efectos causales.
const ESCENARIOS = [
    { id: "actividad", titulo: "Hacer actividad física", aplica: (p) => Number(p.actividad_fisica) === 0,
      cambio: { actividad_fisica: 1 } },
    { id: "tabaco", titulo: "Dejar de fumar", aplica: (p) => [1, 2].includes(Number(p.fumador)),
      cambio: { fumador: 3 } },
    { id: "vapeo", titulo: "Dejar de vapear", aplica: (p) => Number(p.vapea_actualmente) === 1,
      cambio: { vapea_actualmente: 0 } },
    { id: "imc", titulo: "IMC en rango saludable (24,9)", aplica: (p) => Number(p.imc) > 25,
      cambio: { imc: 24.9 } },
    { id: "sueno", titulo: "Dormir 7,5 horas", aplica: (p) => Number(p.horas_sueno) < 7 || Number(p.horas_sueno) > 9,
      cambio: { horas_sueno: 7.5 } },
    { id: "atracones", titulo: "Sin atracones de alcohol", aplica: (p) => Number(p.atracones_alcohol) === 1,
      cambio: { atracones_alcohol: 0 } },
    { id: "alcohol", titulo: "Máximo 7 bebidas por semana", aplica: (p) => Number(p.bebidas_semana) > 7,
      cambio: { bebidas_semana: 7 } },
    { id: "dieta", titulo: "Fruta y verdura a diario (2 + 3 raciones)",
      aplica: (p) => Number(p.fruta_dia) < 2 || Number(p.verdura_dia) < 3,
      cambio: { fruta_dia: 2, verdura_dia: 3 } },
];

async function escenarios(persona, modelo) {
    const aplicables = ESCENARIOS.filter((e) => e.aplica(persona));
    const variantes = [{ id: "actual", titulo: "Situación actual", persona }];
    aplicables.forEach((e) => variantes.push({ id: e.id, titulo: e.titulo, persona: { ...persona, ...e.cambio } }));
    if (aplicables.length > 1) {
        const todo = Object.assign({}, persona, ...aplicables.map((e) => e.cambio));
        variantes.push({ id: "todo", titulo: "Todos los cambios a la vez", persona: todo });
    }
    // Todas las variantes se transforman en una sola llamada
    const t = await llamar("preprocesado", "/transformar", { metodo: "POST", cuerpo: { personas: variantes.map((v) => v.persona) } });
    const preds = await Promise.all(t.filas.map((features) =>
        llamar("inferencia", "/predict", { metodo: "POST", cuerpo: { features, modelo } })));
    const PEOR = "Baja", MEJOR = "Alta";
    const base = preds[0].probabilidades;
    return {
        modelo: preds[0].modelo,
        nota: "Según el modelo: son asociaciones aprendidas de la encuesta, no efectos causales.",
        actual: { etiqueta: preds[0].etiqueta, probabilidades: base },
        escenarios: variantes.slice(1).map((v, i) => {
            const p = preds[i + 1].probabilidades;
            return {
                id: v.id, titulo: v.titulo, etiqueta: preds[i + 1].etiqueta, probabilidades: p,
                cambio_baja: +(p[PEOR] - base[PEOR]).toFixed(4),
                cambio_alta: +(p[MEJOR] - base[MEJOR]).toFixed(4),
            };
        }).sort((a, b) => (a.id === "todo") - (b.id === "todo") || a.cambio_baja - b.cambio_baja),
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

// Al arrancar: esperar a que respondan todos y dejar el modelo igual en todos
async function puestaEnMarcha() {
    for (let intento = 1; ; intento++) {
        const ok = await Promise.all(SERVICIOS.map((s) =>
            llamar(s, "/salud", { timeoutMs: 3000 }).then(() => true).catch(() => false)));
        if (ok.every(Boolean)) break;
        if (intento % 5 === 1) console.log("Esperando a:", SERVICIOS.filter((_, i) => !ok[i]).join(", "));
        await new Promise((r) => setTimeout(r, 3000));
    }
    const est = await estadoGeneral();
    const version = est.modelo.version_entrenada;
    let pendientes;
    if (!est.entrenamiento.modelo_listo) {
        console.log("No hay ningún modelo entrenado: lanzando el pipeline completo.");
        pendientes = PASOS;
    } else {
        pendientes = PASOS.filter((p) => ({
            preprocesado: !est.preprocesado.preprocesador_listo,
            exportar_inferencia: est.modelo.version_inferencia !== version,
            exportar_explicabilidad: est.modelo.version_explicabilidad !== version,
            global: est.explicabilidad.version_global !== version,
        })[p.id]);
        if (pendientes.length) console.log("Sincronizando:", pendientes.map((p) => p.id).join(", "));
        else console.log(`Todo sincronizado con el modelo ${version}.`);
    }
    if (pendientes.length) await ejecutarPasos(pendientes);
    return calentar();
}

module.exports = { pipeline, lanzarPipeline, estadoGeneral, prediccion, escenarios, puestaEnMarcha };

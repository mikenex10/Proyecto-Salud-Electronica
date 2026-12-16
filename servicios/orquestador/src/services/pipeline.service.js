// Pipeline de entrenamiento: preprocesado -> entrenamiento -> exportar el modelo -> SHAP global
const { llamar } = require("../clients/microservicios.client");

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

// Solo puede haber un pipeline a la vez
function comprobarQueNoHayOtro() {
    if (pipeline.en_marcha) {
        const error = new Error("Ya hay un pipeline en marcha.");
        error.status = 409;
        throw error;
    }
}

// Ejecutar los pasos uno detrás de otro, apuntando el estado de cada uno
async function ejecutarPasos(pasos) {
    comprobarQueNoHayOtro();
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

// Lanzar el pipeline completo en segundo plano
function lanzar() {
    comprobarQueNoHayOtro();
    ejecutarPasos(PASOS);   // sin await: sigue en segundo plano
    return { lanzado: true, pasos: PASOS.map((p) => p.titulo) };
}

// Consultar el progreso
function progreso() {
    return pipeline;
}

// Ejecuta solo los pasos que hacen falta para que todos tengan la última versión del modelo
async function sincronizar(est) {
    const version = est.modelo.version_entrenada;
    let pendientes;
    if (!est.entrenamiento.modelo_listo) {
        console.log("No hay ningún modelo entrenado: lanzando el pipeline completo.");
        pendientes = PASOS;
    } else {
        const falta = {
            preprocesado: !est.preprocesado.preprocesador_listo,
            exportar_inferencia: est.modelo.version_inferencia !== version,
            exportar_explicabilidad: est.modelo.version_explicabilidad !== version,
            global: est.explicabilidad.version_global !== version,
        };
        pendientes = PASOS.filter((p) => falta[p.id]);
        if (pendientes.length) console.log("Sincronizando:", pendientes.map((p) => p.id).join(", "));
        else console.log(`Todo sincronizado con el modelo ${version}.`);
    }
    if (pendientes.length) await ejecutarPasos(pendientes);
}

module.exports = { lanzar, progreso, sincronizar };

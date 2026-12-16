// Los modelos no se entrenan aquí: se descargan en ONNX del servicio de Entrenamiento,
// junto con metadatos.json (orden de columnas, clases, regla de decisión y versión).
const ort = require("onnxruntime-node");
const fs = require("fs");
const path = require("path");

const MODELO_DIR = process.env.MODELO_DIR || path.join(__dirname, "../../modelo");
const URL_ENTRENAMIENTO = process.env.URL_ENTRENAMIENTO || "http://entrenamiento:8000";
const RUTA_METADATOS = path.join(MODELO_DIR, "metadatos.json");

let metadatos = null;
let sesiones = {};      // nombre del modelo -> sesión de ONNX Runtime

function error(mensaje, status) {
    const e = new Error(mensaje);
    e.status = status;
    return e;
}

async function cargarModelos() {
    if (!fs.existsSync(RUTA_METADATOS)) return false;
    const meta = JSON.parse(fs.readFileSync(RUTA_METADATOS, "utf8"));
    const nuevas = {};
    for (const [nombre, info] of Object.entries(meta.modelos)) {
        nuevas[nombre] = await ort.InferenceSession.create(path.join(MODELO_DIR, info.archivo));
    }
    metadatos = meta;
    sesiones = nuevas;
    console.log(`Modelos ONNX cargados (versión ${meta.version}): ${Object.keys(nuevas).join(", ")}`);
    return true;
}

async function descargar(url, destino) {
    const r = await fetch(url);
    if (!r.ok) {
        throw error(`No se pudo descargar ${url} (HTTP ${r.status})`, 502);
    }
    const datos = Buffer.from(await r.arrayBuffer());
    fs.writeFileSync(destino + ".tmp", datos);
    fs.renameSync(destino + ".tmp", destino);
    return datos.length;
}

async function importarModelos() {
    fs.mkdirSync(MODELO_DIR, { recursive: true });
    const r = await fetch(`${URL_ENTRENAMIENTO}/modelo/metadatos`);
    if (!r.ok) {
        throw error("El servicio de entrenamiento aún no tiene ningún modelo.", 503);
    }
    const meta = await r.json();
    let bytes = 0;
    for (const [nombre, info] of Object.entries(meta.modelos)) {
        const url = `${URL_ENTRENAMIENTO}/modelo/exportar?formato=onnx&modelo=${encodeURIComponent(nombre)}`;
        bytes += await descargar(url, path.join(MODELO_DIR, info.archivo));
    }
    fs.writeFileSync(RUTA_METADATOS, JSON.stringify(meta, null, 2));
    await cargarModelos();
    return { importado: true, version_modelo: meta.version, elegido: meta.elegido, mb: +(bytes / 1e6).toFixed(1) };
}

function estado() {
    return {
        modelo_listo: metadatos !== null,
        version_modelo: metadatos ? metadatos.version : null,
        elegido: metadatos ? metadatos.elegido : null,
        disponibles: Object.keys(sesiones),
    };
}

function exigirModelo() {
    if (!metadatos) throw error("Todavía no hay modelo: ejecuta POST /modelo/importar.", 503);
}

function getFeatures() {
    exigirModelo();
    return metadatos.columnas;
}

// features: los 58 valores que devuelve el preprocesado, en el orden de metadatos.columnas
async function predict(features, nombreModelo) {
    exigirModelo();

    const n = metadatos.columnas.length;
    if (!Array.isArray(features) || features.length !== n ||
        !features.every((v) => typeof v === "number" && Number.isFinite(v))) {
        throw error(`Se esperan ${n} valores numéricos, en el orden de GET /features`, 400);
    }
    const nombre = nombreModelo || metadatos.elegido;
    if (!sesiones[nombre]) {
        throw error(`Modelo desconocido: ${nombre}. Disponibles: ${Object.keys(sesiones).join(", ")}`, 400);
    }

    const tensor = new ort.Tensor("float32", Float32Array.from(features), [1, n]);
    const resultado = await sesiones[nombre].run({ features: tensor });
    const P = Array.from(resultado.probabilities.data);

    // Regla elegida en validación: argmax normal o dividiendo por la frecuencia de cada clase
    const regla = metadatos.modelos[nombre].regla;
    const puntuacion = regla === "priors" ? P.map((p, i) => p / metadatos.priors[i]) : P;
    const clase = puntuacion.indexOf(Math.max(...puntuacion));

    const probabilidades = {};
    P.forEach((p, i) => { probabilidades[metadatos.clases[String(i)]] = +p.toFixed(4); });
    return {
        modelo: nombre,
        regla,
        version_modelo: metadatos.version,
        clase,
        etiqueta: metadatos.clases[String(clase)],
        probabilidades,
    };
}

module.exports = { cargarModelos, importarModelos, estado, getFeatures, predict };

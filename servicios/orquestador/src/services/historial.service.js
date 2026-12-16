// Historial de predicciones en MongoDB. Si la base de datos no está, se predice igual pero sin guardar.
const { MongoClient, ObjectId } = require("mongodb");
const { error } = require("./clientes.service");

const MONGO_URI = process.env.MONGO_URI || "";
let cliente = null;
let coleccion = null;
let ultimoError = null;
let ultimoFallo = 0;
const ESPERA_REINTENTO_MS = 10000;   // si MongoDB está caído, no esperar 2 s en cada petición

function desconectar(e) {
    ultimoError = e.message;
    ultimoFallo = Date.now();
    coleccion = null;
    if (cliente) cliente.close().catch(() => {});
    cliente = null;
}

async function conectar() {
    if (coleccion) return coleccion;
    if (Date.now() - ultimoFallo < ESPERA_REINTENTO_MS) return null;
    if (!MONGO_URI) {
        ultimoError = "MONGO_URI no configurada";
        return null;
    }
    try {
        cliente = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 2000 });
        await cliente.connect();
        coleccion = cliente.db().collection("predicciones");
        ultimoError = null;
        console.log("Conectado a MongoDB");
        return coleccion;
    } catch (e) {
        desconectar(e);
        return null;
    }
}

// Devuelve { ok, error } en vez de lanzar: no guardar no debe romper la predicción
async function guardar(registro) {
    try {
        const col = await conectar();
        if (!col) return { ok: false, error: ultimoError || "MongoDB no disponible" };
        await col.insertOne({ fecha: new Date(), ...registro }, { maxTimeMS: 1500 });
        return { ok: true };
    } catch (e) {
        desconectar(e);
        console.error("No se pudo guardar en MongoDB:", e.message);
        return { ok: false, error: e.message };
    }
}

// De la más reciente a la más antigua
async function listar(limite = 20, pagina = 1) {
    const col = await conectar();
    if (!col) return { disponible: false, error: ultimoError, predicciones: [] };
    limite = Math.min(Math.max(limite, 1), 200);
    const total = await col.countDocuments();
    const paginas = Math.max(1, Math.ceil(total / limite));
    pagina = Math.min(Math.max(pagina, 1), paginas);
    const docs = await col.find({}).sort({ fecha: -1 }).skip((pagina - 1) * limite).limit(limite).toArray();
    const predicciones = docs.map(({ _id, ...resto }) => ({ id: _id.toString(), ...resto }));
    return { disponible: true, total, pagina, paginas, por_pagina: limite, predicciones };
}

async function borrar(id) {
    const col = await conectar();
    if (!col) throw error("MongoDB no está disponible.", 503);
    if (!ObjectId.isValid(id)) throw error("Id no válido.", 400);
    const r = await col.deleteOne({ _id: new ObjectId(id) });
    if (!r.deletedCount) throw error("Esa predicción no existe.", 404);
    return { borrado: true, id };
}

async function estado() {
    const col = await conectar();
    return { ok: !!col, error: col ? null : ultimoError };
}

module.exports = { guardar, listar, borrar, estado };

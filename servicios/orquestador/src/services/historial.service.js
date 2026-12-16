// Historial de predicciones guardado en MongoDB
const { ObjectId } = require("mongodb");
const db = require("../db");

// Guardar una predicción. Devuelve { ok, error } en vez de lanzar: no guardar no debe romper la predicción
async function guardar(registro) {
    try {
        const col = await db.obtenerColeccion();
        if (!col) return { ok: false, error: db.getUltimoError() || "MongoDB no disponible" };
        await col.insertOne({ fecha: new Date(), ...registro }, { maxTimeMS: 1500 });
        return { ok: true };
    } catch (e) {
        db.desconectar(e);
        console.error("No se pudo guardar en MongoDB:", e.message);
        return { ok: false, error: e.message };
    }
}

// Listar las predicciones por páginas, de la más reciente a la más antigua
async function listar(limite = 20, pagina = 1) {
    const col = await db.obtenerColeccion();
    if (!col) return { disponible: false, error: db.getUltimoError(), predicciones: [] };

    limite = Math.min(Math.max(limite, 1), 200);
    const total = await col.countDocuments();
    const paginas = Math.max(1, Math.ceil(total / limite));
    pagina = Math.min(Math.max(pagina, 1), paginas);

    const docs = await col.find({}).sort({ fecha: -1 }).skip((pagina - 1) * limite).limit(limite).toArray();
    const predicciones = docs.map(({ _id, ...resto }) => ({ id: _id.toString(), ...resto }));
    return { disponible: true, total, pagina, paginas, por_pagina: limite, predicciones };
}

// Borrar una predicción por su id
async function borrar(id) {
    const col = await db.obtenerColeccion();
    if (!col) {
        const error = new Error("MongoDB no está disponible.");
        error.status = 503;
        throw error;
    }
    if (!ObjectId.isValid(id)) {
        const error = new Error("Id no válido.");
        error.status = 400;
        throw error;
    }
    const r = await col.deleteOne({ _id: new ObjectId(id) });
    if (!r.deletedCount) {
        const error = new Error("Esa predicción no existe.");
        error.status = 404;
        throw error;
    }
    return { borrado: true, id };
}

// Comprobar si MongoDB responde
async function estado() {
    const col = await db.obtenerColeccion();
    return { ok: !!col, error: col ? null : db.getUltimoError() };
}

module.exports = { guardar, listar, borrar, estado };

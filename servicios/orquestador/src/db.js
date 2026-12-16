// Conexión a MongoDB. Si la base de datos no está disponible, el orquestador sigue funcionando
const { MongoClient } = require("mongodb");
const { MONGO_URI } = require("./config");

const ESPERA_REINTENTO_MS = 10000;   // si MongoDB está caído, no esperar 2 s en cada petición

let cliente = null;
let coleccion = null;
let ultimoError = null;
let ultimoFallo = 0;

// Obtener la colección de predicciones (o null si no hay conexión)
async function obtenerColeccion() {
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

// Cerrar la conexión tras un fallo
function desconectar(e) {
    ultimoError = e.message;
    ultimoFallo = Date.now();
    coleccion = null;
    if (cliente) cliente.close().catch(() => {});
    cliente = null;
}

function getUltimoError() {
    return ultimoError;
}

module.exports = { obtenerColeccion, desconectar, getUltimoError };

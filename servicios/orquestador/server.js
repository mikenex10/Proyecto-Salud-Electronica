require("dotenv").config();
const app = require("./src/app");
const { PORT } = require("./src/config");
const estadoService = require("./src/services/estado.service");
const pipelineService = require("./src/services/pipeline.service");
const prediccionService = require("./src/services/prediccion.service");

// Dejar el sistema listo: esperar a los demás servicios, sincronizar el modelo y hacer una predicción de prueba
async function puestaEnMarcha() {
    await estadoService.esperarServicios();
    await pipelineService.sincronizar(await estadoService.estadoGeneral());
    await prediccionService.calentar();
}

async function iniciar() {
    // Arrancar servidor HTTP
    app.listen(PORT, () => {
        console.log(`Orquestador en http://localhost:${PORT}`);
    });

    // La puesta en marcha va en segundo plano: el orquestador responde a /salud mientras tanto
    puestaEnMarcha().catch((e) => console.error("Puesta en marcha:", e.message));
}

iniciar().catch((error) => {
    console.error("Error al iniciar el servidor:", error);
    process.exit(1);
});

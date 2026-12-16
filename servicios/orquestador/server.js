require("dotenv").config();
const app = require("./src/app");
const estadoService = require("./src/services/estado.service");
const pipelineService = require("./src/services/pipeline.service");
const prediccionService = require("./src/services/prediccion.service");

const PORT = process.env.PORT || 8000;

// Al arrancar: esperar a los demás servicios, dejar el mismo modelo en todos y hacer una predicción de prueba
async function puestaEnMarcha() {
    await estadoService.esperarServicios();
    await pipelineService.sincronizar(await estadoService.estadoGeneral());
    await prediccionService.calentar();
}

app.listen(PORT, () => {
    console.log(`Orquestador en http://localhost:${PORT}`);
    puestaEnMarcha().catch((e) => console.error("Puesta en marcha:", e.message));
});

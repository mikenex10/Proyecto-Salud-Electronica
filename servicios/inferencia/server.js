require("dotenv").config();
const app = require("./src/app");
const predictionService = require("./src/services/prediction.service");

const PORT = process.env.PORT || 8000;

async function iniciar() {
    // Cargar los modelos antes de aceptar peticiones. Si aún no hay ninguno, arranca igual:
    // el orquestador le pedirá que lo importe de Entrenamiento.
    if (!(await predictionService.cargarModelos())) {
        console.log("Sin modelo todavía: esperando a que el orquestador ordene importarlo.");
    }
    // Arrancar servidor HTTP
    app.listen(PORT, () => {
        console.log(`Inferencia en http://localhost:${PORT}`);
    });
}

iniciar().catch((error) => {
    console.error("Error al iniciar el servidor:", error);
    process.exit(1);
});

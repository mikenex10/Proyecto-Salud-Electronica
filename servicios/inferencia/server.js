require("dotenv").config();
const app = require("./src/app");
const predictionService = require("./src/services/prediction.service");

const PORT = process.env.PORT || 8000;

async function iniciar() {
    // Si aún no hay modelo, arranca igual: el orquestador le pedirá que lo importe
    if (!(await predictionService.cargarModelos())) {
        console.log("Sin modelo todavía: esperando a que el orquestador ordene importarlo.");
    }
    app.listen(PORT, () => {
        console.log(`Inferencia en http://localhost:${PORT}`);
    });
}

iniciar().catch((error) => {
    console.error("Error al iniciar el servidor:", error);
    process.exit(1);
});

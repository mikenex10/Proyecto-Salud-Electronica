require("dotenv").config();
const app = require("./src/app");
const orquestacion = require("./src/services/orquestacion.service");

const PORT = process.env.PORT || 8000;

app.listen(PORT, () => {
    console.log(`Orquestador en http://localhost:${PORT}`);
    orquestacion.puestaEnMarcha().catch((e) => console.error("Puesta en marcha:", e.message));
});

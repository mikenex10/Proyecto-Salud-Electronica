const express = require("express");
const swaggerUi = require("swagger-ui-express");
const openapi = require("./docs/openapi");
const prediccionRoutes = require("./routes/prediccion.routes");
const historialRoutes = require("./routes/historial.routes");
const modeloRoutes = require("./routes/modelo.routes");
const sistemaRoutes = require("./routes/sistema.routes");
const manejarError = require("./middlewares/error");

const app = express();

// Middleware para interpretar peticiones JSON
app.use(express.json());

// Registrar rutas
app.use("/", prediccionRoutes);
app.use("/", historialRoutes);
app.use("/", modeloRoutes);
app.use("/", sistemaRoutes);

// Documentación de la API (Swagger)
app.get("/openapi.json", (req, res) => res.json(openapi));
app.use("/docs", swaggerUi.serve, swaggerUi.setup(openapi));

// Gestión de errores (siempre al final)
app.use(manejarError);

module.exports = app;

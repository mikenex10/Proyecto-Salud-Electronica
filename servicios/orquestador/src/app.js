const express = require("express");
const swaggerUi = require("swagger-ui-express");
const openapi = require("./docs/openapi");
const routes = require("./routes/orquestador.routes");

const app = express();
app.use(express.json());
app.use("/", routes);

// Swagger
app.get("/openapi.json", (req, res) => res.json(openapi));
app.use("/docs", swaggerUi.serve, swaggerUi.setup(openapi));

module.exports = app;

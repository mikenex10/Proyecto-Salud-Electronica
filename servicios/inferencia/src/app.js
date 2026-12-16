const express = require("express");
const swaggerUi = require("swagger-ui-express");
const openapi = require("./docs/openapi");
const predictionRoutes = require("./routes/prediction.routes");

const app = express();
app.use(express.json());
app.use("/", predictionRoutes);

// Swagger
app.get("/openapi.json", (req, res) => res.json(openapi));
app.use("/docs", swaggerUi.serve, swaggerUi.setup(openapi));

module.exports = app;

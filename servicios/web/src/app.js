const express = require("express");
const path = require("path");
const apiRoutes = require("./routes/api.routes");
const { salud } = require("./controllers/api.controller");

const app = express();

// Middleware para interpretar peticiones JSON
app.use(express.json());

// Registrar rutas
app.get("/salud", salud);
app.use("/api", apiRoutes);                                          // BFF hacia el orquestador
app.use(express.static(path.join(__dirname, "..", "public")));      // interfaz (HTML, CSS y JS)

module.exports = app;

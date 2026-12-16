const express = require("express");
const path = require("path");
const apiRoutes = require("./routes/api.routes");

const app = express();
app.use(express.json());

app.get("/salud", (req, res) => res.json({ servicio: "web", ok: true, tecnologia: "Node.js (BFF)" }));
app.use("/api", apiRoutes);                                          // pasarela hacia el orquestador
app.use(express.static(path.join(__dirname, "..", "public")));      // interfaz (HTML + JS)

module.exports = app;

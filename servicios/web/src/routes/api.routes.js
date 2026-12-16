// BFF: el navegador solo habla con la web, que reenvía /api/... al orquestador.
// Así no hay problemas de CORS ni se exponen las direcciones internas.
const express = require("express");

const ORQUESTADOR = process.env.URL_ORQUESTADOR || "http://orquestador:8000";
const router = express.Router();

router.use(async (req, res) => {
    try {
        const r = await fetch(ORQUESTADOR + req.url, {
            method: req.method,
            headers: { "Content-Type": "application/json" },
            body: ["GET", "HEAD"].includes(req.method) ? undefined : JSON.stringify(req.body || {}),
            signal: AbortSignal.timeout(30 * 60000),
        });
        res.status(r.status).type("application/json").send(await r.text());
    } catch (e) {
        res.status(503).json({ detail: `El orquestador no responde (${e.name}).` });
    }
});

module.exports = router;

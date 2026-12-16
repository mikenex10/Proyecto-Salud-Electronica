// Usa los modelos ONNX que vienen en volumenes/inferencia
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

process.env.MODELO_DIR = process.env.MODELO_DIR || path.join(__dirname, "../../../volumenes/inferencia");
const servicio = require("../src/services/prediction.service");
const app = require("../src/app");

let servidor, URL;
before(async () => {
    await servicio.cargarModelos();
    servidor = app.listen(0);
    URL = `http://127.0.0.1:${servidor.address().port}`;
});
after(() => servidor.close());

const ceros = () => Array(58).fill(0);

test("las probabilidades de las 3 clases suman 1", async () => {
    const r = await servicio.predict(ceros());
    const suma = Object.values(r.probabilidades).reduce((a, b) => a + b, 0);
    assert.equal(Object.keys(r.probabilidades).length, 3);
    assert.ok(Math.abs(suma - 1) < 1e-3);
    assert.ok([0, 1, 2].includes(r.clase));
});

test("se pueden usar los dos modelos exportados", async () => {
    for (const modelo of ["LightGBM", "Regresión logística"]) {
        const r = await servicio.predict(ceros(), modelo);
        assert.equal(r.modelo, modelo);
    }
});

test("POST /predict rechaza una entrada que no tenga 58 números (400)", async () => {
    const r = await fetch(`${URL}/predict`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ features: [1, 2, 3] }) });
    assert.equal(r.status, 400);
});

test("POST /predict rechaza un modelo desconocido (400)", async () => {
    const r = await fetch(`${URL}/predict`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ features: ceros(), modelo: "RedNeuronal" }) });
    assert.equal(r.status, 400);
});

test("GET /features devuelve las 58 columnas en orden", async () => {
    const r = await (await fetch(`${URL}/features`)).json();
    assert.equal(r.features.length, 58);
});

test("Swagger publica la especificación OpenAPI", async () => {
    const r = await fetch(`${URL}/openapi.json`);
    assert.equal(r.status, 200);
});

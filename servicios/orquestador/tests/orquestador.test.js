// Sin los demás servicios: validación de la entrada y errores cuando están caídos
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

// Direcciones que no responden: simulan que los demás microservicios están caídos
for (const s of ["PREPROCESADO", "ENTRENAMIENTO", "INFERENCIA", "EXPLICABILIDAD"]) process.env[`URL_${s}`] = "http://127.0.0.1:9";
process.env.MONGO_URI = "";
const app = require("../src/app");

let servidor, URL;
before(() => { servidor = app.listen(0); URL = `http://127.0.0.1:${servidor.address().port}`; });
after(() => servidor.close());

const post = (ruta, cuerpo) => fetch(URL + ruta, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });

test("GET /salud responde aunque los demás servicios estén caídos", async () => {
    assert.equal((await fetch(`${URL}/salud`)).status, 200);
});

test("POST /prediccion sin persona devuelve 400", async () => {
    assert.equal((await post("/prediccion", {})).status, 400);
});

test("POST /escenarios sin persona devuelve 400", async () => {
    assert.equal((await post("/escenarios", {})).status, 400);
});

test("si el preprocesado no responde, el error es un 503 legible", async () => {
    const r = await post("/prediccion", { persona: { edad: 40 } });
    assert.equal(r.status, 503);
    assert.match((await r.json()).detail, /preprocesado/);
});

test("GET /estado marca los servicios caídos sin fallar", async () => {
    const r = await (await fetch(`${URL}/estado`)).json();
    assert.equal(r.inferencia.ok, false);
    assert.equal(r.mongodb.ok, false);
    assert.equal(r.modelo.sincronizado, false);
});

test("DELETE /historial/:id sin MongoDB devuelve 503 legible", async () => {
    const r = await fetch(`${URL}/historial/0123456789abcdef01234567`, { method: "DELETE" });
    assert.equal(r.status, 503);
    assert.match((await r.json()).detail, /MongoDB/);
});

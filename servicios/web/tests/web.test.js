const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

process.env.URL_ORQUESTADOR = "http://127.0.0.1:9";   // orquestador caído
const app = require("../src/app");

let servidor, URL;
before(() => { servidor = app.listen(0); URL = `http://127.0.0.1:${servidor.address().port}`; });
after(() => servidor.close());

test("GET /salud", async () => assert.equal((await fetch(`${URL}/salud`)).status, 200));

test("sirve la interfaz con su CSS y su JS", async () => {
    for (const ruta of ["/", "/css/estilos.css", "/js/main.js", "/js/prediccion.js"]) assert.equal((await fetch(URL + ruta)).status, 200, ruta);
});

test("si el orquestador no responde, /api devuelve un error 5xx (no se cuelga)", async () => {
    const r = await fetch(`${URL}/api/estado`);
    assert.ok(r.status >= 500);
});

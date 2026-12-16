import { $, fmt, api } from "./util.js";
import { invalidarModelo } from "./modelo.js";

// Pestaña Arquitectura: estado de cada servicio y pipeline
const SERVICIOS = [
  ["web", "Web", "node", "Interfaz y BFF.", 8000, false],
  ["orquestador", "Orquestador", "node", "Coordina el pipeline y las predicciones.", 8001, true],
  ["preprocesado", "Preprocesado", "py", "Limpia y transforma los datos.", 8002, true],
  ["entrenamiento", "Entrenamiento", "py", "Entrena y exporta el modelo.", 8003, true],
  ["inferencia", "Inferencia", "node", "Ejecuta el modelo ONNX.", 8004, true],
  ["explicabilidad", "Explicabilidad", "py", "Explica las predicciones con SHAP.", 8005, true],
  ["mongodb", "MongoDB", "db", "Guarda el historial.", 27018, false],
];
const TEC = { node: "Node.js", py: "Python", db: "Base de datos" };
async function cargarEstado() {
  let est = {};
  try { est = await api("/api/estado"); } catch { /* se pintan como caídos */ }
  est.web = { ok: true };
  $("#servicios").innerHTML = SERVICIOS.map(([id, nombre, tec, desc, puerto, swagger]) => {
    const s = est[id] || {};
    const trabajando = s.ajustando || s.entrenando;
    const cls = s.ok ? (trabajando ? "trabajando" : "ok") : "mal";
    const extra = trabajando ? "Trabajando..." : s.ok ? "En marcha" : (s.error || "Sin respuesta");
    return `<div class="serv"><h4><span class="punto ${cls}"></span>${nombre}</h4>
      <p><span class="chip ${tec}">${TEC[tec]}</span></p><p>${desc}</p>
      <p class="serv-estado"><code>:${puerto}</code><span>${extra}</span></p>${swagger ? `<a href="http://localhost:${puerto}/docs" target="_blank" rel="noopener">Swagger</a>` : ""}</div>`;
  }).join("");
  const m = est.modelo || {};
  $("#sync").innerHTML = m.version_entrenada ? `<div class="sync ${m.sincronizado ? "ok-msg" : "aviso"}">
    ${m.sincronizado ? "Entrenamiento, Inferencia y Explicabilidad usan la misma versión del modelo."
      : "Entrenamiento, Inferencia y Explicabilidad no usan la misma versión del modelo: ejecuta el pipeline para sincronizarlos."}</div>` : "";
  pintarPipeline(est.pipeline);
}

function pintarPipeline(p) {
  if (!p) return;
  const icono = { "pendiente": "○", "en curso": "◔", "hecho": "✓", "error": "✗" };
  $("#pasos").innerHTML = (p.pasos || []).map((x) => `<li><b>${icono[x.estado] || ""}</b> ${x.titulo}
    <span class="t">${x.estado}${x.segundos != null ? ` (${fmt(x.segundos, 1)} s)` : ""}</span></li>`).join("");
  $("#estado-reentreno").textContent = p.en_marcha ? "En curso..." : p.error ? `Error: ${p.error}` : p.fin ? `Última ejecución: ${new Date(p.fin).toLocaleString("es-ES")}` : "";
  if (p.en_marcha) { invalidarModelo(); setTimeout(cargarEstado, 3000); }
}

// El pipeline tarda unos minutos: hay que pulsar dos veces para lanzarlo
$("#btn-reentrenar").onclick = async () => {
  const b = $("#btn-reentrenar");
  const restaurar = () => { delete b.dataset.confirmar; b.textContent = "Ejecutar el pipeline completo"; };
  if (!b.dataset.confirmar) {
    b.dataset.confirmar = "1";
    b.textContent = "¿Seguro? Tarda unos minutos. Pulsa otra vez";
    setTimeout(restaurar, 5000);
    return;
  }
  restaurar();
  try { await api("/api/pipeline", { method: "POST" }); setTimeout(cargarEstado, 500); }
  catch (e) { $("#estado-reentreno").textContent = e.message; }
};

export { cargarEstado };

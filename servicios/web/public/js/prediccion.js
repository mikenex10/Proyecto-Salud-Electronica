import { COLORES, RESPUESTAS, $, pct, fv, post } from "./util.js";
import { esquema, leerPersona, validarFormulario } from "./formulario.js";
import { cargarEscenarios } from "./escenarios.js";

// Predicción, explicación SHAP y ventana de detalles
let ultima = null;        // explicación de la última predicción
let claseVista = null;    // clase que se muestra en "¿Por qué?"

async function predecir() {
  const btn = $("#btn-predecir");
  $("#error-pred").innerHTML = "";
  if (!validarFormulario()) return;
  btn.disabled = true;
  const persona = leerPersona();
  try {
    const r = await post("/api/prediccion", { persona });   // sin "modelo": usa el elegido al entrenar
    const pred = r.prediccion;
    ultima = r.explicacion; claseVista = pred.etiqueta;
    pintarResultado(pred, r);
    pintarExplicacion();
    cargarEscenarios(persona);
  } catch (e) {
    $("#error-pred").innerHTML = `<div class="aviso">${e.message}</div>`;
  } finally { btn.disabled = false; }
}

function pintarResultado(pred, r) {
  const clases = Object.values(esquema.clases);
  const k = clases.indexOf(pred.etiqueta);
  const avisos = (r.avisos || []).map((a) => `<div class="aviso suave">${a}</div>`).join("");
  const fallo = (r.traza?.pasos || []).some((p) => !p.ok);
  $("#resultado").innerHTML = `
    <div class="resultado-clase" style="background:${COLORES[k]}; ${k === 1 ? "color:var(--ink)" : ""}">
      <small>Salud autopercibida</small>
      <strong>${pred.etiqueta}</strong>
      <div class="resultado-pie"><span>${pct(pred.probabilidades[pred.etiqueta], 0)} de probabilidad</span></div>
    </div>
    ${clases.map((c, i) => `
      <div class="barra"><span>${c} <small class="resp">${RESPUESTAS[c] || ""}</small></span>
        <div class="pista"><div class="relleno" style="width:${100 * pred.probabilidades[c]}%; background:${COLORES[i]}"></div></div>
        <span class="num">${pct(pred.probabilidades[c], 0)}</span></div>`).join("")}
    ${avisos}
    <div class="acciones-res">
      <button class="sec" data-panel="explicacion">¿Por qué?</button>
      <button class="sec" data-panel="escenarios">¿Y si...?</button>
      <button class="sec" data-panel="tecnico">Detalles técnicos${fallo ? ' <span class="punto-fallo" title="Algún servicio ha fallado"></span>' : ""}</button>
    </div>`;
  $("#resultado").querySelectorAll(".acciones-res button").forEach((b) => b.onclick = () => abrirDetalles(b.dataset.panel));
  $("#tecnico").innerHTML = `<h2>Detalles técnicos</h2>
    <p class="ayuda">Modelo <b>${pred.modelo}</b>, exportado a ONNX y ejecutado en Node.js${pred.regla === "priors" ? ", con la decisión corregida por la frecuencia de cada clase" : ""}. Versión del ${fv(pred.version_modelo)}${r.guardado ? ". Guardado en el historial" : ""}.</p>
    ${htmlTraza(r.traza)}`;
}

// Ventana de detalles
function abrirDetalles(panel) {
  const dlg = $("#dlg-detalles");
  dlg.querySelectorAll(".dlg-pestanas button").forEach((b) => b.classList.toggle("activo", b.dataset.panel === panel));
  dlg.querySelectorAll(".panel").forEach((p) => p.classList.toggle("visible", p.id === panel));
  if (!dlg.open) dlg.showModal();
}
(() => {
  const dlg = document.getElementById("dlg-detalles");
  dlg.querySelectorAll(".dlg-pestanas button").forEach((b) => b.onclick = () => abrirDetalles(b.dataset.panel));
  dlg.querySelector(".dlg-cerrar").onclick = () => dlg.close();
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });   // clic fuera
})();

// Traza de la petición como línea de tiempo
const NOMBRE_SERV = { preprocesado: "Preprocesado", inferencia: "Inferencia", explicabilidad: "Explicabilidad", mongodb: "MongoDB" };
function htmlTraza(traza) {
  if (!traza) return "";
  const total = Math.max(traza.total_ms, 1);
  const filas = traza.pasos.map((p) => {
    const x = (100 * p.inicio_ms / total).toFixed(2);
    const w = Math.max(100 * (p.fin_ms - p.inicio_ms) / total, 0.8).toFixed(2);
    const dur = p.fin_ms - p.inicio_ms;
    return `<div class="traza-fila${p.ok ? "" : " fallo"}" title="${p.ok ? "" : p.error}">
      <span class="traza-nom"><span class="punto ${p.ok ? "ok" : "mal"}"></span>${NOMBRE_SERV[p.servicio] || p.servicio} <small>${p.accion}</small></span>
      <div class="traza-pista"><div class="traza-barra" style="left:${x}%; width:${w}%"></div></div>
      <span class="num">${p.ok ? dur + " ms" : "falla"}</span></div>`;
  }).join("");
  return `<h3 style="margin-top:14px">Traza de la petición</h3>
    <p class="ayuda">Cómo la ha coordinado el orquestador: primero el preprocesado; después inferencia y explicabilidad <b>a la vez</b>; por último el guardado en MongoDB.</p>
    ${filas}
    <div class="traza-total"><span>Total en el orquestador</span><b>${traza.total_ms} ms</b></div>`;
}

function pintarExplicacion() {
  const caja = $("#explicacion");
  if (!ultima) {
    caja.innerHTML = `<h2>¿Por qué? Explicación con SHAP</h2>
      <div class="aviso suave">El servicio de explicabilidad no está disponible ahora mismo. La predicción sí lo está: los microservicios fallan por separado.</div>`;
    return;
  }
  const clases = Object.keys(ultima.explicaciones);
  const e = ultima.explicaciones[claseVista];
  const k = clases.indexOf(claseVista);
  const top = e.contribuciones.slice(0, 10);
  const max = Math.max(...top.map((c) => Math.abs(c.shap)), 1e-6);
  caja.innerHTML = `
    <h2>¿Por qué? Explicación con SHAP</h2>
    <p class="ayuda">Las 10 variables que más influyen en la clase elegida. A la derecha, lo que <b>acerca</b> a esta persona a la clase; a la izquierda, lo que la <b>aleja</b>.</p>
    <div class="pestanas-clase">${clases.map((c) => `<button data-c="${c}" class="${c === claseVista ? "activo" : ""}">${c}</button>`).join("")}</div>
    <div class="leyenda-shap"><span></span><span>← aleja</span><span>acerca →</span></div>
    ${top.map((c) => {
      const w = (100 * Math.abs(c.shap) / max).toFixed(1);
      const neg = c.shap < 0;
      return `<div class="shap"><div class="nom"><b>${c.etiqueta}</b><span>${c.valor}</span></div>
        <div class="lado neg">${neg ? `<div class="b" style="width:${w}%"></div>` : ""}</div>
        <div class="lado pos">${!neg ? `<div class="b" style="width:${w}%; background:${COLORES[k]}"></div>` : ""}</div></div>`;
    }).join("")}
    <p class="ayuda" style="margin-top:10px">${ultima.nota}</p>`;
  caja.querySelectorAll(".pestanas-clase button").forEach((b) => b.onclick = () => { claseVista = b.dataset.c; pintarExplicacion(); });
}

export { predecir };

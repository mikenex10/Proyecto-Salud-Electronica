import { $, pct, api } from "./util.js";

// Pestaña Historial
const POR_PAGINA = 8;   // para que quepa sin hacer scroll
let PAGINA_HIST = 1;
async function cargarHistorial(pagina = PAGINA_HIST) {
  try {
    const h = await api(`/api/historial?limite=${POR_PAGINA}&pagina=${pagina}`);
    if (!h.disponible) {
      $("#historial-caja").innerHTML = `<h2>Historial de predicciones</h2><div class="aviso">MongoDB no está disponible: ${h.error || ""}. Las predicciones funcionan igualmente, pero no se guardan.</div>`;
      return;
    }
    PAGINA_HIST = h.pagina;
    const desde = (h.pagina - 1) * h.por_pagina + 1, hasta = desde + h.predicciones.length - 1;
    const paginador = h.paginas > 1 ? `<div class="paginador">
        <button class="sec" data-p="1" ${h.pagina === 1 ? "disabled" : ""} title="Primera">&lt;&lt;</button>
        <button class="sec" data-p="${h.pagina - 1}" ${h.pagina === 1 ? "disabled" : ""} title="Anterior">&lt;</button>
        <span><b>${h.pagina}</b> / ${h.paginas}</span>
        <button class="sec" data-p="${h.pagina + 1}" ${h.pagina === h.paginas ? "disabled" : ""} title="Siguiente">&gt;</button>
        <button class="sec" data-p="${h.paginas}" ${h.pagina === h.paginas ? "disabled" : ""} title="Última">&gt;&gt;</button>
      </div>` : "";
    $("#historial-caja").innerHTML = `<div class="hist-cabecera"><h2>Historial de predicciones</h2>
        <div class="hist-nav"><span class="ayuda">${h.total ? `${desde}-${hasta} de ${h.total.toLocaleString("es-ES")} guardadas en MongoDB` : ""}</span>${paginador}</div></div>
      ${h.predicciones.length ? `<table class="hist"><thead><tr><th>Fecha</th><th>Edad</th><th>Predicción</th><th>Probabilidades</th><th>Factores principales</th><th></th></tr></thead><tbody>
      ${h.predicciones.map((p) => `<tr><td>${new Date(p.fecha).toLocaleString("es-ES")}</td><td>${p.persona.edad ?? "-"}</td><td><b>${p.etiqueta}</b></td>
        <td>${Object.entries(p.probabilidades).map(([c, v]) => `${c}: ${pct(v, 0)}`).join("<br>")}</td>
        <td>${(p.principales_factores || []).map((f) => `${f.variable} (${f.valor})`).join("<br>") || "-"}</td>
        <td class="borrar-celda"><button class="borrar" data-id="${p.id}" title="Borrar esta predicción" aria-label="Borrar esta predicción">×</button></td></tr>`).join("")}</tbody></table>`
      : `<div class="vacio">Aún no hay predicciones. Haz una en la pestaña "Predicción".</div>`}`;
    $("#historial-caja").querySelectorAll(".paginador button").forEach((b) => b.onclick = () => cargarHistorial(Number(b.dataset.p)));
    $("#historial-caja").querySelectorAll("button.borrar").forEach((b) => b.onclick = async () => {
      if (!confirm("¿Borrar esta predicción del historial?")) return;
      b.disabled = true;
      try { await api(`/api/historial/${b.dataset.id}`, { method: "DELETE" }); cargarHistorial(PAGINA_HIST); }
      catch (e) { b.disabled = false; alert(e.message); }
    });
  } catch (e) { $("#historial-caja").innerHTML = `<div class="aviso">${e.message}</div>`; }
}

export { cargarHistorial };

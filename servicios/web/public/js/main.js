import { $ } from "./util.js";
import { cargarEsquema } from "./formulario.js";
import { predecir } from "./prediccion.js";
import { cargarModelo } from "./modelo.js";
import { cargarEstado } from "./arquitectura.js";
import { cargarHistorial } from "./historial.js";

// Pestañas
document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll("nav button").forEach((x) => x.classList.toggle("activo", x === b));
  document.querySelectorAll(".vista").forEach((v) => v.classList.toggle("activa", v.id === b.dataset.vista));
  if (b.dataset.vista === "modelo") cargarModelo();
  if (b.dataset.vista === "arquitectura") cargarEstado();
  if (b.dataset.vista === "historial") cargarHistorial(1);
}));

// Arranque
$("#btn-predecir").addEventListener("click", (e) => { e.preventDefault(); predecir(); });

(async () => {
  try {
    await cargarEsquema();
  } catch (e) {
    $("#formulario").innerHTML = `<div class="aviso">No se puede cargar el esquema: ${e.message}. ¿Está arrancado el servicio de preprocesado?</div>`;
  }
})();

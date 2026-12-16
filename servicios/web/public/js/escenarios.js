import { $, pct, post } from "./util.js";

// Simulador "¿y si...?"
async function cargarEscenarios(persona) {
  const caja = $("#escenarios");
  caja.innerHTML = `<h2>¿Y si cambiara algún hábito?</h2><div class="vacio">Calculando escenarios...</div>`;
  try {
    pintarEscenarios(await post("/api/escenarios", { persona }));
  } catch (e) {
    caja.innerHTML = `<h2>¿Y si cambiara algún hábito?</h2><div class="aviso suave">${e.message}</div>`;
  }
}

const MEJORA_MINIMA = 0.005;   // por debajo de medio punto no se cuenta como mejora
function pintarEscenarios(r) {
  const caja = $("#escenarios");
  const titulo = `<h2>¿Y si cambiara algún hábito?</h2>`;
  if (!r.escenarios.length) {
    caja.innerHTML = `${titulo}<p class="ayuda">Esta persona ya cumple todos los hábitos saludables que el simulador sabe cambiar (actividad física, tabaco, vapeo, IMC, sueño, alcohol y dieta), así que no hay nada que simular.</p>`;
    return;
  }
  // Si la probabilidad de salud Baja ya es muy pequeña, se mira cuánto sube la de Alta
  const pBaja = r.actual.probabilidades["Baja"], pAlta = r.actual.probabilidades["Alta"];
  const usarBaja = pBaja >= 0.10;
  const mejora = (e) => usarBaja ? -e.cambio_baja : e.cambio_alta;   // positivo = mejora
  const individuales = r.escenarios.filter((e) => e.id !== "todo");
  const todo = r.escenarios.find((e) => e.id === "todo");
  // Un hábito saludable nunca se presenta como perjudicial, aunque el modelo lo asocie así
  const ayudan = individuales.filter((e) => mejora(e) >= MEJORA_MINIMA).sort((a, b) => mejora(b) - mejora(a));
  const sinEfecto = individuales.filter((e) => mejora(e) < MEJORA_MINIMA);
  const medida = usarBaja ? `probabilidad de salud <b>Baja</b>: ahora ${pct(pBaja, 0)}` : `probabilidad de salud <b>Alta</b>: ahora ${pct(pAlta, 0)}`;
  const max = Math.max(...ayudan.map(mejora), todo && ayudan.length > 1 ? mejora(todo) : 0, 0.02);
  const fila = (e, clase = "") => {
    const m = mejora(e);
    const pts = (100 * m).toLocaleString("es-ES", { maximumFractionDigits: 1 });
    const cambiaClase = e.etiqueta !== r.actual.etiqueta;
    return `<div class="esc ${clase}">
      <div class="esc-nom"><b>${e.titulo}</b>${cambiaClase ? `<span class="chip-clase">pasaría a ${e.etiqueta}</span>` : ""}</div>
      <div class="esc-pista"><div class="esc-barra mejor" style="left:0; width:${(100 * m / max).toFixed(1)}%"></div></div>
      <span class="num">${usarBaja ? "-" : "+"}${pts} pts</span></div>`;
  };
  let cuerpo;
  if (ayudan.length) {
    cuerpo = `<h3>Lo que podría ayudar, según el modelo</h3>
      <p class="ayuda">Cuánto ${usarBaja ? "bajaría" : "subiría"} su ${medida}.</p>
      ${ayudan.map((e) => fila(e)).join("")}
      ${todo && ayudan.length > 1 && mejora(todo) >= MEJORA_MINIMA ? fila(todo, "todo") : ""}`;
  } else {
    cuerpo = usarBaja
      ? `<div class="aviso suave">Para esta persona, el modelo no asocia ningún cambio de hábito con una mejora clara (${medida}).</div>`
      : `<div class="aviso suave">Esta persona ya tiene un ${pct(pAlta, 0)} de probabilidad de salud Alta: con estos hábitos, el modelo no ve margen claro de mejora.</div>`;
  }
  const resto = sinEfecto.length ? `<p class="esc-resto"><b>Sin efecto claro para el modelo:</b> ${sinEfecto.map((e) => e.titulo).join(", ")}.</p>` : "";
  caja.innerHTML = `${titulo}${cuerpo}${resto}
    <p class="ayuda" style="margin-top:12px">El orquestador repite la predicción cambiando un solo hábito y dejando todo lo demás igual. Por eso un hábito puede no aparecer: si la persona ya tiene enfermedades, el modelo les atribuye a ellas la mayor parte del efecto. ${r.nota}</p>`;
}

export { cargarEscenarios };

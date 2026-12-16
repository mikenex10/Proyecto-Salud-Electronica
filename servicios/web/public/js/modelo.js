import { $, fmt, pct, api } from "./util.js";

// Pestaña Modelo: métricas, matriz de confusión y SHAP global
let modeloCargado = false;
async function cargarModelo() {
  if (modeloCargado) return;
  try {
    const m = await api("/api/metricas");
    pintarMetricas(m);
    modeloCargado = true;
  } catch (e) { $("#metricas").innerHTML = `<div class="aviso">${e.message}</div>`; }
  try { pintarGlobal(await api("/api/global")); }
  catch (e) { $("#global").innerHTML = `<div class="aviso">${e.message}</div>`; }
}

function pintarMetricas(m) {
  const el = m.modelos[m.elegido].test;
  const filas = Object.entries(m.modelos).map(([n, d]) => `
    <tr class="${n === m.elegido ? "elegido" : ""}"><td>${n}${n === m.elegido ? " ✓" : ""}</td>
      <td>${fmt(d.test.f1_macro)}</td><td>${fmt(d.test.balanced_accuracy)}</td><td>${fmt(d.test.roc_auc_ovr_macro)}</td>
      <td>${fmt(d.test.accuracy)}</td><td>${pct(d.test.error_extremo)}</td></tr>`).join("");
  const cv = m.validacion_cruzada ? `<p class="ayuda" style="margin-top:10px">Validación cruzada (5 folds, F1 macro): ${Object.entries(m.validacion_cruzada).map(([n, v]) => `${n} ${fmt(v.f1_macro.media)} ± ${fmt(v.f1_macro.desv)}`).join("; ")}</p>` : "";
  $("#metricas").className = "";
  $("#metricas").innerHTML = `
    <h2>Rendimiento en test (${m.filas.test.toLocaleString("es-ES")} personas no vistas)</h2>
    <div class="kpis">
      <div class="kpi"><b>${m.elegido}</b><span>modelo elegido en validación</span></div>
      <div class="kpi"><b>${fmt(el.f1_macro)}</b><span>F1 macro (media de las 3 clases)</span></div>
      <div class="kpi"><b>${fmt(el.balanced_accuracy)}</b><span>Balanced accuracy</span></div>
      <div class="kpi"><b>${fmt(el.roc_auc_ovr_macro)}</b><span>ROC-AUC (una clase frente al resto)</span></div>
    </div>
    <table><thead><tr><th>Modelo</th><th>F1 macro</th><th>Balanced acc.</th><th>ROC-AUC</th><th>Accuracy</th><th>Error extremo</th></tr></thead><tbody>${filas}</tbody></table>
    <p class="ayuda" style="margin-top:10px">"Error extremo": confundir salud "Alta" con "Baja", saltándose la clase del medio.</p>${cv}`;
  const clases = Object.values(m.clases);
  const cm = el.matriz_confusion;
  const maxFila = cm.map((f) => f.reduce((a, b) => a + b, 0));
  $("#matriz-caja").innerHTML = `<h2>Matriz de confusión (${m.elegido})</h2>
    <div class="matriz"><div></div>${clases.map((c) => `<div class="cab">Predice<br>${c}</div>`).join("")}
    ${cm.map((f, i) => `<div class="fila">Real:<br>${clases[i]}</div>${f.map((v, j) => {
      const p = v / maxFila[i];
      const fondo = i === j ? `rgba(31,122,109,${0.15 + 0.75 * p})` : `rgba(228,87,46,${0.08 + 0.6 * p})`;
      const color = p > 0.5 ? "#fff" : "var(--ink)";
      return `<div class="celda" style="background:${fondo}; color:${color}">${v.toLocaleString("es-ES")}<small>${pct(p, 0)} de la fila</small></div>`;
    }).join("")}`).join("")}</div>
    <p class="ayuda" style="margin-top:12px">Cada fila suma el 100 % de las personas de esa clase real. La diagonal (verde) son los aciertos.</p>`;
}

function pintarGlobal(g) {
  const opciones = ["Todas las clases", ...Object.keys(g.por_clase)];
  const pinta = (sel) => {
    const lista = (sel === "Todas las clases" ? g.total : g.por_clase[sel]).slice(0, 12);
    const max = lista[0].importancia;
    $("#global-barras").innerHTML = lista.map((v) => `
      <div class="barra" style="grid-template-columns: 200px 1fr 54px"><span>${v.etiqueta}</span>
        <div class="pista"><div class="relleno" style="width:${100 * v.importancia / max}%; background:var(--slate)"></div></div>
        <span class="num">${fmt(v.importancia, 2)}</span></div>`).join("");
  };
  $("#global").innerHTML = `<h2>Importancia global (SHAP)</h2>
    <div class="selector" style="margin-bottom:10px"><label for="sel-global" style="margin:0">Clase</label>
      <select id="sel-global">${opciones.map((o) => `<option>${o}</option>`).join("")}</select></div>
    <div id="global-barras"></div>
    <p class="ayuda" style="margin-top:10px">Importancia media según SHAP, calculada con ${g.muestra.toLocaleString("es-ES")} personas del test (${g.modelo}). Cuanto más larga la barra, más cambia la predicción esa variable.</p>`;
  $("#sel-global").onchange = (e) => pinta(e.target.value);
  pinta("Todas las clases");
}

// Al reentrenar, la próxima vez que se abra la pestaña se vuelven a pedir las métricas
function invalidarModelo() {
  modeloCargado = false;
}

export { cargarModelo, invalidarModelo };

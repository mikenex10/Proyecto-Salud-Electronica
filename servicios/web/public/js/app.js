const COLORES = ["var(--c0)", "var(--c1)", "var(--c2)"];
// Qué respuestas de la encuesta agrupa cada clase
const RESPUESTAS = { Alta: "excelente o muy buena", Media: "buena", Baja: "regular o mala" };
let ESQUEMA = null, ULTIMA = null, CLASE_VISTA = null;

const $ = (s) => document.querySelector(s);
const fmt = (x, d = 3) => Number(x).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (x, d = 1) => fmt(100 * x, d) + " %";
const fv = (iso) => iso ? new Date(iso).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" }) : "-";

async function api(ruta, opciones = {}) {
  const r = await fetch(ruta, opciones);
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(datos.detail || `Error ${r.status}`);
  return datos;
}
const post = (ruta, cuerpo) => api(ruta, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });

// Pestañas
document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll("nav button").forEach((x) => x.classList.toggle("activo", x === b));
  document.querySelectorAll(".vista").forEach((v) => v.classList.toggle("activa", v.id === b.dataset.vista));
  if (b.dataset.vista === "modelo") cargarModelo();
  if (b.dataset.vista === "arquitectura") cargarEstado();
  if (b.dataset.vista === "historial") cargarHistorial(1);
}));

// Formulario (se construye con el esquema que publica el preprocesado)
const EJEMPLOS = {
  "Joven activa": { edad: 28, mujer: 1, educacion: 6, ingresos: 8, empleo: 1, estado_civil: 5, horas_sueno: 8, actividad_fisica: 1, fumador: 4, bebidas_semana: 2, fruta_dia: 2, verdura_dia: 3, imc: 22.5, ultimo_chequeo: 1 },
  "Fumador con enfermedades": { edad: 63, mujer: 0, educacion: 4, ingresos: 3, empleo: 8, estado_civil: 2, horas_sueno: 5, actividad_fisica: 0, fumador: 1, bebidas_semana: 10, fruta_dia: 0.5, verdura_dia: 1, imc: 33, hipertension: 1, diabetes: 1, epoc: 1, depresion: 1, dificultad_caminar: 1, no_medico_coste: 1 },
  "Perfil medio": {},
};

function crearFormulario() {
  const form = $("#formulario");
  const grupos = {};
  ESQUEMA.variables.forEach((v) => (grupos[v.grupo] ??= []).push(v));
  Object.entries(grupos).forEach(([grupo, vars], i) => {
    const d = document.createElement("details");
    if (i === 0) d.open = true;
    d.innerHTML = `<summary>${grupo}</summary><div class="campos"></div>`;
    // Al abrir un grupo se cierra el que estaba abierto
    d.querySelector("summary").addEventListener("click", (e) => {
      e.preventDefault();
      if (d.open) plegar(d); else abrirGrupo(d);
    });
    const caja = d.querySelector(".campos");
    vars.forEach((v) => {
      const div = document.createElement("div");
      let control;
      if (v.tipo === "numerica") {
        control = `<input type="number" id="f-${v.nombre}" min="${v.min}" max="${v.max}" step="${v.paso}" value="${v.defecto}">`;
      } else {
        const ops = Object.entries(v.opciones).map(([k, t]) => `<option value="${k}">${t}</option>`).join("");
        const vacio = v.permite_vacio ? `<option value="">Prefiere no contestar</option>` : "";
        control = `<select id="f-${v.nombre}">${ops}${vacio}</select>`;
      }
      div.innerHTML = `<label for="f-${v.nombre}" title="${v.ayuda || ""}">${v.etiqueta}</label>${control}`;
      caja.appendChild(div);
      if (v.tipo !== "numerica") div.querySelector("select").value = String(v.defecto);
    });
    form.appendChild(d);
  });
  Object.keys(EJEMPLOS).forEach((nombre) => {
    const b = document.createElement("button");
    b.className = "sec"; b.textContent = nombre; b.type = "button";
    b.onclick = () => rellenar(EJEMPLOS[nombre]);
    $("#ejemplos").appendChild(b);
  });
}

function rellenar(valores) {
  ESQUEMA.variables.forEach((v) => {
    const el = $(`#f-${v.nombre}`);
    el.value = String(valores[v.nombre] ?? v.defecto);
  });
}

function leerPersona() {
  const p = {};
  ESQUEMA.variables.forEach((v) => {
    const x = $(`#f-${v.nombre}`).value;
    p[v.nombre] = x === "" ? null : Number(x);
  });
  return p;
}

// Acordeón del formulario
const SIN_ANIMACION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const DURACION = 260;
function animarAltura(d, abrir) {
  const caja = d.querySelector(".campos");
  if (d._anim) d._anim.cancel();
  if (abrir) d.open = true;
  const alto = caja.scrollHeight;
  if (SIN_ANIMACION) { d.open = abrir; return; }
  caja.style.overflow = "hidden";
  d._anim = caja.animate(
    [{ height: abrir ? "0px" : `${alto}px`, opacity: abrir ? 0 : 1 }, { height: abrir ? `${alto}px` : "0px", opacity: abrir ? 1 : 0 }],
    { duration: DURACION, easing: "cubic-bezier(.4, 0, .2, 1)" });
  d._anim.onfinish = () => { d.open = abrir; caja.style.overflow = ""; d._anim = null; };
  d._anim.oncancel = () => { caja.style.overflow = ""; };
}
function plegar(d) { animarAltura(d, false); }
function abrirGrupo(d) {
  if (d.open && !d._anim) return;
  document.querySelectorAll("#formulario details").forEach((o) => { if (o !== d && o.open) plegar(o); });
  animarAltura(d, true);
}

function validarFormulario() {
  document.querySelectorAll("#formulario .invalido").forEach((el) => el.classList.remove("invalido"));
  for (const v of ESQUEMA.variables.filter((x) => x.tipo === "numerica")) {
    const el = $(`#f-${v.nombre}`);
    if (el.value === "") continue;                        // vacío: lo imputa el preprocesado
    const n = Number(el.value);
    if (!Number.isFinite(n) || n < v.min || n > v.max) {
      el.classList.add("invalido");
      abrirGrupo(el.closest("details"));
      el.focus();
      $("#error-pred").innerHTML = `<div class="aviso">${v.etiqueta}: debe estar entre ${v.min} y ${v.max}.</div>`;
      $("#resultado").innerHTML = `<div class="vacio">Corrige el dato marcado en rojo para predecir.</div>`;
      return false;
    }
  }
  return true;
}

async function predecir() {
  const btn = $("#btn-predecir");
  $("#error-pred").innerHTML = "";
  if (!validarFormulario()) return;
  btn.disabled = true;
  const persona = leerPersona();
  try {
    const r = await post("/api/prediccion", { persona });   // sin "modelo": usa el elegido al entrenar
    const pred = r.prediccion;
    ULTIMA = r.explicacion; CLASE_VISTA = pred.etiqueta;
    pintarResultado(pred, r);
    pintarExplicacion();
    cargarEscenarios(persona);
  } catch (e) {
    $("#error-pred").innerHTML = `<div class="aviso">${e.message}</div>`;
  } finally { btn.disabled = false; }
}

function pintarResultado(pred, r) {
  const clases = Object.values(ESQUEMA.clases);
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
  if (!ULTIMA) {
    caja.innerHTML = `<h2>¿Por qué? Explicación con SHAP</h2>
      <div class="aviso suave">El servicio de explicabilidad no está disponible ahora mismo. La predicción sí lo está: los microservicios fallan por separado.</div>`;
    return;
  }
  const clases = Object.keys(ULTIMA.explicaciones);
  const e = ULTIMA.explicaciones[CLASE_VISTA];
  const k = clases.indexOf(CLASE_VISTA);
  const top = e.contribuciones.slice(0, 10);
  const max = Math.max(...top.map((c) => Math.abs(c.shap)), 1e-6);
  caja.innerHTML = `
    <h2>¿Por qué? Explicación con SHAP</h2>
    <p class="ayuda">Las 10 variables que más influyen en la clase elegida. A la derecha, lo que <b>acerca</b> a esta persona a la clase; a la izquierda, lo que la <b>aleja</b>.</p>
    <div class="pestanas-clase">${clases.map((c) => `<button data-c="${c}" class="${c === CLASE_VISTA ? "activo" : ""}">${c}</button>`).join("")}</div>
    <div class="leyenda-shap"><span></span><span>← aleja</span><span>acerca →</span></div>
    ${top.map((c) => {
      const w = (100 * Math.abs(c.shap) / max).toFixed(1);
      const neg = c.shap < 0;
      return `<div class="shap"><div class="nom"><b>${c.etiqueta}</b><span>${c.valor}</span></div>
        <div class="lado neg">${neg ? `<div class="b" style="width:${w}%"></div>` : ""}</div>
        <div class="lado pos">${!neg ? `<div class="b" style="width:${w}%; background:${COLORES[k]}"></div>` : ""}</div></div>`;
    }).join("")}
    <p class="ayuda" style="margin-top:10px">${ULTIMA.nota}</p>`;
  caja.querySelectorAll(".pestanas-clase button").forEach((b) => b.onclick = () => { CLASE_VISTA = b.dataset.c; pintarExplicacion(); });
}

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

// Pestaña Arquitectura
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
  if (p.en_marcha) { modeloCargado = false; setTimeout(cargarEstado, 3000); }
}

// Historial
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

// Arranque
$("#btn-predecir").addEventListener("click", (e) => { e.preventDefault(); predecir(); });
(async () => {
  try {
    ESQUEMA = await api("/api/esquema");
    crearFormulario();
  } catch (e) {
    $("#formulario").innerHTML = `<div class="aviso">No se puede cargar el esquema: ${e.message}. ¿Está arrancado el servicio de preprocesado?</div>`;
  }
})();

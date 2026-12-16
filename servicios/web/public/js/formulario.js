import { $, api } from "./util.js";

// Formulario (se construye con el esquema que publica el preprocesado)
const EJEMPLOS = {
  "Joven activa": { edad: 28, mujer: 1, educacion: 6, ingresos: 8, empleo: 1, estado_civil: 5, horas_sueno: 8, actividad_fisica: 1, fumador: 4, bebidas_semana: 2, fruta_dia: 2, verdura_dia: 3, imc: 22.5, ultimo_chequeo: 1 },
  "Fumador con enfermedades": { edad: 63, mujer: 0, educacion: 4, ingresos: 3, empleo: 8, estado_civil: 2, horas_sueno: 5, actividad_fisica: 0, fumador: 1, bebidas_semana: 10, fruta_dia: 0.5, verdura_dia: 1, imc: 33, hipertension: 1, diabetes: 1, epoc: 1, depresion: 1, dificultad_caminar: 1, no_medico_coste: 1 },
  "Perfil medio": {},
};

// Variables del formulario: las publica el preprocesado
let esquema = null;

async function cargarEsquema() {
  esquema = await api("/api/esquema");
  crearFormulario();
}

function crearFormulario() {
  const form = $("#formulario");
  const grupos = {};
  esquema.variables.forEach((v) => (grupos[v.grupo] ??= []).push(v));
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
  esquema.variables.forEach((v) => {
    const el = $(`#f-${v.nombre}`);
    el.value = String(valores[v.nombre] ?? v.defecto);
  });
}

function leerPersona() {
  const p = {};
  esquema.variables.forEach((v) => {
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
  for (const v of esquema.variables.filter((x) => x.tipo === "numerica")) {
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

export { esquema, cargarEsquema, leerPersona, validarFormulario };

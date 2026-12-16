// Utilidades comunes de la interfaz: formato de números y llamadas al BFF (/api/...)

const COLORES = ["var(--c0)", "var(--c1)", "var(--c2)"];
// Qué respuestas de la encuesta agrupa cada clase
const RESPUESTAS = { Alta: "excelente o muy buena", Media: "buena", Baja: "regular o mala" };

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

export { COLORES, RESPUESTAS, $, fmt, pct, fv, api, post };

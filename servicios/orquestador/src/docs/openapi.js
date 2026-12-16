// Se sirve en /docs y /openapi.json
const ok = (description) => ({ 200: { description } });

module.exports = {
  openapi: "3.0.3",
  info: {
    title: "Orquestador",
    version: "1.0.0",
    description:
      "Punto de entrada del sistema. Coordina el pipeline (preprocesado → entrenamiento → exportación del modelo → SHAP) " +
      "y cada predicción (preprocesado → inferencia + explicabilidad en paralelo → historial en MongoDB).",
  },
  tags: [{ name: "Predicción" }, { name: "Modelo" }, { name: "Pipeline" }, { name: "Sistema" }],
  paths: {
    "/salud": { get: { tags: ["Sistema"], summary: "Estado del orquestador", responses: ok("Vivo") } },
    "/estado": {
      get: {
        tags: ["Sistema"],
        summary: "Salud de todos los servicios, MongoDB y sincronización del modelo",
        responses: ok("Estado general"),
      },
    },
    "/esquema": {
      get: {
        tags: ["Predicción"],
        summary: "Variables del formulario (las publica Preprocesado)",
        responses: ok("Lista de variables con tipo, opciones y valor por defecto"),
      },
    },
    "/prediccion": {
      post: {
        tags: ["Predicción"],
        summary: "Predecir y explicar la salud de una persona",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["persona"],
                properties: {
                  persona: {
                    type: "object",
                    description: "Respuestas con los nombres de GET /esquema. Las que falten se imputan.",
                    additionalProperties: true,
                  },
                  modelo: { type: "string", enum: ["LightGBM", "Regresión logística"] },
                },
              },
              example: { persona: { edad: 62, mujer: 1, imc: 31.5, fumador: 1, hipertension: 1, diabetes: 1, dificultad_caminar: 1 }, modelo: "LightGBM" },
            },
          },
        },
        responses: {
          200: { description: "{ prediccion, explicacion, guardado, avisos, traza }. Si Explicabilidad o MongoDB fallan, se devuelve igualmente la predicción con un aviso." },
          400: { description: "Entrada no válida" },
          503: { description: "Algún servicio no está disponible" },
        },
      },
    },
    "/escenarios": {
      post: {
        tags: ["Predicción"],
        summary: "Simulador ¿y si...?: cómo cambiaría la predicción con cada hábito saludable",
        description: "Repite la predicción cambiando un hábito modificable cada vez (actividad física, tabaco, vapeo, IMC, sueño, alcohol, dieta) y todos a la vez. Son asociaciones del modelo, no efectos causales.",
        requestBody: {
          required: true,
          content: { "application/json": { example: { persona: { edad: 58, mujer: 1, imc: 31, actividad_fisica: 0, fumador: 1, horas_sueno: 6 } } } },
        },
        responses: { 200: { description: "{ actual, escenarios: [{ titulo, probabilidades, cambio_baja, cambio_alta }] }" }, 400: { description: "Falta persona" } },
      },
    },
    "/metricas": { get: { tags: ["Modelo"], summary: "Métricas del último entrenamiento", responses: ok("Métricas") } },
    "/global": {
      get: { tags: ["Modelo"], summary: "Importancia global SHAP por clase", responses: ok("Importancias medias |SHAP|") },
    },
    "/historial": {
      get: {
        tags: ["Predicción"],
        summary: "Últimas predicciones guardadas en MongoDB",
        parameters: [{ name: "limite", in: "query", description: "Predicciones por página", schema: { type: "integer", default: 20 } },
          { name: "pagina", in: "query", description: "Página (1 = las más recientes)", schema: { type: "integer", default: 1 } }],
        responses: ok("Lista de predicciones"),
      },
    },
    "/historial/{id}": {
      delete: {
        tags: ["Predicción"],
        summary: "Borrar una predicción del historial",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { 200: { description: "Borrada" }, 400: { description: "Id no válido" }, 404: { description: "No existe" }, 503: { description: "MongoDB no disponible" } },
      },
    },
    "/pipeline": {
      post: {
        tags: ["Pipeline"],
        summary: "Lanzar el pipeline completo (reentrenar y redistribuir el modelo)",
        responses: { 200: { description: "Pipeline lanzado (se ejecuta en segundo plano)" }, 409: { description: "Ya hay uno en marcha" } },
      },
      get: { tags: ["Pipeline"], summary: "Progreso del pipeline paso a paso", responses: ok("Estado de cada paso") },
    },
  },
};

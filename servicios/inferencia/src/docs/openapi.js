// Se sirve en /docs y /openapi.json
module.exports = {
  openapi: "3.0.3",
  info: {
    title: "Inferencia",
    version: "1.0.0",
    description:
      "Ejecuta con ONNX Runtime el modelo exportado por el microservicio de Entrenamiento. " +
      "Recibe las 58 variables ya preprocesadas y devuelve la clase de salud autopercibida y sus probabilidades.",
  },
  tags: [{ name: "Predicción" }, { name: "Modelo" }, { name: "Sistema" }],
  paths: {
    "/salud": {
      get: {
        tags: ["Sistema"],
        summary: "Estado del servicio",
        responses: { 200: { description: "Servicio vivo y modelos cargados" } },
      },
    },
    "/features": {
      get: {
        tags: ["Modelo"],
        summary: "Orden de las 58 columnas que espera el modelo",
        responses: { 200: { description: "Lista de columnas" }, 503: { description: "No hay modelo cargado" } },
      },
    },
    "/modelo": {
      get: {
        tags: ["Modelo"],
        summary: "Versión y modelos ONNX cargados",
        responses: { 200: { description: "Metadatos del modelo" } },
      },
    },
    "/modelo/importar": {
      post: {
        tags: ["Modelo"],
        summary: "Descargar los ONNX del servicio de Entrenamiento",
        description: "Pide /modelo/metadatos y cada fichero .onnx a Entrenamiento por HTTP y recarga las sesiones.",
        responses: { 200: { description: "Modelo importado" }, 503: { description: "Entrenamiento no disponible" } },
      },
    },
    "/predict": {
      post: {
        tags: ["Predicción"],
        summary: "Predecir la clase de salud",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["features"],
                properties: {
                  features: {
                    type: "array",
                    items: { type: "number" },
                    minItems: 58,
                    maxItems: 58,
                    description: "58 valores numéricos en el orden de GET /features",
                  },
                  modelo: {
                    type: "string",
                    enum: ["LightGBM", "Regresión logística"],
                    description: "Opcional; por defecto el elegido en entrenamiento",
                  },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: "Predicción",
            content: {
              "application/json": {
                example: {
                  modelo: "LightGBM",
                  regla: "argmax",
                  version_modelo: "2026-12-15T15:18:11+00:00",
                  clase: 1,
                  etiqueta: "Media",
                  probabilidades: { Alta: 0.31, Media: 0.45, Baja: 0.24 },
                },
              },
            },
          },
          400: { description: "Entrada no válida (no son 58 números)" },
          503: { description: "No hay modelo cargado" },
        },
      },
    },
  },
};

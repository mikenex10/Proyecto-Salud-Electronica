// Configuración del orquestador (variables de entorno)
module.exports = {
    PORT: process.env.PORT || 8000,
    MONGO_URI: process.env.MONGO_URI || "",
    URL: {
        preprocesado: process.env.URL_PREPROCESADO || "http://preprocesado:8000",
        entrenamiento: process.env.URL_ENTRENAMIENTO || "http://entrenamiento:8000",
        inferencia: process.env.URL_INFERENCIA || "http://inferencia:8000",
        explicabilidad: process.env.URL_EXPLICABILIDAD || "http://explicabilidad:8000",
    },
};

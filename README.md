# ¿Cómo percibe su salud? - Arquitectura de microservicios

Predicción y explicabilidad de la **salud autopercibida** (variable `GENHLTH` de la encuesta BRFSS 2025 del CDC)
en **3 clases**: salud autopercibida *Alta* (excelente o muy buena), *Media* (buena) y *Baja* (regular o mala).

Proyecto de Salud Electrónica · Miguel Cartagena Galiano

---

## 1. Arrancarlo

Requisito: **Docker Desktop** instalado y abierto.

```bash
docker compose config --quiet     # comprobar la configuración
docker compose up --build -d      # construir las imágenes y arrancar los 7 contenedores
docker compose ps                 # ver que están todos "running"
```

Después, abrir **http://localhost:8000** en el navegador.

- La **primera vez**, la construcción tarda varios minutos (descarga las imágenes base e instala las librerías).
- El proyecto incluye ya los **modelos entrenados** en `volumenes/`, así que en cuanto arranca se pueden hacer predicciones.
- Si se borran los volúmenes, el **orquestador** lo detecta al arrancar y lanza solo el pipeline completo (unos 2 minutos).

Otros comandos útiles:

```bash
docker compose logs -f orquestador   # ver qué hace el orquestador
docker compose down                  # parar y borrar los contenedores (los volúmenes se conservan)
docker compose up -d --build         # tras cambiar código o un Dockerfile
```

Si algún puerto está ocupado, se puede cambiar creando un fichero `.env` (por ejemplo `PORT_WEB=8080`); las variables están en `docker-compose.yml`.

---

## 2. Arquitectura

```
                     Navegador
                         │
                  ┌──────▼──────┐
                  │     Web     │  Node.js · interfaz + BFF          :8000
                  └──────┬──────┘
                  ┌──────▼──────┐        ┌──────────┐
                  │ Orquestador │────────► MongoDB  │  historial      :27018
                  └──┬───┬───┬──┘        └──────────┘
          ┌──────────┘   │   └───────────────┐
   ┌──────▼──────┐ ┌─────▼──────┐ ┌──────────▼─────┐ ┌────────────────┐
   │ Preprocesado│ │ Inferencia │ │ Explicabilidad │ │ Entrenamiento  │
   │   Python    │ │  Node.js   │ │     Python     │ │    Python      │
   │    :8002    │ │ ONNX :8004 │ │  SHAP  :8005   │ │     :8003      │
   └─────────────┘ └─────▲──────┘ └───────▲────────┘ └───────┬────────┘
                         │   modelo.onnx  │  modelo.joblib   │
                         └────────────────┴──── exporta ─────┘
```

| Servicio | Tecnología | Responsabilidad |
|---|---|---|
| **Web** | Node.js + Express | Interfaz web y **BFF** (*Backend For Frontend*): el navegador solo habla con ella y ella reenvía todo al orquestador. |
| **Orquestador** | Node.js + Express | Coordina el **pipeline** de entrenamiento, reparte cada **predicción** entre servicios, comprueba que todos usan la misma versión del modelo y guarda el **historial** en MongoDB. |
| **Preprocesado** | Python + FastAPI | Único servicio que lee los datos en bruto del CDC. Decodifica los códigos, separa train/test, ajusta imputación y *one-hot* (solo con train) y transforma personas nuevas. |
| **Entrenamiento** | Python + FastAPI | Entrena regresión logística y LightGBM, elige modelo y regla de decisión en validación, evalúa en test y **exporta el modelo a ONNX**. |
| **Inferencia** | Node.js + ONNX Runtime | **No entrena**: descarga el `.onnx` del servicio de entrenamiento y lo ejecuta. API como en clase: `GET /features`, `POST /predict`. |
| **Explicabilidad** | Python + FastAPI + SHAP | Explicaciones SHAP por persona y globales. Descarga el modelo nativo (SHAP necesita la estructura de los árboles). |
| **MongoDB** | mongo:8.0 | Historial de predicciones. Si no está disponible, las predicciones siguen funcionando. |

Principios:

- **Cada servicio tiene su propio almacenamiento** (`volumenes/<servicio>`). No comparten carpetas: todo lo que pasa de uno a otro viaja por **HTTP** dentro de la red de Docker (`http://entrenamiento:8000`, ...).
- **El modelo se crea en un servicio y se usa en otros**: Entrenamiento lo exporta (`GET /modelo/exportar`) e Inferencia y Explicabilidad lo importan (`POST /modelo/importar`).
- **ONNX** es un formato estándar: el modelo se entrena en Python y se ejecuta en Node.js. El servicio de entrenamiento comprueba que el ONNX da las mismas probabilidades que el original (diferencia < 0,000001).
- **Independencia tecnológica**: Python donde está el aprendizaje automático; Node.js para servir e integrar.

### Flujos

**Pipeline de entrenamiento** (`POST /pipeline` del orquestador, o el botón de la pestaña *Arquitectura*):

1. Preprocesado → `POST /ajustar`
2. Entrenamiento → `POST /entrenar` (descarga los datos preparados del preprocesado, entrena, valida con validación cruzada y exporta a ONNX)
3. Inferencia → `POST /modelo/importar` (descarga el `.onnx`)
4. Explicabilidad → `POST /modelo/importar` (descarga el modelo nativo)
5. Explicabilidad → `GET /global?recalcular=true` (SHAP sobre 2.000 personas del test)

**Predicción de una persona** (`POST /prediccion` del orquestador):

1. Preprocesado transforma los datos (`POST /transformar`) → 58 valores
2. Inferencia (`POST /predict`) y Explicabilidad (`POST /explicar`) trabajan **en paralelo** con esos 58 valores
3. Se guarda en MongoDB y se devuelve todo junto, con la **traza** de la petición (qué servicio trabajó, cuándo y cuánto tardó)

**Tolerancia a fallos:** sin preprocesado o sin inferencia no hay predicción (error 503 legible). Si cae
Explicabilidad, se devuelve la predicción sin explicación; si cae MongoDB, se predice sin guardar. Se puede
comprobar en directo con `docker stop explicabilidad` (y `docker start explicabilidad` para recuperarlo).

**Simulador ¿y si...?** (`POST /escenarios` del orquestador): repite la predicción cambiando un hábito
modificable cada vez (actividad física, tabaco, vapeo, IMC, sueño, alcohol, dieta) y todos a la vez.
Son asociaciones aprendidas por el modelo, no efectos causales.

---

## 3. Probar las APIs

Cada API tiene documentación interactiva (Swagger) en `/docs`:
http://localhost:8001/docs · http://localhost:8002/docs · http://localhost:8003/docs · http://localhost:8004/docs · http://localhost:8005/docs

```bash
# Estado de todo el sistema (salud de cada servicio y sincronización del modelo)
curl http://localhost:8001/estado

# Predicción completa a través del orquestador
curl -X POST http://localhost:8001/prediccion -H "Content-Type: application/json" \
  -d '{"persona": {"edad": 63, "mujer": 0, "fumador": 1, "actividad_fisica": 0, "dificultad_caminar": 1, "epoc": 1}}'

# Inferencia directa con el modelo ONNX (58 valores ya preprocesados, en el orden de /features)
curl http://localhost:8004/features

# Simulador ¿y si...?: cómo cambiaría la predicción con cada hábito saludable
curl -X POST http://localhost:8001/escenarios -H "Content-Type: application/json" \
  -d '{"persona": {"edad": 58, "mujer": 1, "imc": 31, "actividad_fisica": 0, "fumador": 1, "horas_sueno": 6}}'

# Lanzar el pipeline completo y seguir su progreso
curl -X POST http://localhost:8001/pipeline
curl http://localhost:8001/pipeline

# Historial guardado en MongoDB
curl http://localhost:8001/historial
```

Las variables que no se envían se imputan con el valor de entrenamiento (mediana o moda).

---

## 4. Modelo

- **Datos**: BRFSS 2025 (CDC), 356.158 personas; 42 columnas extraídas del fichero oficial, 33 variables en el modelo, 58 columnas tras el *one-hot*.
- **Objetivo**: `GENHLTH` en 3 clases → 46 % / 34 % / 20 %. Se eliminan 964 filas sin respuesta.
- **División**: 80 % train / 20 % test, estratificada. Dentro de train, 80/20 para validación (*early stopping* y elección de la regla de decisión).
- **Métricas en test** (71.039 personas): ver la pestaña *Modelo* de la web o `GET /metricas` del servicio de entrenamiento.

| Modelo | F1 macro | Balanced acc. | ROC-AUC (OvR) | Accuracy |
|---|---|---|---|---|
| Baseline trivial | 0,210 | 0,333 | 0,500 | 0,460 |
| Regresión logística | 0,561 | 0,575 | 0,758 | 0,581 |
| **LightGBM** (elegido) | **0,572** | **0,567** | **0,767** | **0,598** |

---

## 5. Tests e integración continua

Cada microservicio tiene sus tests en `servicios/<servicio>/tests/`:

| Servicio | Qué se comprueba |
|---|---|
| preprocesado (pytest) | Reglas de decodificación del CDC, objetivo en 3 clases, validación de entradas, API `/transformar` |
| entrenamiento (pytest) | El modelo ONNX da las mismas probabilidades que el original (diferencia < 0,0001) |
| inferencia (node:test) | Probabilidades que suman 1, los dos modelos, errores 400 ante entradas incorrectas |
| orquestador (node:test) | Validación de entrada y errores 503 legibles con los demás servicios caídos |
| web (node:test) | Sirve la interfaz y no se cuelga si el orquestador no responde |

```bash
pip install -r servicios/entrenamiento/requirements.txt pytest && pytest      # tests de Python
cd servicios/inferencia && npm ci && npm test                                  # tests de un servicio Node
```

En GitHub, `.github/workflows/ci.yml` ejecuta todos los tests y construye las imágenes de Docker en cada *push*.

---

## 6. Estructura

```
.
├── docker-compose.yml
├── .github/workflows/ci.yml        integración continua (tests + construcción de imágenes)
├── pytest.ini                      configuración de los tests de Python
├── comun/                          esquema de variables y utilidades (lo copian los servicios en Python)
├── datos/                          extracto en bruto del BRFSS 2025 (códigos originales del CDC)
├── servicios/
│   ├── web/
│   │   ├── server.js               arranca el servidor
│   │   ├── src/                    app.js, routes/, controllers/ (BFF hacia el orquestador)
│   │   └── public/                 index.html, css/ y js/ (un módulo por pestaña)
│   ├── orquestador/
│   │   ├── server.js               arranca el servidor y sincroniza el modelo
│   │   └── src/
│   │       ├── routes/             prediccion, historial, modelo, sistema
│   │       ├── controllers/        uno por grupo de rutas
│   │       ├── services/           prediccion, escenarios, pipeline, estado, historial, clientes
│   │       └── utils/errores.js
│   ├── inferencia/                 server.js, src/routes, src/controllers, src/services
│   ├── preprocesado/               app.py (API) + preprocesador.py
│   ├── entrenamiento/              app.py (API) + entrenador.py, modelos.py, exportacion_onnx.py
│   └── explicabilidad/             app.py (API) + explicador.py
└── volumenes/                      almacenamiento propio de cada servicio (modelos ya entrenados)
```

Los servicios en Node.js siguen la estructura de la práctica de refactorización: **rutas** (qué URL),
**controladores** (HTTP ↔ lógica) y **servicios** (la lógica, sin conocer Express), con `app.js` separado
de `server.js`. En los servicios de Python se sigue la misma idea: `app.py` solo define los endpoints y
la lógica (modelos, SHAP, ficheros) está en módulos aparte.

---

## 7. Fuente de los datos

Centers for Disease Control and Prevention (CDC). *Behavioral Risk Factor Surveillance System Survey Data, 2025*.
Atlanta, Georgia: U.S. Department of Health and Human Services, Centers for Disease Control and Prevention.
https://www.cdc.gov/brfss/annual_data/annual_2025.html

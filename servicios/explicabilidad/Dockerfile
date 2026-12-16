# Microservicio de explicabilidad (Python + FastAPI)
FROM python:3.13-slim

# libgomp1: la necesita LightGBM para entrenar y predecir en paralelo
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Primero las dependencias, para que Docker las cachee
COPY servicios/explicabilidad/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY comun/ comun/
COPY servicios/explicabilidad/app.py .

ENV PYTHONPATH=/app ALMACEN_DIR=/almacen
EXPOSE 8000
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]

# Microservicio de preprocesado (Python + FastAPI)
FROM python:3.13-slim

WORKDIR /app

# Primero las dependencias, para que Docker las cachee
COPY servicios/preprocesado/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY comun/ comun/
COPY servicios/preprocesado/app.py .

ENV PYTHONPATH=/app ALMACEN_DIR=/almacen
EXPOSE 8000
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]

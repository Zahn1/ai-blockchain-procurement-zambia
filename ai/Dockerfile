# AI risk service (FastAPI /score and /explain). Built and started by infra/docker-compose.yml (profile "app").
# Only the trained models go in; the training data and notebooks stay out.
FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY risk ./risk
COPY service ./service
COPY models ./models
USER nobody
EXPOSE 8000
CMD ["uvicorn", "service.app:app", "--host", "0.0.0.0", "--port", "8000"]

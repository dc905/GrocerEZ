FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
EXPOSE 8000
# First start only: create the tables and load the catalogue (SEED_MODE=real, no prices)
# or the demo (default, fake prices). Then apply pending schema migrations and
# start the API on $PORT (set by most hosts).
CMD ["sh", "-c", "python -m app.seed --if-empty && python -m app.migrate && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers"]

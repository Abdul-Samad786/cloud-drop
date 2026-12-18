FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

RUN groupadd --system app && useradd --system --gid app --no-create-home app

# Runtime dependencies only (no pytest/moto; those are in requirements-dev.txt).
COPY requirements.txt .
RUN pip install -r requirements.txt

# Code stays owned by root: the app user can read and run it but not modify it.
COPY . .

USER app
EXPOSE 8000

# All configuration (SECRET_KEY, DATABASE_URL, ...) is supplied at runtime via env vars.
CMD ["gunicorn", "config.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "2"]

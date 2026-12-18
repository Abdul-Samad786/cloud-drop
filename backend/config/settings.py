"""CloudDrop settings. All configuration comes from the environment (or a local .env)."""
from datetime import timedelta
from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BASE_DIR.parent

env = environ.Env(
    DEBUG=(bool, False),
    ALLOWED_HOSTS=(list, []),
    AWS_STORAGE_BUCKET=(str, ""),
    AWS_REGION=(str, "ap-southeast-2"),
    MAX_FILE_SIZE=(int, 50 * 1024 * 1024),
    USER_QUOTA_BYTES=(int, 500 * 1024 * 1024),
    TRUST_PROXY_HEADERS=(bool, False),
)

# Local development convenience: load the repo-root .env if it exists.
# Real environment variables always take precedence over the file.
_env_file = REPO_ROOT / ".env"
if _env_file.exists():
    environ.Env.read_env(str(_env_file), overwrite=False)

SECRET_KEY = env("SECRET_KEY")  # no default: fail fast if missing
DEBUG = env("DEBUG")
ALLOWED_HOSTS = env("ALLOWED_HOSTS")

DATABASES = {"default": env.db("DATABASE_URL")}  # no default
DATABASES["default"]["CONN_MAX_AGE"] = 60

# .strip(): a stray space after "=" in .env (or a Docker --env-file) would otherwise
# become part of the name and every S3 call would fail with ParamValidationError.
AWS_STORAGE_BUCKET = env("AWS_STORAGE_BUCKET").strip()
AWS_REGION = env("AWS_REGION").strip()
MAX_FILE_SIZE = env("MAX_FILE_SIZE")
USER_QUOTA_BYTES = env("USER_QUOTA_BYTES")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "accounts",
    "files",
    "sharing",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    # Rates for ScopedRateThrottle; views opt in with throttle_scope = "<name>".
    "DEFAULT_THROTTLE_RATES": {
        "public": "10/minute",  # /api/public/<token>/ and /api/public/<token>/download/
        "auth": "10/minute",  # register and login
    },
    # Set below from TRUST_PROXY_HEADERS.
    "NUM_PROXIES": 0,
}

# TRUST_PROXY_HEADERS: only true when the app is reachable ONLY through our Nginx, which
# overwrites X-Forwarded-For with the real client address ($remote_addr) and sets
# X-Forwarded-Proto. Then:
#   - throttling identifies clients by the last X-Forwarded-For entry (NUM_PROXIES = 1)
#   - ActivityLog.ip_address uses the same value (files.views.client_ip)
#   - request.is_secure() follows X-Forwarded-Proto
# When false (the default, e.g. runserver or direct access), headers are ignored and
# REMOTE_ADDR is used: anyone can send X-Forwarded-For, so trusting it without a proxy
# that overwrites it would let clients dodge rate limits and fake their IP in the logs.
TRUST_PROXY_HEADERS = env("TRUST_PROXY_HEADERS")
REST_FRAMEWORK["NUM_PROXIES"] = 1 if TRUST_PROXY_HEADERS else 0
if TRUST_PROXY_HEADERS:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# Throttle counters live in the default cache. LocMemCache is per process (and so per
# gunicorn worker and per container). A shared Redis cache is future work.
CACHES = {
    "default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"},
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=1),
    "AUTH_HEADER_TYPES": ("Bearer",),
}

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

if not DEBUG:
    SECURE_CONTENT_TYPE_NOSNIFF = True
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True

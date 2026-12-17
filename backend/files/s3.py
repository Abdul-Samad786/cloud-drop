"""S3 access for CloudDrop.

File bytes never pass through Django: the browser talks to S3 directly using
presigned URLs generated here. Credentials come from boto3's default credential
chain (env vars, AWS_PROFILE / shared config, container or instance role);
no keys are ever read from settings or hard-coded.
"""
import functools
import re
from urllib.parse import quote

import boto3
from botocore.config import Config
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

UPLOAD_URL_EXPIRES = 600  # seconds
DOWNLOAD_URL_EXPIRES = 120  # seconds


@functools.lru_cache(maxsize=1)
def get_s3_client():
    """Return a shared, thread-safe S3 client (created once per process)."""
    region = settings.AWS_REGION
    return boto3.client(
        "s3",
        region_name=region,
        endpoint_url=f"https://s3.{region}.amazonaws.com",
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "virtual"},
            retries={"mode": "standard", "max_attempts": 3},
            connect_timeout=5,
            read_timeout=10,
        ),
    )


def get_bucket() -> str:
    bucket = settings.AWS_STORAGE_BUCKET
    if not bucket:
        raise ImproperlyConfigured("AWS_STORAGE_BUCKET is not set")
    return bucket


def build_object_key(user_id, file_id) -> str:
    """Object keys never contain the user-supplied filename."""
    return f"users/{user_id}/{file_id}"


def presigned_upload(key: str, size: int, content_type: str) -> dict:
    """Presigned POST that only accepts exactly `size` bytes with a fixed Content-Type."""
    return get_s3_client().generate_presigned_post(
        Bucket=get_bucket(),
        Key=key,
        Fields={"Content-Type": content_type},
        Conditions=[
            {"Content-Type": content_type},
            ["content-length-range", size, size],
        ],
        ExpiresIn=UPLOAD_URL_EXPIRES,
    )


def presigned_download(key: str, filename: str) -> str:
    return get_s3_client().generate_presigned_url(
        "get_object",
        Params={
            "Bucket": get_bucket(),
            "Key": key,
            "ResponseContentDisposition": content_disposition(filename),
        },
        ExpiresIn=DOWNLOAD_URL_EXPIRES,
    )


def head_object(key: str) -> dict:
    return get_s3_client().head_object(Bucket=get_bucket(), Key=key)


def delete_object(key: str) -> None:
    get_s3_client().delete_object(Bucket=get_bucket(), Key=key)


def is_not_found(exc) -> bool:
    """True for a ClientError meaning the object does not exist (HEAD returns a bare 404)."""
    code = str(getattr(exc, "response", {}).get("Error", {}).get("Code", ""))
    return code in {"404", "NoSuchKey", "NotFound"}


_ASCII_UNSAFE = re.compile(r"[^A-Za-z0-9 !#$&'()+,\-.^_`{}~\[\]=@]")


def content_disposition(filename: str) -> str:
    """`attachment` header with an ASCII fallback and an RFC 5987 `filename*` parameter.

    The fallback replaces anything outside a conservative ASCII set (quotes,
    backslashes, semicolons, control and non-ASCII characters) with "_", so the
    header cannot be broken out of. `filename*` carries the exact UTF-8 name,
    percent-encoded with only RFC 5987 attr-chars left unescaped.
    """
    name = filename.replace("/", "_").replace("\\", "_").strip() or "download"
    fallback = _ASCII_UNSAFE.sub("_", name)
    encoded = quote(name, safe="!#$&+-.^_`|~")
    return f"attachment; filename=\"{fallback}\"; filename*=UTF-8''{encoded}"

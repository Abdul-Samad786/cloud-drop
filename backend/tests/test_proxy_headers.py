"""TRUST_PROXY_HEADERS: which client IP throttling and the activity log use."""
import os
import secrets
import subprocess
import sys
import uuid
from pathlib import Path

import pytest
from django.contrib.auth import get_user_model
from django.test import RequestFactory
from rest_framework.test import APIClient

from files.models import File
from files.views import client_ip
from sharing.models import ActivityLog, ShareLink

User = get_user_model()
NGINX = "172.20.0.5"  # what REMOTE_ADDR looks like when every request comes via Nginx
BACKEND_DIR = Path(__file__).resolve().parent.parent


@pytest.fixture
def trust_proxy(settings):
    """Equivalent of TRUST_PROXY_HEADERS=true (settings.py derives NUM_PROXIES from it)."""
    settings.TRUST_PROXY_HEADERS = True
    settings.REST_FRAMEWORK = {**settings.REST_FRAMEWORK, "NUM_PROXIES": 1}
    settings.SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")


def request_with(**meta):
    return RequestFactory().get("/", **meta)


# --- client_ip -----------------------------------------------------------------------
def test_default_ignores_forwarded_for(settings):
    assert settings.TRUST_PROXY_HEADERS is False
    req = request_with(REMOTE_ADDR=NGINX, HTTP_X_FORWARDED_FOR="203.0.113.7")
    assert client_ip(req) == NGINX


@pytest.mark.parametrize(
    "forwarded,expected",
    [
        ("203.0.113.7", "203.0.113.7"),
        ("10.9.9.9, 203.0.113.7", "203.0.113.7"),  # last entry = the one our proxy added
        (" 203.0.113.7 ", "203.0.113.7"),
        ("2001:db8::1", "2001:db8::1"),
        ("", NGINX),  # missing: fall back to the socket address
        ("not-an-ip", NGINX),
        ("203.0.113.7, <script>", NGINX),
    ],
)
def test_trusted_uses_last_forwarded_for_entry(trust_proxy, forwarded, expected):
    req = request_with(REMOTE_ADDR=NGINX, HTTP_X_FORWARDED_FOR=forwarded)
    assert client_ip(req) == expected


def test_trusted_follows_forwarded_proto(trust_proxy):
    assert request_with(HTTP_X_FORWARDED_PROTO="https").is_secure() is True
    assert request_with(HTTP_X_FORWARDED_PROTO="http").is_secure() is False


def test_untrusted_ignores_forwarded_proto(settings):
    assert request_with(HTTP_X_FORWARDED_PROTO="https").is_secure() is False


# --- end to end: activity log and throttling -------------------------------------------
def make_share(db):
    owner = User.objects.create_user(username="owner", password="Tr0ub4dor&3-horse-staple")
    fid = uuid.uuid4()
    f = File.objects.create(
        id=fid, owner=owner, original_name="a.txt", s3_key=f"users/{owner.pk}/{fid}",
        size=1, content_type="text/plain", status=File.Status.READY,
    )
    return ShareLink.objects.create(file=f, token=secrets.token_urlsafe(32))


@pytest.mark.django_db
def test_activity_log_records_forwarded_ip_when_trusted(trust_proxy, s3_bucket):
    share = make_share(True)
    resp = APIClient().post(
        f"/api/public/{share.token}/download/", {}, format="json",
        REMOTE_ADDR=NGINX, HTTP_X_FORWARDED_FOR="198.51.100.23",
    )
    assert resp.status_code == 200
    assert ActivityLog.objects.get(event_type="share_download").ip_address == "198.51.100.23"


@pytest.mark.django_db
def test_activity_log_records_remote_addr_when_not_trusted(s3_bucket):
    share = make_share(True)
    APIClient().post(
        f"/api/public/{share.token}/download/", {}, format="json",
        REMOTE_ADDR=NGINX, HTTP_X_FORWARDED_FOR="198.51.100.23",
    )
    assert ActivityLog.objects.get(event_type="share_download").ip_address == NGINX


@pytest.mark.django_db
def test_throttle_buckets_follow_the_real_client_when_trusted(trust_proxy):
    """All requests come from Nginx's address; each real client still gets its own 10/min."""
    client = APIClient()
    ghost = "/api/public/" + secrets.token_urlsafe(32) + "/"
    alice = {"REMOTE_ADDR": NGINX, "HTTP_X_FORWARDED_FOR": "203.0.113.1"}
    bob = {"REMOTE_ADDR": NGINX, "HTTP_X_FORWARDED_FOR": "203.0.113.2"}
    assert [client.get(ghost, **alice).status_code for _ in range(10)] == [404] * 10
    assert client.get(ghost, **alice).status_code == 429
    assert client.get(ghost, **bob).status_code == 404  # not punished for alice's requests


@pytest.mark.django_db
def test_without_trust_everyone_behind_the_proxy_shares_one_bucket():
    """Why the setting exists: behind Nginx without it, all clients look like Nginx."""
    client = APIClient()
    ghost = "/api/public/" + secrets.token_urlsafe(32) + "/"
    for i in range(10):
        client.get(ghost, REMOTE_ADDR=NGINX, HTTP_X_FORWARDED_FOR=f"203.0.113.{i}")
    other_client = client.get(ghost, REMOTE_ADDR=NGINX, HTTP_X_FORWARDED_FOR="203.0.113.99")
    assert other_client.status_code == 429


# --- settings wiring ---------------------------------------------------------------
@pytest.mark.parametrize(
    "value,expected",
    [("true", "True 1 ('HTTP_X_FORWARDED_PROTO', 'https')"), ("false", "False 0 None")],
)
def test_env_var_controls_num_proxies(value, expected):
    env = dict(os.environ)
    env["TRUST_PROXY_HEADERS"] = value  # a real env var wins over any local .env file
    code = (
        "import django; django.setup(); from django.conf import settings as s; "
        "print(s.TRUST_PROXY_HEADERS, s.REST_FRAMEWORK['NUM_PROXIES'], "
        "getattr(s, 'SECURE_PROXY_SSL_HEADER', None))"
    )
    env["DJANGO_SETTINGS_MODULE"] = "config.settings"
    out = subprocess.run(
        [sys.executable, "-c", code], cwd=BACKEND_DIR, env=env,
        capture_output=True, text=True, timeout=60, check=True,
    )
    assert out.stdout.strip() == expected

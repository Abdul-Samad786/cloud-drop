import uuid
from unittest import mock

import pytest
from django.contrib.auth import get_user_model
from django.db import OperationalError, connection
from rest_framework.test import APIClient

from files.models import File
from sharing.models import ActivityLog

User = get_user_model()
STRONG_PW = "Tr0ub4dor&3-horse-staple"


@pytest.fixture
def client():
    return APIClient()


@pytest.fixture
def user(db):
    return User.objects.create_user(username="alice", password=STRONG_PW)


def make_file(owner, size, status=File.Status.READY):
    return File.objects.create(
        owner=owner,
        original_name=f"f-{uuid.uuid4().hex[:6]}.bin",
        s3_key=f"users/{owner.pk}/{uuid.uuid4()}",
        size=size,
        content_type="application/octet-stream",
        status=status,
    )


def auth(client, username="alice", password=STRONG_PW):
    resp = client.post("/api/auth/token/", {"username": username, "password": password}, format="json")
    assert resp.status_code == 200, resp.data
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['access']}")
    return resp.data


# --- sanity: tests must run on PostgreSQL ---------------------------------
@pytest.mark.django_db
def test_runs_against_postgresql():
    assert connection.vendor == "postgresql"


# --- registration ---------------------------------------------------------
@pytest.mark.django_db
def test_register_success_never_returns_password(client):
    resp = client.post(
        "/api/auth/register/",
        {"username": "bob", "email": "bob@example.com", "password": STRONG_PW},
        format="json",
    )
    assert resp.status_code == 201, resp.data
    assert resp.data["username"] == "bob"
    assert "password" not in resp.data
    assert STRONG_PW not in str(resp.content)
    u = User.objects.get(username="bob")
    assert u.check_password(STRONG_PW)
    assert u.password != STRONG_PW  # stored hashed


@pytest.mark.django_db
@pytest.mark.parametrize("weak", ["123", "password", "12345678901", "bobbybob1"])
def test_register_weak_password_rejected(client, weak):
    resp = client.post("/api/auth/register/", {"username": "bobbybob", "password": weak}, format="json")
    assert resp.status_code == 400
    assert "password" in resp.data
    assert not User.objects.filter(username="bobbybob").exists()


@pytest.mark.django_db
def test_register_duplicate_username_rejected(client, user):
    resp = client.post("/api/auth/register/", {"username": "alice", "password": STRONG_PW}, format="json")
    assert resp.status_code == 400
    assert "username" in resp.data
    assert User.objects.filter(username="alice").count() == 1


# --- login / tokens -------------------------------------------------------
@pytest.mark.django_db
def test_login_success(client, user):
    resp = client.post("/api/auth/token/", {"username": "alice", "password": STRONG_PW}, format="json")
    assert resp.status_code == 200
    assert resp.data["access"] and resp.data["refresh"]


@pytest.mark.django_db
def test_login_failure(client, user):
    resp = client.post("/api/auth/token/", {"username": "alice", "password": "wrong-password"}, format="json")
    assert resp.status_code == 401
    assert "access" not in resp.data


@pytest.mark.django_db
def test_token_refresh(client, user):
    tokens = auth(client)
    resp = client.post("/api/auth/token/refresh/", {"refresh": tokens["refresh"]}, format="json")
    assert resp.status_code == 200
    assert resp.data["access"]
    bad = client.post("/api/auth/token/refresh/", {"refresh": "not-a-token"}, format="json")
    assert bad.status_code == 401


def test_token_lifetimes(settings):
    from datetime import timedelta

    assert settings.SIMPLE_JWT["ACCESS_TOKEN_LIFETIME"] == timedelta(minutes=15)
    assert settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"] == timedelta(days=1)


# --- /me ------------------------------------------------------------------
@pytest.mark.django_db
def test_me_requires_auth(client):
    resp = client.get("/api/auth/me/")
    assert resp.status_code == 401


@pytest.mark.django_db
def test_me_counts_only_own_ready_files(client, user):
    other = User.objects.create_user(username="mallory", password=STRONG_PW)
    make_file(user, 1000)
    make_file(user, 2500)
    make_file(user, 99999, status=File.Status.PENDING)  # not counted: pending
    make_file(other, 77777)  # not counted: someone else's
    auth(client)
    resp = client.get("/api/auth/me/")
    assert resp.status_code == 200
    assert resp.data == {"username": "alice", "storage_used": 3500}


@pytest.mark.django_db
def test_me_zero_when_no_files(client, user):
    auth(client)
    assert client.get("/api/auth/me/").data["storage_used"] == 0


# --- health ---------------------------------------------------------------
@pytest.mark.django_db
def test_health_ok(client):
    resp = client.get("/api/health/")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


@pytest.mark.django_db
def test_health_db_failure_returns_503_without_details(client):
    secret_detail = "could not connect to server: secret-host:5432"
    with mock.patch("config.views.connection.cursor", side_effect=OperationalError(secret_detail)):
        resp = client.get("/api/health/")
    assert resp.status_code == 503
    assert "secret-host" not in resp.content.decode()
    assert "could not connect" not in resp.content.decode()


# --- model integrity ------------------------------------------------------
@pytest.mark.django_db
def test_activity_log_survives_file_deletion(user):
    f = make_file(user, 10)
    log = ActivityLog.objects.create(
        user=user, file=f, file_name=f.original_name, event_type=ActivityLog.EventType.UPLOAD
    )
    name = f.original_name
    f.delete()
    log.refresh_from_db()
    assert log.file is None
    assert log.file_name == name

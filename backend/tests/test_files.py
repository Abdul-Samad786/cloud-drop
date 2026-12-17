import base64
import json
import uuid
from datetime import timedelta
from unittest import mock
from urllib.parse import parse_qs, unquote, urlparse

import pytest
import requests
from botocore.exceptions import ClientError
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.utils import timezone
from rest_framework.test import APIClient

from files.models import File
from files.s3 import content_disposition
from sharing.models import ActivityLog

from .conftest import TEST_BUCKET

User = get_user_model()
PW = "Tr0ub4dor&3-horse-staple"
pytestmark = pytest.mark.django_db


# --- helpers ---------------------------------------------------------------
@pytest.fixture
def alice(db):
    return User.objects.create_user(username="alice", password=PW)


@pytest.fixture
def bob(db):
    return User.objects.create_user(username="bob", password=PW)


@pytest.fixture
def api(alice):
    c = APIClient()
    c.force_authenticate(alice)
    return c


@pytest.fixture
def bob_api(bob):
    c = APIClient()
    c.force_authenticate(bob)
    return c


def request_upload(api, name="report.pdf", size=11, content_type="application/pdf"):
    return api.post(
        "/api/files/upload-url/",
        {"name": name, "size": size, "content_type": content_type},
        format="json",
    )


def make_file(owner, size=10, status=File.Status.READY, name="a.txt"):
    fid = uuid.uuid4()
    return File.objects.create(
        id=fid, owner=owner, original_name=name, s3_key=f"users/{owner.pk}/{fid}",
        size=size, content_type="text/plain", status=status,
    )


def decode_policy(fields):
    return json.loads(base64.b64decode(fields["policy"]))


def events(event_type):
    return ActivityLog.objects.filter(event_type=event_type).count()


# --- upload-url ------------------------------------------------------------
def test_upload_url_success(api, alice, s3_bucket):
    resp = request_upload(api, name="Quarterly report.pdf", size=11)
    assert resp.status_code == 201, resp.data
    body = resp.data
    f = File.objects.get(pk=body["file"]["id"])
    assert f.status == File.Status.PENDING and f.owner == alice and f.size == 11
    assert f.s3_key == f"users/{alice.pk}/{f.pk}"
    assert "report" not in f.s3_key.lower()  # filename never in key

    up = body["upload"]
    assert body["expires_in"] == 600
    assert urlparse(up["url"]).hostname == f"{TEST_BUCKET}.s3.ap-southeast-2.amazonaws.com"
    assert up["fields"]["key"] == f.s3_key
    assert up["fields"]["Content-Type"] == "application/pdf"
    assert up["fields"]["x-amz-algorithm"] == "AWS4-HMAC-SHA256"

    policy = decode_policy(up["fields"])
    conds = policy["conditions"]
    assert ["content-length-range", 11, 11] in conds
    assert {"Content-Type": "application/pdf"} in conds
    assert {"key": f.s3_key} in conds
    assert {"bucket": TEST_BUCKET} in conds
    expires = timezone.datetime.fromisoformat(policy["expiration"].replace("Z", "+00:00"))
    assert timedelta(seconds=590) < expires - timezone.now() <= timedelta(seconds=600)


def test_presigned_post_is_usable_end_to_end(api, s3_bucket):
    """Upload through the presigned POST (moto), confirm, then download via presigned GET."""
    data = b"hello world"
    resp = request_upload(api, name="héllo wörld.txt", size=len(data), content_type="text/plain")
    up = resp.data["upload"]
    r = requests.post(up["url"], data=up["fields"], files={"file": ("x", data)}, timeout=5)
    assert r.status_code in (200, 204), r.text

    fid = resp.data["file"]["id"]
    assert api.post(f"/api/files/{fid}/confirm/").status_code == 200
    dl = api.get(f"/api/files/{fid}/download-url/")
    assert dl.status_code == 200
    got = requests.get(dl.data["url"], timeout=5)
    assert got.status_code == 200 and got.content == data


@pytest.mark.parametrize("size", [0, -1])
def test_upload_url_rejects_empty(api, size, s3_bucket):
    resp = request_upload(api, size=size)
    assert resp.status_code == 400 and "size" in resp.data
    assert File.objects.count() == 0


def test_upload_url_rejects_oversize(api, settings, s3_bucket):
    settings.MAX_FILE_SIZE = 100
    assert request_upload(api, size=100).status_code == 201
    resp = request_upload(api, size=101)
    assert resp.status_code == 400 and "size" in resp.data
    assert File.objects.count() == 1


def test_upload_url_default_limit_is_50mb(api, s3_bucket):
    assert request_upload(api, size=50 * 1024 * 1024 + 1).status_code == 400


@pytest.mark.parametrize("ct", ["", "text", "text/html; charset=utf-8", "../etc", "a/b\nX-Evil: 1"])
def test_upload_url_rejects_bad_content_type(api, ct, s3_bucket):
    assert request_upload(api, content_type=ct).status_code == 400


def test_quota_counts_ready_and_pending(api, alice, bob, settings, s3_bucket):
    settings.USER_QUOTA_BYTES = 1000
    make_file(alice, size=400, status=File.Status.READY)
    make_file(alice, size=300, status=File.Status.PENDING)
    make_file(bob, size=900)  # other users never count
    resp = request_upload(api, size=301)
    assert resp.status_code == 400
    assert resp.data["detail"] == "Storage quota exceeded."
    assert resp.data["used_bytes"] == 700
    assert request_upload(api, size=300).status_code == 201  # exactly at quota
    assert request_upload(api, size=1).status_code == 400  # pending upload now counts


def test_quota_default_is_500mb(settings):
    assert settings.USER_QUOTA_BYTES == 500 * 1024 * 1024
    assert settings.MAX_FILE_SIZE == 50 * 1024 * 1024


# --- confirm -----------------------------------------------------------------
def test_confirm_success_and_idempotent(api, s3_bucket):
    fid = request_upload(api, size=5).data["file"]["id"]
    f = File.objects.get(pk=fid)
    s3_bucket.put_object(Bucket=TEST_BUCKET, Key=f.s3_key, Body=b"12345")

    r1 = api.post(f"/api/files/{fid}/confirm/")
    assert r1.status_code == 200 and r1.data["status"] == "ready"
    r2 = api.post(f"/api/files/{fid}/confirm/")
    assert r2.status_code == 200 and r2.data["status"] == "ready"
    assert events("upload") == 1  # repeat call does not log twice


def test_confirm_missing_object(api, s3_bucket):
    fid = request_upload(api, size=5).data["file"]["id"]
    resp = api.post(f"/api/files/{fid}/confirm/")
    assert resp.status_code == 400
    assert File.objects.get(pk=fid).status == File.Status.PENDING
    assert events("upload") == 0


def test_confirm_size_mismatch_deletes_object_and_record(api, s3_bucket):
    fid = request_upload(api, size=5).data["file"]["id"]
    key = File.objects.get(pk=fid).s3_key
    s3_bucket.put_object(Bucket=TEST_BUCKET, Key=key, Body=b"1234567890")
    resp = api.post(f"/api/files/{fid}/confirm/")
    assert resp.status_code == 400
    assert not File.objects.filter(pk=fid).exists()
    with pytest.raises(ClientError):
        s3_bucket.head_object(Bucket=TEST_BUCKET, Key=key)
    assert events("upload") == 0


# --- list --------------------------------------------------------------------
def test_list_only_own_ready_files(api, alice, bob, s3_bucket):
    mine = make_file(alice, name="mine.txt")
    make_file(alice, status=File.Status.PENDING, name="pending.txt")
    make_file(bob, name="bobs.txt")
    resp = api.get("/api/files/")
    assert resp.status_code == 200
    assert [f["id"] for f in resp.data] == [str(mine.pk)]
    assert "s3_key" not in resp.data[0]


# --- download-url -------------------------------------------------------------
def test_download_url(api, alice, s3_bucket):
    f = make_file(alice, name='résumé "final"; v2.pdf')
    resp = api.get(f"/api/files/{f.pk}/download-url/")
    assert resp.status_code == 200
    assert resp.data["expires_in"] == 120
    url = urlparse(resp.data["url"])
    q = parse_qs(url.query)
    assert url.hostname == f"{TEST_BUCKET}.s3.ap-southeast-2.amazonaws.com"
    assert url.path == f"/{f.s3_key}"
    assert q["X-Amz-Expires"] == ["120"]
    assert q["X-Amz-Algorithm"] == ["AWS4-HMAC-SHA256"]
    disp = q["response-content-disposition"][0]
    assert disp.startswith('attachment; filename="r_sum_ _final__ v2.pdf"; ')
    assert disp.endswith("filename*=UTF-8''r%C3%A9sum%C3%A9%20%22final%22%3B%20v2.pdf")
    assert events("download") == 1


def test_content_disposition_is_header_safe():
    value = content_disposition('evil"\r\nSet-Cookie: x=1\\..\\a.txt')
    assert "\r" not in value and "\n" not in value
    fallback = value.split('filename="')[1].split('"')[0]
    assert '"' not in fallback and "\\" not in fallback
    assert unquote(value.split("filename*=UTF-8''")[1]) == 'evil"\r\nSet-Cookie: x=1_.._a.txt'


def test_download_url_pending_file_rejected(api, alice, s3_bucket):
    f = make_file(alice, status=File.Status.PENDING)
    assert api.get(f"/api/files/{f.pk}/download-url/").status_code == 409
    assert events("download") == 0


# --- delete ------------------------------------------------------------------
def test_delete_success(api, alice, s3_bucket):
    f = make_file(alice, name="gone.txt")
    s3_bucket.put_object(Bucket=TEST_BUCKET, Key=f.s3_key, Body=b"x" * 10)
    resp = api.delete(f"/api/files/{f.pk}/")
    assert resp.status_code == 204
    assert not File.objects.filter(pk=f.pk).exists()
    with pytest.raises(ClientError):
        s3_bucket.head_object(Bucket=TEST_BUCKET, Key=f.s3_key)
    log = ActivityLog.objects.get(event_type="delete")
    assert log.file is None and log.file_name == "gone.txt"  # history survives


def test_delete_s3_failure_keeps_record(api, alice, s3_bucket):
    f = make_file(alice)
    err = ClientError({"Error": {"Code": "InternalError", "Message": "boom"}}, "DeleteObject")
    with mock.patch.object(s3_bucket, "delete_object", side_effect=err):
        resp = api.delete(f"/api/files/{f.pk}/")
    assert resp.status_code == 502
    assert "boom" not in resp.content.decode()
    assert File.objects.filter(pk=f.pk).exists()
    assert events("delete") == 0


# --- ownership and auth ----------------------------------------------------------
@pytest.mark.parametrize(
    "method,path",
    [
        ("post", "/api/files/{id}/confirm/"),
        ("get", "/api/files/{id}/download-url/"),
        ("delete", "/api/files/{id}/"),
    ],
)
@pytest.mark.parametrize("status", [File.Status.READY, File.Status.PENDING])
def test_other_users_file_is_404(bob_api, alice, method, path, status, s3_bucket):
    f = make_file(alice, status=status)
    s3_bucket.put_object(Bucket=TEST_BUCKET, Key=f.s3_key, Body=b"x" * 10)
    resp = getattr(bob_api, method)(path.format(id=f.pk))
    assert resp.status_code == 404
    f.refresh_from_db()  # untouched
    assert f.status == status
    s3_bucket.head_object(Bucket=TEST_BUCKET, Key=f.s3_key)  # object still there
    assert ActivityLog.objects.count() == 0


@pytest.mark.parametrize(
    "method,path",
    [
        ("get", "/api/files/"),
        ("post", "/api/files/upload-url/"),
        ("post", "/api/files/{id}/confirm/"),
        ("get", "/api/files/{id}/download-url/"),
        ("delete", "/api/files/{id}/"),
    ],
)
def test_unauthenticated_rejected(alice, method, path, s3_bucket):
    f = make_file(alice)
    resp = getattr(APIClient(), method)(path.format(id=f.pk))
    assert resp.status_code == 401
    assert File.objects.filter(pk=f.pk).exists()


# --- cleanup_pending ---------------------------------------------------------------
def test_cleanup_pending(alice, s3_bucket, capsys):
    old = make_file(alice, status=File.Status.PENDING)
    recent = make_file(alice, status=File.Status.PENDING)
    old_ready = make_file(alice, status=File.Status.READY)
    for f in (old, recent, old_ready):
        s3_bucket.put_object(Bucket=TEST_BUCKET, Key=f.s3_key, Body=b"x" * 10)
    two_hours_ago = timezone.now() - timedelta(hours=2)
    File.objects.filter(pk__in=[old.pk, old_ready.pk]).update(created_at=two_hours_ago)
    File.objects.filter(pk=recent.pk).update(created_at=timezone.now() - timedelta(minutes=59))

    call_command("cleanup_pending")

    assert "Removed 1 pending file(s); 0 failed." in capsys.readouterr().out
    assert set(File.objects.values_list("pk", flat=True)) == {recent.pk, old_ready.pk}
    with pytest.raises(ClientError):
        s3_bucket.head_object(Bucket=TEST_BUCKET, Key=old.s3_key)
    s3_bucket.head_object(Bucket=TEST_BUCKET, Key=recent.s3_key)
    s3_bucket.head_object(Bucket=TEST_BUCKET, Key=old_ready.s3_key)


def test_cleanup_pending_keeps_record_when_s3_fails(alice, s3_bucket):
    old = make_file(alice, status=File.Status.PENDING)
    File.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(hours=2))
    err = ClientError({"Error": {"Code": "InternalError", "Message": "boom"}}, "DeleteObject")
    with mock.patch.object(s3_bucket, "delete_object", side_effect=err):
        with pytest.raises(CommandError):
            call_command("cleanup_pending")
    assert File.objects.filter(pk=old.pk).exists()


def test_cleanup_pending_dry_run(alice, s3_bucket, capsys):
    old = make_file(alice, status=File.Status.PENDING)
    File.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(hours=2))
    call_command("cleanup_pending", "--dry-run")
    assert "Would remove 1 pending file(s)." in capsys.readouterr().out
    assert File.objects.filter(pk=old.pk).exists()

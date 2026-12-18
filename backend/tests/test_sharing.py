import secrets
import threading
import uuid
from datetime import timedelta
from unittest import mock
from urllib.parse import parse_qs, urlparse

import pytest
import requests
from botocore.exceptions import ClientError
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import check_password, make_password
from django.db import connections
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework.throttling import ScopedRateThrottle

from files.models import File
from sharing.models import ActivityLog, ShareLink

from .conftest import TEST_BUCKET

User = get_user_model()
PW = "Tr0ub4dor&3-horse-staple"
LINK_PASSWORD = "open sesame 42"
pytestmark = pytest.mark.django_db


# --- helpers -----------------------------------------------------------------
@pytest.fixture
def alice(db):
    return User.objects.create_user(username="alice", email="alice@example.com", password=PW)


@pytest.fixture
def bob(db):
    return User.objects.create_user(username="bob", email="bob@example.com", password=PW)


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


def make_file(owner, size=10, status=File.Status.READY, name="report.pdf"):
    fid = uuid.uuid4()
    return File.objects.create(
        id=fid, owner=owner, original_name=name, s3_key=f"users/{owner.pk}/{fid}",
        size=size, content_type="application/pdf", status=status,
    )


def make_share(file, password=None, **kwargs):
    return ShareLink.objects.create(
        file=file,
        token=secrets.token_urlsafe(32),
        password_hash=make_password(password) if password else "",
        **kwargs,
    )


def info_url(share):
    return f"/api/public/{share.token}/"


def download_url(share):
    return f"/api/public/{share.token}/download/"


def post_download(share, password=None, client=None, **extra):
    body = {} if password is None else {"password": password}
    return (client or APIClient()).post(download_url(share), body, format="json", **extra)


def events(event_type):
    return ActivityLog.objects.filter(event_type=event_type)


def future(hours=1):
    return (timezone.now() + timedelta(hours=hours)).isoformat()


# --- create ------------------------------------------------------------------
def test_create_share_defaults(api, alice):
    f = make_file(alice)
    resp = api.post(f"/api/files/{f.pk}/shares/", {}, format="json")
    assert resp.status_code == 201, resp.data
    data = resp.data
    assert len(data["token"]) == 43  # token_urlsafe(32)
    assert data["path"] == f"/s/{data['token']}"
    assert data["has_password"] is False
    assert data["max_downloads"] is None and data["expires_at"] is None
    assert data["download_count"] == 0 and data["is_active"] is True
    share = ShareLink.objects.get(pk=data["id"])
    assert share.token == data["token"] and share.file == f and share.password_hash == ""
    log = events("share_created").get()
    assert log.user == alice and log.file == f and log.share_link == share
    assert log.file_name == "report.pdf" and log.ip_address == "127.0.0.1"


def test_tokens_are_unique(api, alice):
    f = make_file(alice)
    tokens = {api.post(f"/api/files/{f.pk}/shares/", {}, format="json").data["token"] for _ in range(5)}
    assert len(tokens) == 5


def test_create_share_with_password_stores_only_a_hash(api, alice):
    f = make_file(alice)
    resp = api.post(
        f"/api/files/{f.pk}/shares/",
        {"password": LINK_PASSWORD, "max_downloads": 3, "expires_at": future(2)},
        format="json",
    )
    assert resp.status_code == 201, resp.data
    assert resp.data["has_password"] is True and resp.data["max_downloads"] == 3
    body = resp.content.decode()
    assert LINK_PASSWORD not in body and "pbkdf2_" not in body
    assert "password" not in resp.data and "password_hash" not in resp.data
    share = ShareLink.objects.get(pk=resp.data["id"])
    assert share.password_hash != LINK_PASSWORD and share.password_hash.startswith("pbkdf2_")
    assert check_password(LINK_PASSWORD, share.password_hash)


@pytest.mark.parametrize(
    "payload,field",
    [
        ({"expires_at": "2000-01-01T00:00:00Z"}, "expires_at"),
        ({"max_downloads": 0}, "max_downloads"),
        ({"max_downloads": -5}, "max_downloads"),
        ({"max_downloads": 10**12}, "max_downloads"),
        ({"password": ""}, "password"),
        ({"password": "x" * 129}, "password"),
        ({"expires_at": "not-a-date"}, "expires_at"),
    ],
)
def test_create_share_validation(api, alice, payload, field):
    f = make_file(alice)
    resp = api.post(f"/api/files/{f.pk}/shares/", payload, format="json")
    assert resp.status_code == 400 and field in resp.data
    assert ShareLink.objects.count() == 0 and events("share_created").count() == 0


def test_create_share_rejects_pending_file(api, alice):
    f = make_file(alice, status=File.Status.PENDING)
    resp = api.post(f"/api/files/{f.pk}/shares/", {}, format="json")
    assert resp.status_code == 409
    assert ShareLink.objects.count() == 0


# --- list --------------------------------------------------------------------
def test_list_shares(api, alice):
    f, other = make_file(alice), make_file(alice, name="other.txt")
    plain = make_share(f)
    locked = make_share(f, password=LINK_PASSWORD, max_downloads=2)
    make_share(other)
    resp = api.get(f"/api/files/{f.pk}/shares/")
    assert resp.status_code == 200
    by_id = {s["id"]: s for s in resp.data}
    assert set(by_id) == {str(plain.pk), str(locked.pk)}
    assert by_id[str(plain.pk)]["has_password"] is False
    assert by_id[str(locked.pk)]["has_password"] is True
    body = resp.content.decode()
    assert "pbkdf2_" not in body and "password_hash" not in body and LINK_PASSWORD not in body


# --- revoke ------------------------------------------------------------------
def test_revoke_and_repeat_is_safe(api, alice):
    f = make_file(alice)
    share = make_share(f)
    r1 = api.post(f"/api/shares/{share.pk}/revoke/")
    assert r1.status_code == 200 and r1.data["is_active"] is False
    r2 = api.post(f"/api/shares/{share.pk}/revoke/")
    assert r2.status_code == 200 and r2.data["is_active"] is False
    share.refresh_from_db()
    assert share.is_active is False
    assert events("share_revoked").count() == 1  # repeat did not log again
    assert events("share_revoked").get().user == alice
    assert APIClient().get(info_url(share)).status_code == 404


# --- ownership and auth ----------------------------------------------------------
def test_other_users_file_and_link_are_404(bob_api, alice):
    f = make_file(alice)
    share = make_share(f)
    assert bob_api.post(f"/api/files/{f.pk}/shares/", {}, format="json").status_code == 404
    assert bob_api.get(f"/api/files/{f.pk}/shares/").status_code == 404
    assert bob_api.post(f"/api/shares/{share.pk}/revoke/").status_code == 404
    share.refresh_from_db()
    assert share.is_active is True
    assert ShareLink.objects.count() == 1 and ActivityLog.objects.count() == 0


def test_unknown_ids_are_404(api):
    missing = uuid.uuid4()
    assert api.get(f"/api/files/{missing}/shares/").status_code == 404
    assert api.post(f"/api/shares/{missing}/revoke/").status_code == 404


@pytest.mark.parametrize(
    "method,path",
    [
        ("post", "/api/files/{f}/shares/"),
        ("get", "/api/files/{f}/shares/"),
        ("post", "/api/shares/{s}/revoke/"),
        ("get", "/api/activity/"),
    ],
)
def test_owner_endpoints_require_auth(alice, method, path):
    f = make_file(alice)
    s = make_share(f)
    resp = getattr(APIClient(), method)(path.format(f=f.pk, s=s.pk))
    assert resp.status_code == 401


# --- public info -------------------------------------------------------------------
def test_public_info_is_minimal(alice):
    f = make_file(alice, size=1234, name="plans.pdf")
    exp = timezone.now() + timedelta(days=1)
    plain, locked = make_share(f, expires_at=exp), make_share(f, password=LINK_PASSWORD)
    r1 = APIClient().get(info_url(plain))
    assert r1.status_code == 200
    assert set(r1.data) == {"name", "size", "password_required", "expires_at"}
    assert r1.data["name"] == "plans.pdf" and r1.data["size"] == 1234
    assert r1.data["password_required"] is False and r1.data["expires_at"] is not None
    assert APIClient().get(info_url(locked)).data["password_required"] is True


def test_public_responses_never_leak_owner_or_hash(alice):
    f = make_file(alice)
    locked = make_share(f, password=LINK_PASSWORD, max_downloads=1)
    client = APIClient()
    texts = [
        client.get(info_url(locked)).content.decode(),
        client.post(download_url(locked), {"password": "wrong"}, format="json").content.decode(),
    ]
    for text in texts:
        for secret in ("alice", "alice@example.com", locked.password_hash, "pbkdf2_", str(alice.pk)):
            assert secret not in text


def test_unknown_revoked_expired_and_pending_links_look_identical(alice):
    ready, pending = make_file(alice), make_file(alice, status=File.Status.PENDING)
    revoked = make_share(ready, is_active=False)
    expired = make_share(ready, expires_at=timezone.now() - timedelta(hours=1))
    not_ready = make_share(pending)
    unknown = mock.Mock(token=secrets.token_urlsafe(32))
    client = APIClient()
    for share in (revoked, expired, not_ready, unknown):
        for resp in (client.get(info_url(share)), client.post(download_url(share), {}, format="json")):
            assert resp.status_code == 404
            assert resp.json() == {"detail": "Not found."}


def test_overlong_token_is_404(alice):
    assert APIClient().get("/api/public/" + "a" * 500 + "/").status_code == 404


def test_public_endpoints_ignore_a_bogus_authorization_header(alice):
    share = make_share(make_file(alice))
    resp = APIClient().get(info_url(share), HTTP_AUTHORIZATION="Bearer not-a-real-token")
    assert resp.status_code == 200


# --- public download -------------------------------------------------------------------
def test_download_success(alice, s3_bucket):
    f = make_file(alice, name="Plan.pdf")
    share = make_share(f)
    resp = post_download(share)
    assert resp.status_code == 200
    assert resp.data["expires_in"] == 120
    url = urlparse(resp.data["url"])
    q = parse_qs(url.query)
    assert url.hostname == f"{TEST_BUCKET}.s3.ap-southeast-2.amazonaws.com"
    assert url.path == f"/{f.s3_key}" and q["X-Amz-Expires"] == ["120"]
    assert "attachment" in q["response-content-disposition"][0]
    share.refresh_from_db()
    assert share.download_count == 1
    log = events("share_download").get()
    assert log.user is None and log.file == f and log.share_link == share
    assert log.file_name == "Plan.pdf" and log.ip_address == "127.0.0.1"


def test_full_flow_create_download_revoke(api, alice, s3_bucket):
    f = make_file(alice, size=11)
    s3_bucket.put_object(Bucket=TEST_BUCKET, Key=f.s3_key, Body=b"hello world")
    created = api.post(f"/api/files/{f.pk}/shares/", {"max_downloads": 1}, format="json").data
    visitor = APIClient()
    assert visitor.get(f"/api/public/{created['token']}/").status_code == 200
    dl = visitor.post(f"/api/public/{created['token']}/download/", {}, format="json")
    assert requests.get(dl.data["url"], timeout=5).content == b"hello world"
    assert visitor.post(f"/api/public/{created['token']}/download/", {}, format="json").status_code == 410
    api.post(f"/api/shares/{created['id']}/revoke/")
    assert visitor.get(f"/api/public/{created['token']}/").status_code == 404


def test_expired_link_cannot_download(alice, s3_bucket):
    share = make_share(make_file(alice), expires_at=timezone.now() - timedelta(seconds=1))
    assert post_download(share).status_code == 404
    share.refresh_from_db()
    assert share.download_count == 0 and events("share_download").count() == 0


def test_revoked_link_cannot_download(alice, s3_bucket):
    share = make_share(make_file(alice), is_active=False)
    assert post_download(share).status_code == 404
    assert events("share_download").count() == 0


def test_deleting_the_file_removes_its_links(alice, s3_bucket):
    f = make_file(alice)
    share = make_share(f)
    f.delete()
    assert post_download(share).status_code == 404


def test_missing_and_wrong_password_are_403_and_logged(alice, s3_bucket):
    f = make_file(alice)
    share = make_share(f, password=LINK_PASSWORD)
    for attempt in (None, "", "wrong password"):
        resp = post_download(share, password=attempt)
        assert resp.status_code == 403
        assert "url" not in resp.data
    assert events("share_password_failed").count() == 3
    log = events("share_password_failed").first()
    assert log.user is None and log.file == f and log.share_link == share
    assert events("share_download").count() == 0


def test_correct_password_downloads(alice, s3_bucket):
    share = make_share(make_file(alice), password=LINK_PASSWORD)
    resp = post_download(share, password=LINK_PASSWORD)
    assert resp.status_code == 200 and "url" in resp.data
    assert events("share_password_failed").count() == 0


def test_failed_passwords_do_not_use_up_downloads(alice, s3_bucket):
    share = make_share(make_file(alice), password=LINK_PASSWORD, max_downloads=1)
    for _ in range(3):
        assert post_download(share, password="nope").status_code == 403
    share.refresh_from_db()
    assert share.download_count == 0
    assert post_download(share, password=LINK_PASSWORD).status_code == 200  # still has its one
    assert post_download(share, password=LINK_PASSWORD).status_code == 410
    share.refresh_from_db()
    assert share.download_count == 1


def test_download_limit_reached(alice, s3_bucket):
    share = make_share(make_file(alice), max_downloads=2)
    assert [post_download(share).status_code for _ in range(4)] == [200, 200, 410, 410]
    share.refresh_from_db()
    assert share.download_count == 2
    assert events("share_download").count() == 2  # refused attempts are not downloads
    assert APIClient().get(info_url(share)).status_code == 200  # the page itself still shows


def test_wrong_password_on_exhausted_link_does_not_reveal_it_is_exhausted(alice, s3_bucket):
    share = make_share(make_file(alice), password=LINK_PASSWORD, max_downloads=1)
    assert post_download(share, password=LINK_PASSWORD).status_code == 200
    assert post_download(share, password="wrong").status_code == 403
    assert post_download(share, password=LINK_PASSWORD).status_code == 410


def test_unlimited_link_keeps_counting(alice, s3_bucket):
    share = make_share(make_file(alice))
    assert all(post_download(share).status_code == 200 for _ in range(3))
    share.refresh_from_db()
    assert share.download_count == 3


def test_storage_error_does_not_burn_a_download(alice, s3_bucket):
    share = make_share(make_file(alice), max_downloads=1)
    err = ClientError({"Error": {"Code": "InternalError", "Message": "boom"}}, "GetObject")
    with mock.patch("files.s3.presigned_download", side_effect=err):
        resp = post_download(share)
    assert resp.status_code == 502 and "boom" not in resp.content.decode()
    share.refresh_from_db()
    assert share.download_count == 0 and events("share_download").count() == 0
    assert post_download(share).status_code == 200  # the one allowed download is still there


@pytest.mark.django_db(transaction=True)
def test_concurrent_downloads_never_exceed_the_limit(alice, s3_bucket):
    """20 simultaneous visitors, limit 5: exactly 5 succeed (real threads, real PostgreSQL)."""
    share = make_share(make_file(alice), max_downloads=5)
    total = 20
    barrier = threading.Barrier(total)
    statuses, errors = [], []

    def visitor():
        try:
            client = APIClient()
            barrier.wait(timeout=15)  # release every thread at the same moment
            statuses.append(client.post(download_url(share), {}, format="json").status_code)
        except Exception as exc:  # pragma: no cover - reported by the assertion below
            errors.append(repr(exc))
        finally:
            connections.close_all()  # each thread opened its own DB connection

    # Lift the per-IP limit only for this test: all threads share 127.0.0.1.
    rates = {"public": "1000/minute", "auth": "1000/minute"}
    with mock.patch.object(ScopedRateThrottle, "THROTTLE_RATES", rates):
        threads = [threading.Thread(target=visitor) for _ in range(total)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=60)

    assert errors == []
    assert sorted(statuses) == [200] * 5 + [410] * (total - 5)
    share.refresh_from_db()
    assert share.download_count == 5
    assert events("share_download").count() == 5


# --- throttling ---------------------------------------------------------------------------
def test_public_info_is_throttled_per_ip_and_ignores_forged_forwarded_for():
    client = APIClient()
    ghost = "/api/public/" + secrets.token_urlsafe(32) + "/"
    for i in range(10):  # a different forged X-Forwarded-For each time must not help
        assert client.get(ghost, HTTP_X_FORWARDED_FOR=f"203.0.113.{i}").status_code == 404
    blocked = client.get(ghost, HTTP_X_FORWARDED_FOR="203.0.113.99")
    assert blocked.status_code == 429 and "Retry-After" in blocked
    other_ip = client.get(ghost, REMOTE_ADDR="198.51.100.7")
    assert other_ip.status_code == 404  # a different client address has its own allowance


def test_public_download_is_throttled(alice, s3_bucket):
    share = make_share(make_file(alice))
    codes = [post_download(share).status_code for _ in range(11)]
    assert codes == [200] * 10 + [429]


def test_login_is_throttled(alice):
    client = APIClient()
    bad = {"username": "alice", "password": "wrong-password"}
    assert [client.post("/api/auth/token/", bad, format="json").status_code for _ in range(10)] == [401] * 10
    assert client.post("/api/auth/token/", bad, format="json").status_code == 429
    good = {"username": "alice", "password": PW}
    assert client.post("/api/auth/token/", good, format="json").status_code == 429  # even valid ones


def test_register_is_throttled(db):
    client = APIClient()
    weak = {"username": "someone", "password": "123"}
    assert [client.post("/api/auth/register/", weak, format="json").status_code for _ in range(10)] == [400] * 10
    assert client.post("/api/auth/register/", weak, format="json").status_code == 429


def test_authenticated_api_is_not_throttled(api):
    assert all(api.get("/api/auth/me/").status_code == 200 for _ in range(15))


# --- activity -----------------------------------------------------------------------------
def test_activity_is_newest_first(api, alice):
    now = timezone.now()
    for i, name in enumerate(["oldest", "middle", "newest"]):
        row = ActivityLog.objects.create(user=alice, file_name=name, event_type="upload")
        ActivityLog.objects.filter(pk=row.pk).update(created_at=now - timedelta(hours=3 - i))
    resp = api.get("/api/activity/")
    assert resp.status_code == 200
    assert [r["file_name"] for r in resp.data["results"]] == ["newest", "middle", "oldest"]
    assert set(resp.data["results"][0]) == {
        "id", "event_type", "file_name", "file", "share_link", "ip_address", "created_at",
    }


def test_activity_is_paginated(api, alice):
    for i in range(5):
        ActivityLog.objects.create(user=alice, file_name=f"f{i}", event_type="upload")
    page1 = api.get("/api/activity/?page_size=2").data
    assert page1["count"] == 5 and len(page1["results"]) == 2 and page1["next"] and not page1["previous"]
    page3 = api.get("/api/activity/?page_size=2&page=3").data
    assert len(page3["results"]) == 1 and page3["next"] is None
    assert len(api.get("/api/activity/").data["results"]) == 5  # default page size is 50
    assert len(api.get("/api/activity/?page_size=1000").data["results"]) == 5  # capped, no error


def test_activity_shows_own_events_and_visitor_events_on_own_files_only(api, bob_api, alice, bob, s3_bucket):
    mine, theirs = make_file(alice), make_file(bob, name="bobs.txt")
    my_share, bob_share = make_share(mine), make_share(theirs)
    ActivityLog.objects.create(user=bob, file=theirs, file_name="bobs.txt", event_type="upload")
    assert post_download(my_share).status_code == 200  # anonymous visitor on alice's file
    assert post_download(bob_share).status_code == 200  # anonymous visitor on bob's file
    api.post(f"/api/shares/{my_share.pk}/revoke/")

    alice_types = [(r["event_type"], r["file_name"]) for r in api.get("/api/activity/").data["results"]]
    assert alice_types == [("share_revoked", "report.pdf"), ("share_download", "report.pdf")]
    bob_types = {(r["event_type"], r["file_name"]) for r in bob_api.get("/api/activity/").data["results"]}
    assert bob_types == {("upload", "bobs.txt"), ("share_download", "bobs.txt")}


def test_activity_history_survives_file_deletion(api, alice):
    f = make_file(alice, name="gone.txt")
    ActivityLog.objects.create(user=alice, file=f, file_name="gone.txt", event_type="upload")
    f.delete()
    row = api.get("/api/activity/").data["results"][0]
    assert row["file"] is None and row["file_name"] == "gone.txt"

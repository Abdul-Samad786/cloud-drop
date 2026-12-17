#!/usr/bin/env python3
"""End-to-end smoke test against a RUNNING CloudDrop server and REAL S3.

Prerequisites: the backend is running (e.g. `python manage.py runserver`) with
AWS_STORAGE_BUCKET set and AWS credentials available to the server through the
default credential chain (e.g. AWS_PROFILE=clouddrop-dev).

This script itself needs no AWS credentials: it only talks to the CloudDrop API
and to the presigned URLs the API returns. It uses the standard library only.

It never prints tokens, passwords or signed URLs. Each step prints PASS/FAIL.

Usage:
    python scripts/smoke_test.py [--base-url http://127.0.0.1:8000]
"""
import argparse
import json
import secrets
import sys
import urllib.error
import urllib.request
import uuid
from urllib.parse import quote, urlparse

TIMEOUT = 20


class StepFailed(Exception):
    pass


def http(method, url, *, data=None, headers=None):
    """Return (status, body_bytes). Never raises for HTTP error statuses."""
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read()


def api(base, method, path, *, token=None, payload=None):
    headers = {"Accept": "application/json"}
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    status, body = http(method, base.rstrip("/") + path, data=data, headers=headers)
    try:
        parsed = json.loads(body) if body else None
    except ValueError:
        parsed = None
    return status, parsed


def multipart(fields, file_field, filename, content, content_type):
    boundary = "----clouddrop" + secrets.token_hex(12)
    parts = []
    for name, value in fields.items():
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode()
        )
    # S3 requires the file to be the last field.
    parts.append(
        (
            f'--{boundary}\r\nContent-Disposition: form-data; name="{file_field}"; '
            f'filename="{filename}"\r\nContent-Type: {content_type}\r\n\r\n'
        ).encode()
        + content
        + b"\r\n"
    )
    parts.append(f"--{boundary}--\r\n".encode())
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def expect(status, wanted, what):
    if status not in wanted:
        raise StepFailed(f"{what}: HTTP {status}, expected {sorted(wanted)}")


def run(base):
    """Yield (step_name, callable) pairs sharing state through `ctx`."""
    ctx = {
        "username": f"smoke_{uuid.uuid4().hex[:10]}",
        "password": "Sm0ke!" + secrets.token_urlsafe(18),
        "content": b"CloudDrop smoke test " + secrets.token_bytes(32),
        "name": "smoke test é.bin",
        "content_type": "application/octet-stream",
    }

    def register():
        status, _ = api(base, "POST", "/api/auth/register/",
                        payload={"username": ctx["username"], "password": ctx["password"]})
        expect(status, {201}, "register")

    def login():
        status, body = api(base, "POST", "/api/auth/token/",
                           payload={"username": ctx["username"], "password": ctx["password"]})
        expect(status, {200}, "token")
        ctx["token"] = body["access"]

    def upload_url():
        status, body = api(base, "POST", "/api/files/upload-url/", token=ctx["token"], payload={
            "name": ctx["name"], "size": len(ctx["content"]), "content_type": ctx["content_type"],
        })
        expect(status, {201}, "upload-url")
        ctx["file_id"] = body["file"]["id"]
        ctx["upload"] = body["upload"]

    def upload_to_s3():
        up = ctx["upload"]
        data, ctype = multipart(up["fields"], "file", "upload.bin", ctx["content"], ctx["content_type"])
        status, _ = http("POST", up["url"], data=data, headers={"Content-Type": ctype})
        expect(status, {200, 201, 204}, "S3 presigned POST")

    def confirm():
        status, body = api(base, "POST", f"/api/files/{ctx['file_id']}/confirm/", token=ctx["token"])
        expect(status, {200}, "confirm")
        if body.get("status") != "ready":
            raise StepFailed("confirm: file not ready")

    def listed():
        status, body = api(base, "GET", "/api/files/", token=ctx["token"])
        expect(status, {200}, "list")
        if ctx["file_id"] not in [f["id"] for f in body]:
            raise StepFailed("list: uploaded file missing")

    def download_and_compare():
        status, body = api(base, "GET", f"/api/files/{ctx['file_id']}/download-url/", token=ctx["token"])
        expect(status, {200}, "download-url")
        status, data = http("GET", body["url"])
        expect(status, {200}, "S3 presigned GET")
        if data != ctx["content"]:
            raise StepFailed(f"download: bytes differ ({len(data)} vs {len(ctx['content'])})")

    def unsigned_url_forbidden():
        u = urlparse(ctx["upload"]["url"])
        unsigned = f"{u.scheme}://{u.netloc}/{quote(ctx['upload']['fields']['key'])}"
        status, _ = http("GET", unsigned)
        expect(status, {403}, "unsigned object URL")

    def delete():
        status, _ = api(base, "DELETE", f"/api/files/{ctx['file_id']}/", token=ctx["token"])
        expect(status, {204}, "delete")
        status, _ = api(base, "GET", f"/api/files/{ctx['file_id']}/download-url/", token=ctx["token"])
        expect(status, {404}, "download-url after delete")

    return [
        ("register random user", register),
        ("obtain JWT", login),
        ("request presigned upload", upload_url),
        ("upload bytes directly to S3", upload_to_s3),
        ("confirm upload", confirm),
        ("file appears in list", listed),
        ("download and compare bytes", download_and_compare),
        ("unsigned object URL returns 403", unsigned_url_forbidden),
        ("delete file", delete),
    ]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    args = parser.parse_args()

    failed = False
    for name, step in run(args.base_url):
        if failed:
            print(f"SKIP  {name}")
            continue
        try:
            step()
            print(f"PASS  {name}")
        except StepFailed as exc:
            print(f"FAIL  {name}: {exc}")
            failed = True
        except (urllib.error.URLError, OSError, KeyError, TypeError, ValueError) as exc:
            # Exception type only: messages could contain URLs.
            print(f"FAIL  {name}: {type(exc).__name__}")
            failed = True

    print("RESULT: " + ("FAIL" if failed else "PASS"))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

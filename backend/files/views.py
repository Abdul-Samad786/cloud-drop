import ipaddress
import logging
import uuid

from botocore.exceptions import BotoCoreError, ClientError
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Sum
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from sharing.models import ActivityLog

from . import s3
from .models import File
from .serializers import FileSerializer, UploadRequestSerializer

logger = logging.getLogger(__name__)
User = get_user_model()

STORAGE_ERRORS = (ClientError, BotoCoreError)


def storage_error_response():
    return Response(
        {"detail": "Storage service error. Please try again."},
        status=status.HTTP_502_BAD_GATEWAY,
    )


def client_ip(request):
    """The client's IP address for the activity log.

    Same rule as DRF throttling (REST_FRAMEWORK["NUM_PROXIES"]): with TRUST_PROXY_HEADERS
    take the last X-Forwarded-For entry, which our Nginx sets to the real client address;
    otherwise (or if that value is missing or not an IP) use REMOTE_ADDR.
    """
    remote = request.META.get("REMOTE_ADDR") or None
    if not settings.TRUST_PROXY_HEADERS:
        return remote
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
    candidate = forwarded.split(",")[-1].strip()
    try:
        return str(ipaddress.ip_address(candidate))
    except ValueError:
        return remote


def log_event(request, event_type, file):
    ActivityLog.objects.create(
        user=request.user,
        file=file,
        file_name=file.original_name,
        event_type=event_type,
        ip_address=client_ip(request),
    )


def own_file_or_404(request, pk, queryset=None):
    """Another user's file is indistinguishable from a missing one."""
    qs = queryset if queryset is not None else File.objects.all()
    return get_object_or_404(qs, pk=pk, owner=request.user)


class FileListView(APIView):
    def get(self, request):
        files = File.objects.filter(owner=request.user, status=File.Status.READY)
        return Response(FileSerializer(files, many=True).data)


class UploadURLView(APIView):
    def post(self, request):
        serializer = UploadRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        size = data["size"]

        try:
            with transaction.atomic():
                # Serialise concurrent upload requests from the same user so two
                # requests cannot both pass the quota check.
                User.objects.select_for_update().get(pk=request.user.pk)
                used = (
                    File.objects.filter(
                        owner=request.user,
                        status__in=[File.Status.PENDING, File.Status.READY],
                    ).aggregate(total=Sum("size"))["total"]
                    or 0
                )
                if used + size > settings.USER_QUOTA_BYTES:
                    return Response(
                        {
                            "detail": "Storage quota exceeded.",
                            "quota_bytes": settings.USER_QUOTA_BYTES,
                            "used_bytes": used,
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                file_id = uuid.uuid4()
                key = s3.build_object_key(request.user.pk, file_id)
                file = File.objects.create(
                    id=file_id,
                    owner=request.user,
                    original_name=data["name"],
                    s3_key=key,
                    size=size,
                    content_type=data["content_type"],
                    status=File.Status.PENDING,
                )
                # Signing is local (no network call). Doing it inside the
                # transaction means a signing failure leaves no pending record.
                upload = s3.presigned_upload(key, size, data["content_type"])
        except STORAGE_ERRORS:
            logger.exception("Could not create presigned upload")
            return storage_error_response()

        return Response(
            {
                "file": FileSerializer(file).data,
                "upload": {"url": upload["url"], "fields": upload["fields"]},
                "expires_in": s3.UPLOAD_URL_EXPIRES,
            },
            status=status.HTTP_201_CREATED,
        )


class ConfirmUploadView(APIView):
    def post(self, request, pk):
        with transaction.atomic():
            # Row lock makes concurrent/repeated confirms of the same file safe.
            file = own_file_or_404(request, pk, File.objects.select_for_update())
            if file.status == File.Status.READY:
                return Response(FileSerializer(file).data)  # idempotent, no second log

            try:
                head = s3.head_object(file.s3_key)
            except ClientError as exc:
                if s3.is_not_found(exc):
                    return Response(
                        {"detail": "Upload not found in storage."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                logger.exception("head_object failed for file %s", file.pk)
                return storage_error_response()
            except BotoCoreError:
                logger.exception("head_object failed for file %s", file.pk)
                return storage_error_response()

            if head["ContentLength"] != file.size:
                try:
                    s3.delete_object(file.s3_key)
                except STORAGE_ERRORS:
                    # Keep the pending record; cleanup_pending will retry later.
                    logger.exception("Could not delete mismatched object for file %s", file.pk)
                    return storage_error_response()
                file.delete()
                return Response(
                    {"detail": "Uploaded size does not match the declared size."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            file.status = File.Status.READY
            file.save(update_fields=["status"])
            log_event(request, ActivityLog.EventType.UPLOAD, file)
        return Response(FileSerializer(file).data)


class DownloadURLView(APIView):
    def get(self, request, pk):
        file = own_file_or_404(request, pk)
        if file.status != File.Status.READY:
            return Response({"detail": "File is not ready."}, status=status.HTTP_409_CONFLICT)
        try:
            url = s3.presigned_download(file.s3_key, file.original_name)
        except STORAGE_ERRORS:
            logger.exception("Could not presign download for file %s", file.pk)
            return storage_error_response()
        log_event(request, ActivityLog.EventType.DOWNLOAD, file)
        return Response({"url": url, "expires_in": s3.DOWNLOAD_URL_EXPIRES})


class FileDetailView(APIView):
    def delete(self, request, pk):
        file = own_file_or_404(request, pk)
        try:
            s3.delete_object(file.s3_key)
        except STORAGE_ERRORS:
            logger.exception("Could not delete object for file %s", file.pk)
            return storage_error_response()  # record kept so the user can retry
        with transaction.atomic():
            log_event(request, ActivityLog.EventType.DELETE, file)
            file.delete()  # ActivityLog.file -> NULL, file_name snapshot remains
        return Response(status=status.HTTP_204_NO_CONTENT)

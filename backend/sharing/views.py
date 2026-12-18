import logging
import secrets

from django.contrib.auth.hashers import check_password, make_password
from django.db import transaction
from django.db.models import F, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from files import s3
from files.models import File
from files.views import STORAGE_ERRORS, own_file_or_404, storage_error_response

from .models import ActivityLog, ShareLink
from .serializers import (
    ActivitySerializer,
    CreateShareSerializer,
    PublicDownloadSerializer,
    ShareLinkSerializer,
)
from .services import record_activity

logger = logging.getLogger(__name__)
Event = ActivityLog.EventType


# --------------------------------------------------------------------------- owner endpoints
class FileShareListCreateView(APIView):
    """GET lists a file's links; POST creates one. Owner only (others get 404)."""

    def get(self, request, pk):
        file = own_file_or_404(request, pk)
        return Response(ShareLinkSerializer(file.share_links.all(), many=True).data)

    def post(self, request, pk):
        file = own_file_or_404(request, pk)
        serializer = CreateShareSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if file.status != File.Status.READY:
            return Response({"detail": "File is not ready."}, status=status.HTTP_409_CONFLICT)

        data = serializer.validated_data
        password = data.get("password")
        with transaction.atomic():
            share = ShareLink.objects.create(
                file=file,
                token=secrets.token_urlsafe(32),
                password_hash=make_password(password) if password else "",
                expires_at=data.get("expires_at"),
                max_downloads=data.get("max_downloads"),
            )
            record_activity(
                request, Event.SHARE_CREATED, file, share_link=share, user=request.user
            )
        return Response(ShareLinkSerializer(share).data, status=status.HTTP_201_CREATED)


class RevokeShareView(APIView):
    def post(self, request, pk):
        with transaction.atomic():
            # Row lock: two simultaneous revokes must log "share_revoked" only once.
            share = get_object_or_404(
                ShareLink.objects.select_for_update(of=("self",)).select_related("file"),
                pk=pk,
                file__owner=request.user,  # another user's link is indistinguishable from none
            )
            if share.is_active:
                share.is_active = False
                share.save(update_fields=["is_active"])
                record_activity(
                    request, Event.SHARE_REVOKED, share.file, share_link=share, user=request.user
                )
        return Response(ShareLinkSerializer(share).data)


class ActivityPagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 100


class ActivityListView(generics.ListAPIView):
    """The caller's own actions, plus anonymous visitor events on the caller's files."""

    serializer_class = ActivitySerializer
    pagination_class = ActivityPagination

    def get_queryset(self):
        user = self.request.user
        return ActivityLog.objects.filter(
            Q(user=user) | Q(file__owner=user) | Q(share_link__file__owner=user)
        ).order_by("-created_at", "-id")


# --------------------------------------------------------------------------- public endpoints
def not_found():
    # One body for unknown, revoked, expired and not-ready links: nothing to tell them apart.
    return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)


def usable_share_or_none(token):
    if len(token) > 64:  # longer than any token we issue; skip the query
        return None
    share = ShareLink.objects.select_related("file").filter(token=token).first()
    if (
        share is None
        or not share.is_active
        or share.is_expired
        or share.file.status != File.Status.READY
    ):
        return None
    return share


class PublicBase(APIView):
    authentication_classes = []  # a stale or bogus Authorization header must not matter
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "public"


class PublicShareInfoView(PublicBase):
    def get(self, request, token):
        share = usable_share_or_none(token)
        if share is None:
            return not_found()
        # Deliberately minimal: no owner, no ids, no download counters.
        return Response(
            {
                "name": share.file.original_name,
                "size": share.file.size,
                "password_required": share.has_password,
                "expires_at": share.expires_at,
            }
        )


def claim_download(share) -> int:
    """Count one download with a single atomic UPDATE; returns rows changed (0 or 1).

    The limit, expiry and active checks live in the WHERE clause, so under concurrency
    PostgreSQL re-evaluates them after waiting for the row lock and at most
    `max_downloads` callers can ever succeed (no read-then-write race).
    """
    return (
        ShareLink.objects.filter(pk=share.pk, is_active=True)
        .filter(Q(expires_at__isnull=True) | Q(expires_at__gt=timezone.now()))
        .filter(Q(max_downloads__isnull=True) | Q(download_count__lt=F("max_downloads")))
        .update(download_count=F("download_count") + 1)
    )


class PublicShareDownloadView(PublicBase):
    def post(self, request, token):
        share = usable_share_or_none(token)
        if share is None:
            return not_found()

        serializer = PublicDownloadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        # Password first, so a visitor without it never learns whether the limit is used up.
        if share.has_password:
            supplied = serializer.validated_data.get("password") or ""
            if not check_password(supplied, share.password_hash):
                record_activity(
                    request, Event.SHARE_PASSWORD_FAILED, share.file, share_link=share
                )
                return Response({"detail": "Incorrect password."}, status=status.HTTP_403_FORBIDDEN)

        try:
            with transaction.atomic():
                # If signing or logging fails, the transaction rolls the count back too,
                # so a server-side error never burns one of the visitor's downloads.
                if not claim_download(share):
                    limit_reached = True
                else:
                    limit_reached = False
                    url = s3.presigned_download(share.file.s3_key, share.file.original_name)
                    record_activity(request, Event.SHARE_DOWNLOAD, share.file, share_link=share)
        except STORAGE_ERRORS:
            logger.exception("Could not presign shared download for file %s", share.file_id)
            return storage_error_response()

        if limit_reached:
            share.refresh_from_db()
            if not share.is_active or share.is_expired:  # revoked/expired between the checks
                return not_found()
            return Response({"detail": "Download limit reached."}, status=status.HTTP_410_GONE)
        return Response({"url": url, "expires_in": s3.DOWNLOAD_URL_EXPIRES})

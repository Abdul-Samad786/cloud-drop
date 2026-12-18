from django.utils import timezone
from rest_framework import serializers

from .models import ActivityLog, ShareLink

# PositiveIntegerField upper bound in PostgreSQL; larger values would be a DB error (500).
MAX_INT = 2_147_483_647


class CreateShareSerializer(serializers.Serializer):
    expires_at = serializers.DateTimeField(required=False, allow_null=True)
    # Never echoed back (write_only). Blank is rejected so a client cannot believe it set
    # a password when it actually created an open link.
    password = serializers.CharField(
        required=False, allow_null=True, allow_blank=False, max_length=128,
        trim_whitespace=False, write_only=True,
    )
    max_downloads = serializers.IntegerField(
        required=False, allow_null=True, min_value=1, max_value=MAX_INT
    )

    def validate_expires_at(self, value):
        if value is not None and value <= timezone.now():
            raise serializers.ValidationError("expires_at must be in the future.")
        return value


class ShareLinkSerializer(serializers.ModelSerializer):
    """Owner's view of a link. The password hash is never serialised."""

    has_password = serializers.BooleanField(read_only=True)
    path = serializers.SerializerMethodField()

    class Meta:
        model = ShareLink
        fields = (
            "id", "token", "path", "has_password", "expires_at", "max_downloads",
            "download_count", "is_active", "created_at",
        )
        read_only_fields = fields

    def get_path(self, obj):
        return f"/s/{obj.token}"


class PublicDownloadSerializer(serializers.Serializer):
    password = serializers.CharField(
        required=False, allow_null=True, allow_blank=True, max_length=128, trim_whitespace=False,
    )


class ActivitySerializer(serializers.ModelSerializer):
    class Meta:
        model = ActivityLog
        fields = ("id", "event_type", "file_name", "file", "share_link", "ip_address", "created_at")
        read_only_fields = fields

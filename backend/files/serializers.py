import re

from django.conf import settings
from rest_framework import serializers

from .models import File

# type/subtype only (no parameters), e.g. "image/png", "application/vnd.ms-excel".
CONTENT_TYPE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]{0,126}/[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]{0,126}$")
CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")


class UploadRequestSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=255, trim_whitespace=True)
    size = serializers.IntegerField()
    content_type = serializers.CharField(max_length=255)

    def validate_name(self, value):
        if CONTROL_CHARS_RE.search(value):
            raise serializers.ValidationError("File name contains invalid characters.")
        return value

    def validate_size(self, value):
        if value < 1:
            raise serializers.ValidationError("File must not be empty.")
        if value > settings.MAX_FILE_SIZE:
            raise serializers.ValidationError(
                f"File exceeds the maximum size of {settings.MAX_FILE_SIZE} bytes."
            )
        return value

    def validate_content_type(self, value):
        value = value.strip().lower()
        if not CONTENT_TYPE_RE.match(value):
            raise serializers.ValidationError("Invalid content type.")
        return value


class FileSerializer(serializers.ModelSerializer):
    class Meta:
        model = File
        fields = ("id", "original_name", "size", "content_type", "status", "created_at")
        read_only_fields = fields

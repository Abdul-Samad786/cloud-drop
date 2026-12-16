from django.contrib import admin

from .models import File


@admin.register(File)
class FileAdmin(admin.ModelAdmin):
    list_display = ("original_name", "owner", "size", "status", "created_at")
    list_filter = ("status",)

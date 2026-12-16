from django.contrib import admin

from .models import ActivityLog, ShareLink

admin.site.register(ShareLink)
admin.site.register(ActivityLog)

from django.urls import path

from .views import (
    ConfirmUploadView,
    DownloadURLView,
    FileDetailView,
    FileListView,
    UploadURLView,
)

urlpatterns = [
    path("", FileListView.as_view(), name="file-list"),
    path("upload-url/", UploadURLView.as_view(), name="file-upload-url"),
    path("<uuid:pk>/", FileDetailView.as_view(), name="file-detail"),
    path("<uuid:pk>/confirm/", ConfirmUploadView.as_view(), name="file-confirm"),
    path("<uuid:pk>/download-url/", DownloadURLView.as_view(), name="file-download-url"),
]

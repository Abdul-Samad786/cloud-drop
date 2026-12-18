from django.urls import path

from .views import (
    ActivityListView,
    FileShareListCreateView,
    PublicShareDownloadView,
    PublicShareInfoView,
    RevokeShareView,
)

urlpatterns = [
    # owner endpoints (JWT)
    path("files/<uuid:pk>/shares/", FileShareListCreateView.as_view(), name="file-shares"),
    path("shares/<uuid:pk>/revoke/", RevokeShareView.as_view(), name="share-revoke"),
    path("activity/", ActivityListView.as_view(), name="activity"),
    # public endpoints (no auth, throttled)
    path("public/<str:token>/", PublicShareInfoView.as_view(), name="public-share"),
    path("public/<str:token>/download/", PublicShareDownloadView.as_view(), name="public-share-download"),
]

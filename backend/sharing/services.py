from files.views import client_ip

from .models import ActivityLog


def record_activity(request, event_type, file, *, share_link=None, user=None):
    """Write one audit row. `user` is None for anonymous visitors of a public link.

    file_name is a snapshot, so the row stays meaningful after the file is deleted.
    """
    return ActivityLog.objects.create(
        user=user,
        file=file,
        file_name=file.original_name,
        share_link=share_link,
        event_type=event_type,
        ip_address=client_ip(request),
    )

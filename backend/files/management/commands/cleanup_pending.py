import logging
from datetime import timedelta

from botocore.exceptions import BotoCoreError, ClientError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from files import s3
from files.models import File

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Delete pending uploads (records and S3 objects) older than the given age."

    def add_arguments(self, parser):
        parser.add_argument(
            "--older-than-minutes", type=int, default=60,
            help="Age threshold in minutes (default: 60).",
        )
        parser.add_argument(
            "--dry-run", action="store_true", help="List what would be removed without deleting.",
        )

    def handle(self, *args, older_than_minutes, dry_run, **options):
        cutoff = timezone.now() - timedelta(minutes=older_than_minutes)
        candidates = list(
            File.objects.filter(status=File.Status.PENDING, created_at__lt=cutoff)
            .values_list("pk", flat=True)
        )
        if dry_run:
            self.stdout.write(f"Would remove {len(candidates)} pending file(s).")
            return

        removed = failed = 0
        for pk in candidates:
            with transaction.atomic():
                # Lock the row and re-check: a concurrent confirm may have marked
                # it ready, or another cleanup run may be handling it.
                file = (
                    File.objects.select_for_update(skip_locked=True)
                    .filter(pk=pk, status=File.Status.PENDING, created_at__lt=cutoff)
                    .first()
                )
                if file is None:
                    continue
                try:
                    s3.delete_object(file.s3_key)
                except (ClientError, BotoCoreError):
                    logger.exception("cleanup_pending: could not delete object for %s", pk)
                    failed += 1
                    continue  # keep the record so a later run retries
                file.delete()
                removed += 1

        self.stdout.write(f"Removed {removed} pending file(s); {failed} failed.")
        if failed:
            # Non-zero exit so a scheduler notices.
            raise CommandError(f"{failed} pending file(s) could not be removed; see logs.")

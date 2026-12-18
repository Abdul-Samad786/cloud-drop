import pytest
from django.core.cache import cache

from files.s3 import get_s3_client

TEST_BUCKET = "clouddrop-test-bucket"
TEST_REGION = "ap-southeast-2"


@pytest.fixture(autouse=True)
def fake_aws(monkeypatch, settings):
    """Fake AWS credentials for every test; real AWS config is never consulted."""
    for var in ("AWS_PROFILE", "AWS_DEFAULT_PROFILE", "AWS_SESSION_TOKEN", "AWS_SECURITY_TOKEN"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    monkeypatch.setenv("AWS_CONFIG_FILE", "/dev/null")
    monkeypatch.setenv("AWS_SHARED_CREDENTIALS_FILE", "/dev/null")
    monkeypatch.setenv("AWS_EC2_METADATA_DISABLED", "true")
    settings.AWS_STORAGE_BUCKET = TEST_BUCKET
    settings.AWS_REGION = TEST_REGION
    get_s3_client.cache_clear()
    yield
    get_s3_client.cache_clear()


@pytest.fixture
def s3_bucket(fake_aws):
    """moto-backed S3 with an empty test bucket. Yields the app's own S3 client."""
    from moto import mock_aws

    with mock_aws():
        client = get_s3_client()
        client.create_bucket(
            Bucket=TEST_BUCKET,
            CreateBucketConfiguration={"LocationConstraint": TEST_REGION},
        )
        yield client


@pytest.fixture(autouse=True)
def clean_cache():
    """Throttle counters live in the (per-process) cache; start every test with none."""
    cache.clear()
    yield
    cache.clear()

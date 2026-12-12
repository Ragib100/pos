"""File storage (D-036): Django's storage API, the local file system in development and
Cloudflare R2 (S3-compatible) in staging and production. Tables store only the storage path
(starting with the shop ID); the API hands out short-lived signed URLs, never public ones."""

from django.conf import settings
from django.core import signing
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.urls import reverse

_SALT = "apps.core.files"


def save(path: str, content: bytes) -> str:
    """Store `content` at `path` and return the path actually used (never overwrites)."""
    return default_storage.save(path, ContentFile(content))


def delete(path: str) -> None:
    if path:
        default_storage.delete(path)


def signed_url(path: str) -> str | None:
    """A URL valid for FILE_URL_SECONDS. R2 signs it itself (S3 presigned URL); local storage gets
    a signed token for the development file view."""
    if not path:
        return None
    if settings.FILES_ON_R2:
        return default_storage.url(path)
    token = signing.dumps(path, salt=_SALT, compress=True)
    return reverse("core-file", kwargs={"token": token})


def path_from_token(token: str) -> str:
    """The path in a token from `signed_url`; raises signing.BadSignature (or its subclass
    SignatureExpired) when the token is forged or older than FILE_URL_SECONDS."""
    path: str = signing.loads(token, salt=_SALT, max_age=settings.FILE_URL_SECONDS)
    return path

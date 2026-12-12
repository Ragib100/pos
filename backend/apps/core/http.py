"""Request helpers shared by every app."""

from django.http import HttpRequest


def client_ip(request: HttpRequest) -> str:
    """The client's IP address (D-056, D-076). Through the Next.js proxy (secret checked), the first
    `X-Forwarded-For` entry is the browser's. Otherwise the last entry is the one Render's own proxy
    added (anything before it could be forged by the client); without the header, the socket."""
    forwarded = [
        part.strip()
        for part in request.headers.get("X-Forwarded-For", "").split(",")
        if part.strip()
    ]
    if forwarded:
        return forwarded[0] if getattr(request, "from_proxy", False) else forwarded[-1]
    return str(request.META.get("REMOTE_ADDR", ""))

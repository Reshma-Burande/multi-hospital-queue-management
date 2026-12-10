import hashlib
import hmac
import json
from datetime import datetime, timezone
from typing import Any, Dict
import httpx

from app.core.config import settings


def dispatch_n8n_event(event_type: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Send a structured webhook event to n8n for appointment/queue notifications.
    Safe by design: skips cleanly if N8N_WEBHOOK_URL is not configured, and never
    crashes core booking/queue transactions if the external n8n host is offline.
    """
    webhook_url = settings.N8N_WEBHOOK_URL.strip()
    envelope = {
        "event": event_type,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "source": "mediqueue-fastapi",
        "data": payload,
    }

    if not webhook_url:
        return {
            "dispatched": False,
            "status": "skipped_unconfigured",
            "event": event_type,
            "detail": "N8N_WEBHOOK_URL is not set in environment variables.",
        }

    body_bytes = json.dumps(envelope, default=str).encode("utf-8")
    headers = {"Content-Type": "application/json"}
    if settings.N8N_WEBHOOK_SECRET.strip():
        signature = hmac.new(
            settings.N8N_WEBHOOK_SECRET.strip().encode("utf-8"),
            body_bytes,
            hashlib.sha256,
        ).hexdigest()
        headers["X-MediQueue-Signature"] = signature

    try:
        response = httpx.post(
            webhook_url,
            content=body_bytes,
            headers=headers,
            timeout=settings.N8N_TIMEOUT_SECONDS,
        )
        return {
            "dispatched": response.is_success,
            "status": "sent" if response.is_success else "http_error",
            "status_code": response.status_code,
            "event": event_type,
        }
    except Exception as exc:
        return {
            "dispatched": False,
            "status": "failed",
            "event": event_type,
            "detail": str(exc),
        }

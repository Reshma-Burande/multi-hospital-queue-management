from datetime import date
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import require_admin
from app.integrations.n8n_webhook import dispatch_n8n_event
from app.integrations.openclaw_service import generate_openclaw_admin_briefing
from app.integrations.rag_service import load_static_faqs
from app.models.user import User

router = APIRouter(prefix="/api/integrations", tags=["AI & Automation Integrations"])


class OpenClawBriefingRequest(BaseModel):
    hospital_id: Optional[int] = None
    target_date: Optional[date] = None
    bottleneck_threshold: int = Field(3, ge=1, le=50)
    notify_n8n: bool = False


@router.get("/status", summary="Check configuration status of AI & automation modules")
def get_integrations_status():
    mcp_path = Path(__file__).resolve().parents[3] / "integrations" / "mcp" / "hospital_mcp_server.py"
    n8n_wf_path = Path(__file__).resolve().parents[3] / "integrations" / "n8n" / "hospital_notifications_workflow.json"
    openclaw_manifest = Path(__file__).resolve().parents[3] / "integrations" / "openclaw" / "openclaw_manifest.json"
    return {
        "gemini": {
            "configured": bool(settings.GEMINI_API_KEY.strip()),
            "model": settings.GEMINI_MODEL,
        },
        "rag": {
            "enabled": True,
            "static_faq_count": len(load_static_faqs()),
        },
        "n8n": {
            "configured": bool(settings.N8N_WEBHOOK_URL.strip()),
            "workflow_template_present": n8n_wf_path.exists(),
        },
        "mcp": {
            "server_script_present": mcp_path.exists(),
            "mode": "read_only_controlled_tools",
        },
        "openclaw": {
            "manifest_present": openclaw_manifest.exists(),
            "workflow": "opd_queue_bottleneck_briefing",
        },
    }


@router.post("/n8n/test", summary="Trigger a test webhook event to n8n (Admin only)")
def trigger_n8n_test_event(
    _current_admin: User = Depends(require_admin),
):
    return dispatch_n8n_event(
        "integration.test",
        {"message": "Test notification event from MediQueue AI FastAPI backend."},
    )


@router.post(
    "/openclaw/briefing",
    summary="Run OpenClaw OPD bottleneck & admin briefing workflow (Admin only)",
)
def run_openclaw_briefing(
    payload: OpenClawBriefingRequest,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    effective_hospital_id = (
        current_admin.hospital_id
        if current_admin.hospital_id is not None
        else payload.hospital_id
    )
    return generate_openclaw_admin_briefing(
        db=db,
        hospital_id=effective_hospital_id,
        target_date=payload.target_date,
        bottleneck_threshold=payload.bottleneck_threshold,
        notify_n8n=payload.notify_n8n,
    )

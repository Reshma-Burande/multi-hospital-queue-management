from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.core.config import settings
from app.integrations.n8n_webhook import dispatch_n8n_event
from app.models.appointment import Appointment
from app.models.doctor import Doctor
from app.models.hospital import Hospital
from app.models.queue_token import QueueToken
from app.services.queue_service import ACTIVE_QUEUE_STATUSES


def generate_openclaw_admin_briefing(
    db: Session,
    hospital_id: Optional[int] = None,
    target_date: Optional[date] = None,
    bottleneck_threshold: int = 3,
    notify_n8n: bool = False,
) -> Dict[str, Any]:
    """
    OpenClaw Administrative Automation Workflow:
    Scans today's OPD queue load per doctor, detects queue bottlenecks
    (waiting_count >= bottleneck_threshold), builds actionable recommendations,
    and optionally summarizes via Gemini / dispatches an admin alert to n8n.
    """
    run_date = target_date or date.today()
    doc_query = db.query(Doctor)
    token_query = db.query(QueueToken).filter(QueueToken.queue_date == run_date)
    appt_query = db.query(Appointment).filter(Appointment.appointment_date == run_date)

    hospital_name = "All Partner Hospitals"
    if hospital_id is not None:
        hosp = db.query(Hospital).filter(Hospital.id == hospital_id).first()
        hospital_name = hosp.name if hosp else f"Hospital #{hospital_id}"
        doc_query = doc_query.filter(Doctor.hospital_id == hospital_id)
        token_query = token_query.filter(QueueToken.hospital_id == hospital_id)
        appt_query = appt_query.filter(Appointment.hospital_id == hospital_id)

    doctors = doc_query.all()
    tokens = token_query.all()
    appointments = appt_query.all()

    bottlenecks: List[Dict[str, Any]] = []
    doctor_statuses: List[Dict[str, Any]] = []

    for doc in doctors:
        doc_tokens = [t for t in tokens if t.doctor_id == doc.id]
        active = [t for t in doc_tokens if t.status in ACTIVE_QUEUE_STATUSES]
        waiting = [t for t in doc_tokens if t.status in ("waiting", "called")]
        completed = [t for t in doc_tokens if t.status == "completed"]
        estimated_backlog_mins = len(waiting) * doc.avg_consultation_mins

        entry = {
            "doctor_id": doc.id,
            "doctor_name": doc.full_name,
            "specialization": doc.specialization,
            "active_count": len(active),
            "waiting_count": len(waiting),
            "completed_count": len(completed),
            "estimated_backlog_mins": estimated_backlog_mins,
            "is_bottleneck": len(waiting) >= bottleneck_threshold,
        }
        doctor_statuses.append(entry)
        if entry["is_bottleneck"]:
            bottlenecks.append(
                {
                    **entry,
                    "recommended_action": (
                        f"Assign support nurse or open overflow slot for {doc.full_name} "
                        f"({len(waiting)} waiting, ~{estimated_backlog_mins} mins backlog)."
                    ),
                }
            )

    summary_text = (
        f"OpenClaw OPD Briefing for {hospital_name} ({run_date}): "
        f"{len(appointments)} total appointments, "
        f"{sum(1 for t in tokens if t.status in ACTIVE_QUEUE_STATUSES)} active queue tokens, "
        f"{len(bottlenecks)} bottleneck(s) detected (threshold >= {bottleneck_threshold})."
    )
    summary_source = "deterministic_rule_engine"

    if settings.GEMINI_API_KEY.strip() and doctor_statuses:
        try:
            from google import genai

            client = genai.Client(api_key=settings.GEMINI_API_KEY.strip())
            prompt = (
                "Write a 2-sentence hospital administrator operational briefing "
                "summarizing OPD queue load and bottleneck actions. Do not include medical advice.\n"
                f"Hospital: {hospital_name}, Date: {run_date}, Doctors: {doctor_statuses}"
            )
            res = client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=prompt,
            )
            if res and res.text:
                summary_text = res.text.strip()
                summary_source = "gemini_ai"
        except Exception:
            pass

    n8n_result = None
    if notify_n8n:
        n8n_result = dispatch_n8n_event(
            "openclaw.admin_briefing",
            {
                "hospital_id": hospital_id,
                "hospital_name": hospital_name,
                "date": run_date.isoformat(),
                "bottleneck_count": len(bottlenecks),
                "summary": summary_text,
            },
        )

    return {
        "agent": "openclaw-opd-ops",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "hospital_name": hospital_name,
        "date": run_date.isoformat(),
        "bottleneck_threshold": bottleneck_threshold,
        "total_appointments": len(appointments),
        "bottlenecks": bottlenecks,
        "doctor_statuses": doctor_statuses,
        "summary": summary_text,
        "summary_source": summary_source,
        "n8n_dispatch": n8n_result,
    }

from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import require_admin
from app.models.appointment import Appointment
from app.models.doctor import Doctor
from app.models.hospital import Hospital
from app.models.queue_token import QueueToken
from app.models.user import User
from app.schemas.queue import AdminDashboardResponse, DoctorQueueSummary
from app.services.queue_service import ACTIVE_QUEUE_STATUSES

router = APIRouter(prefix="/api/admin", tags=["Admin Dashboard"])


@router.get(
    "/dashboard",
    response_model=AdminDashboardResponse,
    summary="Get hospital administrator dashboard statistics",
)
def get_admin_dashboard(
    hospital_id: Optional[int] = Query(None),
    stats_date: Optional[date] = Query(None),
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    target_date = stats_date or date.today()
    effective_hospital_id = (
        current_admin.hospital_id
        if current_admin.hospital_id is not None
        else hospital_id
    )

    hospital_name = "All Partner Hospitals"
    if effective_hospital_id is not None:
        hospital = db.query(Hospital).filter(Hospital.id == effective_hospital_id).first()
        if not hospital:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Hospital not found.",
            )
        hospital_name = hospital.name

    appt_query = db.query(Appointment).filter(Appointment.appointment_date == target_date)
    token_query = db.query(QueueToken).filter(QueueToken.queue_date == target_date)
    doc_query = db.query(Doctor)

    if effective_hospital_id is not None:
        appt_query = appt_query.filter(Appointment.hospital_id == effective_hospital_id)
        token_query = token_query.filter(QueueToken.hospital_id == effective_hospital_id)
        doc_query = doc_query.filter(Doctor.hospital_id == effective_hospital_id)

    appointments = appt_query.all()
    tokens = token_query.all()
    doctors = doc_query.order_by(Doctor.full_name.asc()).all()

    active_tokens = [t for t in tokens if t.status in ACTIVE_QUEUE_STATUSES]
    completed_today = sum(1 for t in tokens if t.status == "completed")
    cancelled_today = sum(1 for a in appointments if a.status == "cancelled")
    avg_wait_mins = (
        round(sum(t.estimated_wait_mins for t in active_tokens) / len(active_tokens))
        if active_tokens
        else 0
    )

    breakdown = []
    for doc in doctors:
        doc_tokens = [t for t in tokens if t.doctor_id == doc.id]
        current_tok = next(
            (t.token_code for t in doc_tokens if t.status == "in_progress"),
            None,
        )
        breakdown.append(
            DoctorQueueSummary(
                doctor_id=doc.id,
                doctor_name=doc.full_name,
                specialization=doc.specialization,
                waiting_count=sum(
                    1 for t in doc_tokens if t.status in ("waiting", "called")
                ),
                completed_today=sum(
                    1 for t in doc_tokens if t.status == "completed"
                ),
                current_token=current_tok,
                avg_consultation_mins=doc.avg_consultation_mins,
            )
        )

    return AdminDashboardResponse(
        hospital_id=effective_hospital_id,
        hospital_name=hospital_name,
        stats_date=target_date,
        today_appointments=len(appointments),
        active_queue_count=len(active_tokens),
        completed_today=completed_today,
        cancelled_today=cancelled_today,
        avg_wait_mins=avg_wait_mins,
        doctor_breakdown=breakdown,
    )

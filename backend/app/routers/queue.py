from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.security import require_admin
from app.integrations.n8n_webhook import dispatch_n8n_event
from app.models.appointment import Appointment
from app.models.queue_token import QueueToken
from app.models.user import User
from app.schemas.queue import LiveQueueResponse, QueueStatusUpdate, QueueTokenItem
from app.services.queue_service import recalculate_queue_wait_times, utc_now

router = APIRouter(prefix="/api/queue", tags=["Queue Management"])


def _serialize_token(token: QueueToken) -> QueueTokenItem:
    appt = token.appointment
    return QueueTokenItem(
        id=token.id,
        appointment_id=token.appointment_id,
        hospital_id=token.hospital_id,
        hospital_name=appt.hospital.name if appt and appt.hospital else "",
        doctor_id=token.doctor_id,
        doctor_name=token.doctor.full_name if token.doctor else "",
        patient_name=appt.patient.full_name if appt and appt.patient else "Patient",
        queue_date=token.queue_date,
        time_slot=appt.time_slot if appt else "",
        token_number=token.token_number,
        token_code=token.token_code,
        status=token.status,
        estimated_wait_mins=token.estimated_wait_mins,
        actual_start_time=token.actual_start_time,
        completed_time=token.completed_time,
    )


@router.get("/live", response_model=LiveQueueResponse, summary="Get live queue status")
def get_live_queue(
    hospital_id: Optional[int] = Query(None),
    doctor_id: Optional[int] = Query(None),
    queue_date: Optional[date] = Query(None),
    db: Session = Depends(get_db),
):
    target_date = queue_date or date.today()
    query = (
        db.query(QueueToken)
        .options(
            joinedload(QueueToken.doctor),
            joinedload(QueueToken.appointment).joinedload(Appointment.patient),
            joinedload(QueueToken.appointment).joinedload(Appointment.hospital),
        )
        .filter(QueueToken.queue_date == target_date)
    )
    if hospital_id is not None:
        query = query.filter(QueueToken.hospital_id == hospital_id)
    if doctor_id is not None:
        query = query.filter(QueueToken.doctor_id == doctor_id)

    tokens = query.order_by(QueueToken.token_number.asc()).all()
    now_serving = next((t.token_code for t in tokens if t.status == "in_progress"), None)
    called_next = next((t.token_code for t in tokens if t.status == "called"), None)
    waiting_count = sum(1 for t in tokens if t.status == "waiting")

    return LiveQueueResponse(
        hospital_id=hospital_id,
        doctor_id=doctor_id,
        queue_date=target_date,
        now_serving_token=now_serving,
        called_next_token=called_next,
        waiting_count=waiting_count,
        tokens=[_serialize_token(t) for t in tokens],
    )


@router.patch(
    "/{token_id}/status",
    response_model=QueueTokenItem,
    summary="Update queue token status (Admin only)",
)
def update_queue_token_status(
    token_id: int,
    payload: QueueStatusUpdate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    token = (
        db.query(QueueToken)
        .options(
            joinedload(QueueToken.doctor),
            joinedload(QueueToken.appointment).joinedload(Appointment.patient),
            joinedload(QueueToken.appointment).joinedload(Appointment.hospital),
        )
        .filter(QueueToken.id == token_id)
        .first()
    )
    if not token:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Queue token not found.",
        )

    if (
        current_admin.hospital_id is not None
        and current_admin.hospital_id != token.hospital_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only manage queue tokens for your assigned hospital.",
        )

    if token.status == "cancelled" and payload.status != "cancelled":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cancelled tokens cannot be reactivated.",
        )

    now = utc_now()
    token.status = payload.status

    if payload.status == "in_progress":
        if token.actual_start_time is None:
            token.actual_start_time = now
        if token.appointment:
            token.appointment.status = "in_consultation"
    elif payload.status == "called":
        if token.appointment and token.appointment.status == "booked":
            token.appointment.status = "checked_in"
    elif payload.status == "completed":
        if token.actual_start_time is None:
            token.actual_start_time = now
        token.completed_time = now
        token.estimated_wait_mins = 0
        if token.appointment:
            token.appointment.status = "completed"
    elif payload.status == "cancelled":
        token.estimated_wait_mins = 0
        if token.appointment:
            token.appointment.status = "cancelled"

    recalculate_queue_wait_times(
        db=db,
        doctor_id=token.doctor_id,
        queue_date=token.queue_date,
    )
    db.commit()
    db.refresh(token)
    serialized = _serialize_token(token)
    dispatch_n8n_event("queue.status_updated", serialized.model_dump(mode="json"))
    return serialized

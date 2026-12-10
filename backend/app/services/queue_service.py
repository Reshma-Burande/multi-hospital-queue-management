from datetime import date, datetime, timezone
from typing import Optional, Tuple
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.appointment import Appointment
from app.models.doctor import Doctor
from app.models.queue_token import QueueToken
from app.schemas.appointment import AppointmentResponse


ACTIVE_QUEUE_STATUSES = ("in_progress", "called", "waiting")


def generate_next_token_number(db: Session, doctor_id: int, queue_date: date) -> int:
    """Return the next sequential token number for a doctor on a specific date."""
    current_max = (
        db.query(func.max(QueueToken.token_number))
        .filter(
            QueueToken.doctor_id == doctor_id,
            QueueToken.queue_date == queue_date,
        )
        .scalar()
    )
    return (current_max or 0) + 1


def format_token_code(token_number: int) -> str:
    return f"T-{token_number:03d}"


def compute_duration_minutes(
    start: Optional[datetime],
    end: Optional[datetime],
) -> Optional[float]:
    """Compute consultation duration in minutes safely for naive/aware UTC datetimes."""
    if not start or not end:
        return None
    start_naive = start.replace(tzinfo=None)
    end_naive = end.replace(tzinfo=None)
    if end_naive < start_naive:
        return None
    mins = (end_naive - start_naive).total_seconds() / 60.0
    return mins if 1.0 <= mins <= 120.0 else None


def get_observed_avg_consultation_mins(
    db: Session,
    doctor_id: int,
    queue_date: date,
) -> Optional[float]:
    """Compute actual average consultation duration from today's completed tokens."""
    completed_tokens = (
        db.query(QueueToken)
        .filter(
            QueueToken.doctor_id == doctor_id,
            QueueToken.queue_date == queue_date,
            QueueToken.status == "completed",
            QueueToken.actual_start_time.isnot(None),
            QueueToken.completed_time.isnot(None),
        )
        .all()
    )
    durations = [
        mins
        for token in completed_tokens
        if (mins := compute_duration_minutes(token.actual_start_time, token.completed_time)) is not None
    ]
    if not durations:
        return None
    return round(sum(durations) / len(durations), 1)


def compute_doctor_wait_metrics(
    db: Session,
    doctor: Doctor,
    queue_date: date,
    target_token_id: Optional[int] = None,
) -> Tuple[int, Optional[float], int]:
    """
    Calculate (patients_ahead, observed_avg_mins, baseline_wait_mins)
    from live database queue records.
    """
    active_tokens = (
        db.query(QueueToken)
        .filter(
            QueueToken.doctor_id == doctor.id,
            QueueToken.queue_date == queue_date,
            QueueToken.status.in_(ACTIVE_QUEUE_STATUSES),
        )
        .order_by(QueueToken.token_number.asc())
        .all()
    )

    observed_avg = get_observed_avg_consultation_mins(db, doctor.id, queue_date)
    effective_pace = (
        round((doctor.avg_consultation_mins + observed_avg) / 2.0)
        if observed_avg is not None
        else doctor.avg_consultation_mins
    )

    if target_token_id is not None:
        ahead_count = 0
        for tok in active_tokens:
            if tok.id == target_token_id:
                break
            ahead_count += 1
    else:
        ahead_count = len(active_tokens)

    baseline_wait = int(ahead_count * effective_pace)
    return ahead_count, observed_avg, baseline_wait


def recalculate_queue_wait_times(db: Session, doctor_id: int, queue_date: date) -> None:
    """Update estimated_wait_mins on all active tokens for a doctor on queue_date."""
    db.flush()
    doctor = db.query(Doctor).filter(Doctor.id == doctor_id).first()
    if not doctor:
        return

    observed_avg = get_observed_avg_consultation_mins(db, doctor_id, queue_date)
    effective_pace = (
        round((doctor.avg_consultation_mins + observed_avg) / 2.0)
        if observed_avg is not None
        else doctor.avg_consultation_mins
    )

    active_tokens = (
        db.query(QueueToken)
        .filter(
            QueueToken.doctor_id == doctor_id,
            QueueToken.queue_date == queue_date,
            QueueToken.status.in_(ACTIVE_QUEUE_STATUSES),
        )
        .order_by(QueueToken.token_number.asc())
        .all()
    )

    waiting_offset = 0
    for token in active_tokens:
        if token.status == "in_progress":
            token.estimated_wait_mins = 0
            waiting_offset += 1
        elif token.status == "called":
            token.estimated_wait_mins = min(5, effective_pace)
            waiting_offset += 1
        else:
            token.estimated_wait_mins = waiting_offset * effective_pace
            waiting_offset += 1

    db.flush()


def get_queue_position(db: Session, token: Optional[QueueToken]) -> int:
    """Return 1-based queue position for an active token, or 0 if inactive."""
    if not token or token.status not in ACTIVE_QUEUE_STATUSES:
        return 0
    ahead = (
        db.query(func.count(QueueToken.id))
        .filter(
            QueueToken.doctor_id == token.doctor_id,
            QueueToken.queue_date == token.queue_date,
            QueueToken.status.in_(ACTIVE_QUEUE_STATUSES),
            QueueToken.token_number < token.token_number,
        )
        .scalar()
    )
    return (ahead or 0) + 1


def build_appointment_response(db: Session, appointment: Appointment) -> AppointmentResponse:
    """Assemble AppointmentResponse with joined hospital, doctor, and token info."""
    token = appointment.queue_token
    return AppointmentResponse(
        id=appointment.id,
        patient_id=appointment.patient_id,
        hospital_id=appointment.hospital_id,
        hospital_name=appointment.hospital.name if appointment.hospital else "",
        doctor_id=appointment.doctor_id,
        doctor_name=appointment.doctor.full_name if appointment.doctor else "",
        specialization=appointment.doctor.specialization if appointment.doctor else "",
        appointment_date=appointment.appointment_date,
        time_slot=appointment.time_slot,
        reason=appointment.reason,
        status=appointment.status,
        token_id=token.id if token else None,
        token_number=token.token_number if token else None,
        token_code=token.token_code if token else None,
        token_status=token.status if token else None,
        queue_position=get_queue_position(db, token),
        estimated_wait_mins=token.estimated_wait_mins if token else 0,
        created_at=appointment.created_at,
    )


def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)

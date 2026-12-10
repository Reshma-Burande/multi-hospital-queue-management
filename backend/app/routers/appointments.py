from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.security import get_current_user, require_patient
from app.integrations.n8n_webhook import dispatch_n8n_event
from app.models.appointment import Appointment
from app.models.doctor import Doctor
from app.models.hospital import Hospital
from app.models.queue_token import QueueToken
from app.models.user import User
from app.schemas.appointment import AppointmentCreate, AppointmentResponse
from app.services.queue_service import (
    build_appointment_response,
    format_token_code,
    generate_next_token_number,
    recalculate_queue_wait_times,
)

router = APIRouter(prefix="/api/appointments", tags=["Appointments"])


@router.post(
    "",
    response_model=AppointmentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Book an appointment and automatically generate a queue token",
)
def book_appointment(
    payload: AppointmentCreate,
    db: Session = Depends(get_db),
    current_patient: User = Depends(require_patient),
):
    hospital = (
        db.query(Hospital)
        .filter(Hospital.id == payload.hospital_id, Hospital.is_active.is_(True))
        .first()
    )
    if not hospital:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Hospital not found or inactive.",
        )

    doctor = (
        db.query(Doctor)
        .filter(
            Doctor.id == payload.doctor_id,
            Doctor.hospital_id == payload.hospital_id,
        )
        .first()
    )
    if not doctor:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Doctor not found at the selected hospital.",
        )
    if not doctor.is_available:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected doctor is currently unavailable for appointments.",
        )

    duplicate = (
        db.query(Appointment)
        .filter(
            Appointment.patient_id == current_patient.id,
            Appointment.doctor_id == payload.doctor_id,
            Appointment.appointment_date == payload.appointment_date,
            Appointment.time_slot == payload.time_slot,
            Appointment.status.in_(("booked", "checked_in", "in_consultation")),
        )
        .first()
    )
    if duplicate:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have an active appointment for this doctor and time slot.",
        )

    appointment = Appointment(
        patient_id=current_patient.id,
        hospital_id=payload.hospital_id,
        doctor_id=payload.doctor_id,
        appointment_date=payload.appointment_date,
        time_slot=payload.time_slot.strip(),
        reason=payload.reason.strip(),
        status="booked",
    )
    db.add(appointment)
    db.flush()

    next_num = generate_next_token_number(
        db=db,
        doctor_id=payload.doctor_id,
        queue_date=payload.appointment_date,
    )
    token = QueueToken(
        appointment_id=appointment.id,
        hospital_id=payload.hospital_id,
        doctor_id=payload.doctor_id,
        queue_date=payload.appointment_date,
        token_number=next_num,
        token_code=format_token_code(next_num),
        status="waiting",
        estimated_wait_mins=0,
    )
    db.add(token)
    db.flush()

    recalculate_queue_wait_times(
        db=db,
        doctor_id=payload.doctor_id,
        queue_date=payload.appointment_date,
    )
    db.commit()

    saved = (
        db.query(Appointment)
        .options(
            joinedload(Appointment.hospital),
            joinedload(Appointment.doctor),
            joinedload(Appointment.queue_token),
        )
        .filter(Appointment.id == appointment.id)
        .first()
    )
    response_data = build_appointment_response(db, saved)
    dispatch_n8n_event("appointment.booked", response_data.model_dump(mode="json"))
    return response_data


@router.get(
    "/my",
    response_model=List[AppointmentResponse],
    summary="Get logged-in patient's appointment history and tokens",
)
def get_my_appointments(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    appointments = (
        db.query(Appointment)
        .options(
            joinedload(Appointment.hospital),
            joinedload(Appointment.doctor),
            joinedload(Appointment.queue_token),
        )
        .filter(Appointment.patient_id == current_user.id)
        .order_by(Appointment.appointment_date.desc(), Appointment.id.desc())
        .all()
    )
    return [build_appointment_response(db, appt) for appt in appointments]


@router.patch(
    "/{appointment_id}/cancel",
    response_model=AppointmentResponse,
    summary="Cancel an appointment and update its queue token",
)
def cancel_appointment(
    appointment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    appointment = (
        db.query(Appointment)
        .options(
            joinedload(Appointment.hospital),
            joinedload(Appointment.doctor),
            joinedload(Appointment.queue_token),
        )
        .filter(Appointment.id == appointment_id)
        .first()
    )
    if not appointment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Appointment not found.",
        )

    is_owner = appointment.patient_id == current_user.id
    is_authorized_admin = current_user.role == "admin" and (
        current_user.hospital_id is None
        or current_user.hospital_id == appointment.hospital_id
    )
    if not (is_owner or is_authorized_admin):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to cancel this appointment.",
        )

    if appointment.status in ("completed", "cancelled"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot cancel an appointment with status '{appointment.status}'.",
        )

    appointment.status = "cancelled"
    if appointment.queue_token:
        appointment.queue_token.status = "cancelled"
        appointment.queue_token.estimated_wait_mins = 0

    recalculate_queue_wait_times(
        db=db,
        doctor_id=appointment.doctor_id,
        queue_date=appointment.appointment_date,
    )
    db.commit()
    db.refresh(appointment)
    response_data = build_appointment_response(db, appointment)
    dispatch_n8n_event("appointment.cancelled", response_data.model_dump(mode="json"))
    return response_data

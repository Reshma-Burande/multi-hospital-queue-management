from datetime import date
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import require_admin
from app.models.doctor import Doctor
from app.models.hospital import Hospital
from app.models.queue_token import QueueToken
from app.models.user import User
from app.schemas.doctor import DoctorCreate, DoctorResponse, DoctorUpdate
from app.services.queue_service import ACTIVE_QUEUE_STATUSES

router = APIRouter(prefix="/api/doctors", tags=["Doctors"])


def _serialize_doctor(db: Session, doctor: Doctor) -> DoctorResponse:
    today = date.today()
    waiting_count = (
        db.query(func.count(QueueToken.id))
        .filter(
            QueueToken.doctor_id == doctor.id,
            QueueToken.queue_date == today,
            QueueToken.status.in_(("waiting", "called")),
        )
        .scalar()
        or 0
    )
    active_token = (
        db.query(QueueToken)
        .filter(
            QueueToken.doctor_id == doctor.id,
            QueueToken.queue_date == today,
            QueueToken.status == "in_progress",
        )
        .first()
    )
    days = [d.strip() for d in doctor.available_days.split(",") if d.strip()]

    return DoctorResponse(
        id=doctor.id,
        hospital_id=doctor.hospital_id,
        hospital_name=doctor.hospital.name if doctor.hospital else "",
        full_name=doctor.full_name,
        specialization=doctor.specialization,
        qualification=doctor.qualification,
        experience_years=doctor.experience_years,
        consultation_fee=doctor.consultation_fee,
        avg_consultation_mins=doctor.avg_consultation_mins,
        available_days=days,
        start_time=doctor.start_time,
        end_time=doctor.end_time,
        is_available=doctor.is_available,
        current_waiting_count=waiting_count,
        current_token=active_token.token_code if active_token else None,
        created_at=doctor.created_at,
    )


@router.get("", response_model=List[DoctorResponse], summary="List and filter doctors")
def list_doctors(
    hospital_id: Optional[int] = Query(None),
    specialization: Optional[str] = Query(None),
    is_available: Optional[bool] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    query = db.query(Doctor)
    if hospital_id is not None:
        query = query.filter(Doctor.hospital_id == hospital_id)
    if specialization:
        query = query.filter(Doctor.specialization.ilike(f"%{specialization.strip()}%"))
    if is_available is not None:
        query = query.filter(Doctor.is_available.is_(is_available))
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            (Doctor.full_name.ilike(term)) | (Doctor.specialization.ilike(term))
        )

    doctors = query.order_by(Doctor.full_name.asc()).all()
    return [_serialize_doctor(db, d) for d in doctors]


@router.get("/{doctor_id}", response_model=DoctorResponse, summary="Get doctor details")
def get_doctor(doctor_id: int, db: Session = Depends(get_db)):
    doctor = db.query(Doctor).filter(Doctor.id == doctor_id).first()
    if not doctor:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Doctor not found.",
        )
    return _serialize_doctor(db, doctor)


@router.post(
    "",
    response_model=DoctorResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a new doctor to a hospital (Admin only)",
)
def create_doctor(
    payload: DoctorCreate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    if (
        current_admin.hospital_id is not None
        and current_admin.hospital_id != payload.hospital_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only add doctors to your assigned hospital.",
        )

    hospital = db.query(Hospital).filter(Hospital.id == payload.hospital_id).first()
    if not hospital:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target hospital not found.",
        )

    doctor = Doctor(
        hospital_id=payload.hospital_id,
        full_name=payload.full_name.strip(),
        specialization=payload.specialization.strip(),
        qualification=payload.qualification.strip(),
        experience_years=payload.experience_years,
        consultation_fee=payload.consultation_fee,
        avg_consultation_mins=payload.avg_consultation_mins,
        available_days=",".join(d.strip() for d in payload.available_days if d.strip()),
        start_time=payload.start_time.strip(),
        end_time=payload.end_time.strip(),
        is_available=payload.is_available,
    )
    db.add(doctor)
    db.commit()
    db.refresh(doctor)
    return _serialize_doctor(db, doctor)


@router.put(
    "/{doctor_id}",
    response_model=DoctorResponse,
    summary="Update doctor schedule or availability (Admin only)",
)
def update_doctor(
    doctor_id: int,
    payload: DoctorUpdate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    doctor = db.query(Doctor).filter(Doctor.id == doctor_id).first()
    if not doctor:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Doctor not found.",
        )

    if (
        current_admin.hospital_id is not None
        and current_admin.hospital_id != doctor.hospital_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only update doctors in your assigned hospital.",
        )

    update_data = payload.model_dump(exclude_unset=True)
    if "available_days" in update_data and update_data["available_days"] is not None:
        update_data["available_days"] = ",".join(
            d.strip() for d in update_data["available_days"] if d.strip()
        )

    for field, value in update_data.items():
        setattr(doctor, field, value)

    db.commit()
    db.refresh(doctor)
    return _serialize_doctor(db, doctor)


@router.delete(
    "/{doctor_id}",
    status_code=status.HTTP_200_OK,
    summary="Deactivate or remove a doctor (Admin only)",
)
def delete_doctor(
    doctor_id: int,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    doctor = db.query(Doctor).filter(Doctor.id == doctor_id).first()
    if not doctor:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Doctor not found.",
        )

    if (
        current_admin.hospital_id is not None
        and current_admin.hospital_id != doctor.hospital_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only manage doctors in your assigned hospital.",
        )

    active_tokens = (
        db.query(func.count(QueueToken.id))
        .filter(
            QueueToken.doctor_id == doctor.id,
            QueueToken.status.in_(ACTIVE_QUEUE_STATUSES),
        )
        .scalar()
        or 0
    )
    if active_tokens > 0:
        doctor.is_available = False
        db.commit()
        return {
            "message": "Doctor has active queue entries; marked as unavailable instead of deleting."
        }

    db.delete(doctor)
    db.commit()
    return {"message": "Doctor removed successfully."}

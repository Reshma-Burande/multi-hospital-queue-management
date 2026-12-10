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
from app.schemas.hospital import HospitalCreate, HospitalResponse, HospitalUpdate
from app.services.queue_service import ACTIVE_QUEUE_STATUSES

router = APIRouter(prefix="/api/hospitals", tags=["Hospitals"])


def _serialize_hospital(db: Session, hospital: Hospital) -> HospitalResponse:
    today = date.today()
    doctors = (
        db.query(Doctor)
        .filter(Doctor.hospital_id == hospital.id, Doctor.is_available.is_(True))
        .all()
    )
    active_queue_count = (
        db.query(func.count(QueueToken.id))
        .filter(
            QueueToken.hospital_id == hospital.id,
            QueueToken.queue_date == today,
            QueueToken.status.in_(ACTIVE_QUEUE_STATUSES),
        )
        .scalar()
        or 0
    )
    avg_wait = (
        round(sum(d.avg_consultation_mins for d in doctors) / len(doctors))
        if doctors
        else 15
    )
    depts = [d.strip() for d in hospital.departments.split(",") if d.strip()]

    return HospitalResponse(
        id=hospital.id,
        name=hospital.name,
        city=hospital.city,
        address=hospital.address,
        phone=hospital.phone,
        email=hospital.email,
        departments=depts,
        emergency_24x7=hospital.emergency_24x7,
        is_active=hospital.is_active,
        active_doctors_count=len(doctors),
        active_queue_count=active_queue_count,
        estimated_avg_wait_mins=avg_wait,
        created_at=hospital.created_at,
    )


@router.get("", response_model=List[HospitalResponse], summary="List hospitals")
def list_hospitals(
    city: Optional[str] = Query(None, description="Filter by city name"),
    search: Optional[str] = Query(None, description="Search by hospital name or address"),
    department: Optional[str] = Query(None, description="Filter by department"),
    include_inactive: bool = Query(False),
    db: Session = Depends(get_db),
):
    query = db.query(Hospital)
    if not include_inactive:
        query = query.filter(Hospital.is_active.is_(True))
    if city:
        query = query.filter(Hospital.city.ilike(f"%{city.strip()}%"))
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            (Hospital.name.ilike(term)) | (Hospital.address.ilike(term))
        )
    if department:
        query = query.filter(Hospital.departments.ilike(f"%{department.strip()}%"))

    hospitals = query.order_by(Hospital.name.asc()).all()
    return [_serialize_hospital(db, h) for h in hospitals]


@router.get("/{hospital_id}", response_model=HospitalResponse, summary="Get hospital details")
def get_hospital(hospital_id: int, db: Session = Depends(get_db)):
    hospital = db.query(Hospital).filter(Hospital.id == hospital_id).first()
    if not hospital:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Hospital not found.",
        )
    return _serialize_hospital(db, hospital)


@router.post(
    "",
    response_model=HospitalResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a hospital (Admin only)",
)
def create_hospital(
    payload: HospitalCreate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    if current_admin.hospital_id is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Hospital-scoped administrators cannot create new hospitals.",
        )

    hospital = Hospital(
        name=payload.name.strip(),
        city=payload.city.strip(),
        address=payload.address.strip(),
        phone=payload.phone.strip(),
        email=payload.email.lower().strip(),
        departments=", ".join(d.strip() for d in payload.departments if d.strip())
        or "General Medicine",
        emergency_24x7=payload.emergency_24x7,
    )
    db.add(hospital)
    db.commit()
    db.refresh(hospital)
    return _serialize_hospital(db, hospital)


@router.put(
    "/{hospital_id}",
    response_model=HospitalResponse,
    summary="Update hospital details (Admin only)",
)
def update_hospital(
    hospital_id: int,
    payload: HospitalUpdate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    if current_admin.hospital_id is not None and current_admin.hospital_id != hospital_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only manage your assigned hospital.",
        )

    hospital = db.query(Hospital).filter(Hospital.id == hospital_id).first()
    if not hospital:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Hospital not found.",
        )

    update_data = payload.model_dump(exclude_unset=True)
    if "departments" in update_data and update_data["departments"] is not None:
        update_data["departments"] = ", ".join(
            d.strip() for d in update_data["departments"] if d.strip()
        )
    if "email" in update_data and update_data["email"] is not None:
        update_data["email"] = update_data["email"].lower().strip()

    for field, value in update_data.items():
        setattr(hospital, field, value)

    db.commit()
    db.refresh(hospital)
    return _serialize_hospital(db, hospital)

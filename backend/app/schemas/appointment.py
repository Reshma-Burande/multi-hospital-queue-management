from datetime import date, datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class AppointmentCreate(BaseModel):
    hospital_id: int
    doctor_id: int
    appointment_date: date
    time_slot: str = Field(..., min_length=3, max_length=50)
    reason: str = Field(..., min_length=3, max_length=500)


class AppointmentResponse(BaseModel):
    id: int
    patient_id: int
    hospital_id: int
    hospital_name: str
    doctor_id: int
    doctor_name: str
    specialization: str
    appointment_date: date
    time_slot: str
    reason: str
    status: str
    token_id: Optional[int] = None
    token_number: Optional[int] = None
    token_code: Optional[str] = None
    token_status: Optional[str] = None
    queue_position: int = 0
    estimated_wait_mins: int = 0
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

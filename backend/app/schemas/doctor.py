from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field


class DoctorCreate(BaseModel):
    hospital_id: int
    full_name: str = Field(..., min_length=2, max_length=120)
    specialization: str = Field(..., min_length=2, max_length=100)
    qualification: str = Field(..., min_length=2, max_length=120)
    experience_years: int = Field(5, ge=0, le=70)
    consultation_fee: int = Field(500, ge=0, le=50000)
    avg_consultation_mins: int = Field(15, ge=5, le=120)
    available_days: List[str] = Field(
        default_factory=lambda: ["Mon", "Tue", "Wed", "Thu", "Fri"]
    )
    start_time: str = Field("09:30 AM", min_length=4, max_length=20)
    end_time: str = Field("02:30 PM", min_length=4, max_length=20)
    is_available: bool = True


class DoctorUpdate(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=120)
    specialization: Optional[str] = Field(None, min_length=2, max_length=100)
    qualification: Optional[str] = Field(None, min_length=2, max_length=120)
    experience_years: Optional[int] = Field(None, ge=0, le=70)
    consultation_fee: Optional[int] = Field(None, ge=0, le=50000)
    avg_consultation_mins: Optional[int] = Field(None, ge=5, le=120)
    available_days: Optional[List[str]] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    is_available: Optional[bool] = None


class DoctorResponse(BaseModel):
    id: int
    hospital_id: int
    hospital_name: str = ""
    full_name: str
    specialization: str
    qualification: str
    experience_years: int
    consultation_fee: int
    avg_consultation_mins: int
    available_days: List[str]
    start_time: str
    end_time: str
    is_available: bool
    current_waiting_count: int = 0
    current_token: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

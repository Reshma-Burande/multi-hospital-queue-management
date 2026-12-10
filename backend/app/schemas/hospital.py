from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field


class HospitalBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=180)
    city: str = Field(..., min_length=2, max_length=100)
    address: str = Field(..., min_length=5, max_length=255)
    phone: str = Field(..., min_length=7, max_length=30)
    email: EmailStr
    departments: List[str] = Field(default_factory=lambda: ["General Medicine"])
    emergency_24x7: bool = True


class HospitalCreate(HospitalBase):
    pass


class HospitalUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=180)
    city: Optional[str] = Field(None, min_length=2, max_length=100)
    address: Optional[str] = Field(None, min_length=5, max_length=255)
    phone: Optional[str] = Field(None, min_length=7, max_length=30)
    email: Optional[EmailStr] = None
    departments: Optional[List[str]] = None
    emergency_24x7: Optional[bool] = None
    is_active: Optional[bool] = None


class HospitalResponse(BaseModel):
    id: int
    name: str
    city: str
    address: str
    phone: str
    email: EmailStr
    departments: List[str]
    emergency_24x7: bool
    is_active: bool
    active_doctors_count: int = 0
    active_queue_count: int = 0
    estimated_avg_wait_mins: int = 0
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

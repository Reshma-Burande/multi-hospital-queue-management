from datetime import date, datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict


QueueStatusLiteral = Literal[
    "waiting",
    "called",
    "in_progress",
    "completed",
    "skipped",
    "cancelled",
]


class QueueStatusUpdate(BaseModel):
    status: QueueStatusLiteral


class QueueTokenItem(BaseModel):
    id: int
    appointment_id: int
    hospital_id: int
    hospital_name: str
    doctor_id: int
    doctor_name: str
    patient_name: str
    queue_date: date
    time_slot: str
    token_number: int
    token_code: str
    status: str
    estimated_wait_mins: int
    actual_start_time: Optional[datetime] = None
    completed_time: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class LiveQueueResponse(BaseModel):
    hospital_id: Optional[int] = None
    doctor_id: Optional[int] = None
    queue_date: date
    now_serving_token: Optional[str] = None
    called_next_token: Optional[str] = None
    waiting_count: int
    tokens: List[QueueTokenItem]


class DoctorQueueSummary(BaseModel):
    doctor_id: int
    doctor_name: str
    specialization: str
    waiting_count: int
    completed_today: int
    current_token: Optional[str] = None
    avg_consultation_mins: int


class AdminDashboardResponse(BaseModel):
    hospital_id: Optional[int] = None
    hospital_name: str
    stats_date: date
    today_appointments: int
    active_queue_count: int
    completed_today: int
    cancelled_today: int
    avg_wait_mins: int
    doctor_breakdown: List[DoctorQueueSummary]

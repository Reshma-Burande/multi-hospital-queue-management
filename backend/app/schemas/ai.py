from datetime import date
from typing import List, Optional
from pydantic import BaseModel, Field


class AssistantRequest(BaseModel):
    message: str = Field(..., min_length=2, max_length=1000)
    hospital_id: Optional[int] = None


class AssistantResponse(BaseModel):
    reply: str
    source: str  # "gemini_ai" | "grounded_directory_fallback" | "safety_guardrail"
    retrieved_sources: List[str] = Field(default_factory=list)
    disclaimer: str = (
        "General hospital service information only. Not medical diagnosis or treatment advice."
    )


class RagChunkResponse(BaseModel):
    id: str
    title: str
    category: str
    content: str
    score: float


class WaitTimePredictRequest(BaseModel):
    doctor_id: int
    hospital_id: Optional[int] = None
    queue_date: Optional[date] = None
    token_id: Optional[int] = None


class WaitTimePredictResponse(BaseModel):
    doctor_id: int
    doctor_name: str
    queue_date: date
    # Actual Queue Position (real database state, strictly separate from prediction)
    actual_queue_position: Optional[int] = None
    actual_patients_ahead: int
    # Estimated Wait Time (AI / historical model output, clearly labeled)
    is_estimate: bool = True
    estimate_label: str = "Estimated Wait Time (Advisory Only — Subject to Change)"
    estimated_wait_mins: int
    confidence_range_mins: str
    avg_consultation_mins: int
    historical_avg_mins: Optional[float] = None
    data_basis: str  # "live_and_historical_db" | "sample_historical_baseline"
    method: str  # "gemini_ai" | "historical_baseline_fallback"
    explanation: str

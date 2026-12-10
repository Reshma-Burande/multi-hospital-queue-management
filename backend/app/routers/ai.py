from datetime import date
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_optional_current_user
from app.integrations.rag_service import retrieve_relevant_context
from app.models.doctor import Doctor
from app.models.user import User
from app.schemas.ai import (
    AssistantRequest,
    AssistantResponse,
    RagChunkResponse,
    WaitTimePredictRequest,
    WaitTimePredictResponse,
)
from app.services.ai_service import predict_wait_time, run_hospital_assistant

router = APIRouter(prefix="/api/ai", tags=["AI & Wait Prediction"])


@router.post(
    "/assistant",
    response_model=AssistantResponse,
    summary="Ask the AI hospital service assistant (non-diagnostic)",
)
def ai_assistant(
    payload: AssistantRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_current_user),
):
    return run_hospital_assistant(
        db=db,
        user=current_user,
        message=payload.message.strip(),
        hospital_id=payload.hospital_id,
    )


@router.post(
    "/predict-wait-time",
    response_model=WaitTimePredictResponse,
    summary="Predict estimated waiting time separately from actual queue position",
)
def ai_predict_wait_time(
    payload: WaitTimePredictRequest,
    db: Session = Depends(get_db),
):
    doctor = db.query(Doctor).filter(Doctor.id == payload.doctor_id).first()
    if not doctor:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Doctor not found.",
        )

    target_date = payload.queue_date or date.today()
    return predict_wait_time(
        db=db,
        doctor=doctor,
        queue_date=target_date,
        token_id=payload.token_id,
    )


@router.get(
    "/rag/search",
    response_model=List[RagChunkResponse],
    summary="Retrieve relevant hospital FAQ & service snippets via RAG",
)
def rag_search(
    query: str = Query(..., min_length=2),
    hospital_id: Optional[int] = Query(None),
    top_k: int = Query(3, ge=1, le=10),
    db: Session = Depends(get_db),
):
    return retrieve_relevant_context(
        db=db,
        query=query,
        hospital_id=hospital_id,
        top_k=top_k,
    )

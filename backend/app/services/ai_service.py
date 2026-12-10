import json
import re
from datetime import date
from typing import Optional
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.integrations.rag_service import retrieve_relevant_context
from app.models.ai_chat_log import AIChatLog
from app.models.appointment import Appointment
from app.models.doctor import Doctor
from app.models.hospital import Hospital
from app.models.queue_token import QueueToken
from app.models.user import User
from app.schemas.ai import AssistantResponse, WaitTimePredictResponse
from app.services.queue_service import (
    ACTIVE_QUEUE_STATUSES,
    compute_doctor_wait_metrics,
    compute_duration_minutes,
    get_queue_position,
)

# Sample historical consultation duration baselines (minutes) used only when
# no completed consultations exist yet in SQLite for a doctor.
SAMPLE_HISTORICAL_PACE_BY_SPEC = {
    "cardiology": 16.0,
    "neurology": 21.0,
    "orthopedics": 18.0,
    "pediatrics": 14.0,
    "dermatology": 11.0,
    "general medicine": 13.0,
    "ent": 12.0,
}

MEDICAL_ADVICE_PATTERNS = (
    r"\bdiagnos(e|is)\b",
    r"\bprescrib(e|ed|ing)\b",
    r"\bwhat medicine\b",
    r"\bwhich medicine\b",
    r"\bwhat tablet\b",
    r"\bdosage\b",
    r"\btreatment for\b",
    r"\bcure for\b",
    r"\bdo i have\b",
    r"\bam i suffering from\b",
)

ASSISTANT_DISCLAIMER = (
    "General hospital service information only. Not medical diagnosis or treatment advice."
)


def _is_medical_diagnosis_or_treatment_query(message: str) -> bool:
    text = message.lower()
    return any(re.search(pattern, text) for pattern in MEDICAL_ADVICE_PATTERNS)


def _build_service_context(db: Session, hospital_id: Optional[int] = None) -> str:
    hospitals_query = db.query(Hospital).filter(Hospital.is_active.is_(True))
    if hospital_id is not None:
        hospitals_query = hospitals_query.filter(Hospital.id == hospital_id)
    hospitals = hospitals_query.all()

    doctors_query = db.query(Doctor)
    if hospital_id is not None:
        doctors_query = doctors_query.filter(Doctor.hospital_id == hospital_id)
    doctors = doctors_query.all()

    today = date.today()
    hospital_lines = [
        f"- {h.name} | City: {h.city} | Address: {h.address} | Phone: {h.phone} | "
        f"Departments: {h.departments} | 24x7 Care: {'Yes' if h.emergency_24x7 else 'No'}"
        for h in hospitals
    ]
    doctor_lines = []
    for d in doctors:
        waiting = (
            db.query(func.count(QueueToken.id))
            .filter(
                QueueToken.doctor_id == d.id,
                QueueToken.queue_date == today,
                QueueToken.status.in_(ACTIVE_QUEUE_STATUSES),
            )
            .scalar()
            or 0
        )
        doctor_lines.append(
            f"- {d.full_name} ({d.specialization}, {d.qualification}) | "
            f"Hours: {d.start_time}-{d.end_time} ({d.available_days}) | "
            f"Fee: INR {d.consultation_fee} | Available: {'Yes' if d.is_available else 'No'} | "
            f"Today's active queue: {waiting}"
        )

    return (
        "Hospital Directory:\n"
        + ("\n".join(hospital_lines) or "No active hospitals.")
        + "\n\nDoctor Directory & Timings:\n"
        + ("\n".join(doctor_lines) or "No doctors listed.")
        + "\n\nService Policies:\n"
        + "- Booking an appointment automatically generates a daily queue token (e.g., T-001).\n"
        + "- Patients can view live queue status on /queue and cancel upcoming appointments from /patient/dashboard.\n"
        + "- Estimated waiting times are advisory predictions separate from actual queue position."
    )


def _fallback_service_reply(db: Session, message: str, hospital_id: Optional[int]) -> str:
    msg_lower = message.lower()
    hospitals = db.query(Hospital).filter(Hospital.is_active.is_(True)).all()
    doctors = db.query(Doctor).filter(Doctor.is_available.is_(True))
    if hospital_id is not None:
        doctors = doctors.filter(Doctor.hospital_id == hospital_id)
    all_doctors = doctors.all()

    # Check if user asked about a specific specialty or department
    matched_docs = [
        d for d in all_doctors
        if d.specialization.lower() in msg_lower
        or any(word in d.specialization.lower() for word in msg_lower.split() if len(word) > 3)
    ]
    if matched_docs:
        details = "; ".join(
            f"{d.full_name} ({d.specialization}, {d.start_time}-{d.end_time}, Fee ₹{d.consultation_fee})"
            for d in matched_docs[:3]
        )
        return (
            f"Here are available specialists matching your hospital service query: {details}. "
            "You can book an appointment online to receive an automatic queue token."
        )

    if any(k in msg_lower for k in ("token", "queue", "cancel", "book", "appointment", "hours", "timing", "fee")):
        hosp_summary = ", ".join(f"{h.name} ({h.city})" for h in hospitals[:3]) or "our partner hospitals"
        return (
            f"Hospital Service Info: You can browse {hosp_summary} on the Hospitals and Doctors pages, "
            "check OPD timings and fees, and book an appointment to receive an automatic queue token (e.g., T-001). "
            "Upcoming appointments can be cancelled anytime from your Patient Dashboard."
        )

    hosp_list = ", ".join(f"{h.name} ({h.city}: {h.departments})" for h in hospitals[:3])
    return (
        f"Partner Hospitals & Departments: {hosp_list or 'No active hospitals found.'}. "
        "Ask about hospital locations, departments, OPD timings, consultation fees, booking, or queue tokens."
    )


def run_hospital_assistant(
    db: Session,
    user: Optional[User],
    message: str,
    hospital_id: Optional[int] = None,
) -> AssistantResponse:
    """Answer general hospital service queries using RAG + Gemini grounded on SQLite data."""
    retrieved_sources = []
    if _is_medical_diagnosis_or_treatment_query(message):
        reply_text = (
            "I cannot provide medical diagnoses, prescriptions, or treatment recommendations. "
            "Please consult a qualified doctor for medical advice, or seek immediate emergency care for urgent symptoms. "
            "I can help with general hospital service questions such as hospital locations, departments, OPD timings, fees, booking, and queue tracking."
        )
        source = "safety_guardrail"
    else:
        rag_chunks = retrieve_relevant_context(db, message, hospital_id=hospital_id, top_k=3)
        retrieved_sources = [chunk["title"] for chunk in rag_chunks]
        rag_context = "\n".join(
            f"[{chunk['category']}] {chunk['title']}: {chunk['content']}"
            for chunk in rag_chunks
        )
        context = _build_service_context(db, hospital_id)
        reply_text = ""
        source = "grounded_directory_fallback"

        if settings.GEMINI_API_KEY.strip():
            try:
                from google import genai

                client = genai.Client(api_key=settings.GEMINI_API_KEY.strip())
                prompt = (
                    "You are MediQueue AI Hospital Service Assistant. "
                    "Your ONLY role is answering general hospital service queries "
                    "(departments, hospital addresses, OPD hours, consultation fees, appointment booking, cancellations, and queue token info). "
                    "STRICT RULE: NEVER provide medical diagnosis, symptom interpretation, medications, or treatment recommendations. "
                    "If asked for medical advice, politely decline and advise consulting a qualified doctor. "
                    "Use ONLY the retrieved FAQs and verified hospital/doctor catalog below.\n\n"
                    f"Retrieved FAQ & Service Knowledge (RAG):\n{rag_context or 'None'}\n\n"
                    f"{context}\n\n"
                    f"User query: {message}"
                )
                response = client.models.generate_content(
                    model=settings.GEMINI_MODEL,
                    contents=prompt,
                )
                if response and response.text:
                    reply_text = response.text.strip()
                    source = "gemini_ai"
            except Exception:
                reply_text = ""

        if not reply_text:
            fallback_base = _fallback_service_reply(db, message, hospital_id)
            if rag_chunks:
                top_faq = rag_chunks[0]
                reply_text = f"{top_faq['title']}: {top_faq['content']} | {fallback_base}"
            else:
                reply_text = fallback_base
            source = "grounded_directory_fallback"

    log_entry = AIChatLog(
        user_id=user.id if user else None,
        hospital_id=hospital_id,
        user_message=message,
        ai_response=reply_text,
    )
    db.add(log_entry)
    db.commit()

    return AssistantResponse(
        reply=reply_text,
        source=source,
        retrieved_sources=retrieved_sources,
        disclaimer=ASSISTANT_DISCLAIMER,
    )


def _get_historical_avg_across_all_dates(db: Session, doctor_id: int) -> Optional[float]:
    completed = (
        db.query(QueueToken)
        .filter(
            QueueToken.doctor_id == doctor_id,
            QueueToken.status == "completed",
            QueueToken.actual_start_time.isnot(None),
            QueueToken.completed_time.isnot(None),
        )
        .order_by(QueueToken.id.desc())
        .limit(30)
        .all()
    )
    durations = [
        mins
        for tok in completed
        if (mins := compute_duration_minutes(tok.actual_start_time, tok.completed_time)) is not None
    ]
    if not durations:
        return None
    return round(sum(durations) / len(durations), 1)


def predict_wait_time(
    db: Session,
    doctor: Doctor,
    queue_date: date,
    token_id: Optional[int] = None,
) -> WaitTimePredictResponse:
    """
    Predict estimated waiting time separately from actual queue position.
    Uses live SQLite appointment/queue counts + historical consultation durations
    (or sample historical baseline when no completed history exists), enhanced by Gemini API.
    """
    patients_ahead, observed_today, _ = compute_doctor_wait_metrics(
        db=db,
        doctor=doctor,
        queue_date=queue_date,
        target_token_id=token_id,
    )

    actual_position: Optional[int] = None
    if token_id is not None:
        tok = db.query(QueueToken).filter(QueueToken.id == token_id).first()
        actual_position = get_queue_position(db, tok)

    total_appointments_date = (
        db.query(func.count(Appointment.id))
        .filter(
            Appointment.doctor_id == doctor.id,
            Appointment.appointment_date == queue_date,
            Appointment.status != "cancelled",
        )
        .scalar()
        or 0
    )

    historical_db_avg = observed_today or _get_historical_avg_across_all_dates(db, doctor.id)
    if historical_db_avg is not None:
        historical_avg = historical_db_avg
        data_basis = "live_and_historical_db"
    else:
        historical_avg = SAMPLE_HISTORICAL_PACE_BY_SPEC.get(
            doctor.specialization.lower(),
            float(doctor.avg_consultation_mins),
        )
        data_basis = "sample_historical_baseline"

    blended_pace = (doctor.avg_consultation_mins + historical_avg) / 2.0
    baseline_wait = int(round(patients_ahead * blended_pace))

    estimated_wait = baseline_wait
    method = "historical_baseline_fallback"
    explanation = (
        f"Estimated from {patients_ahead} patient(s) ahead in queue, "
        f"{total_appointments_date} active appointment(s) on {queue_date}, "
        f"and {'observed SQLite history' if data_basis == 'live_and_historical_db' else 'sample historical specialty baseline'} "
        f"({historical_avg} mins/visit)."
    )

    if settings.GEMINI_API_KEY.strip() and patients_ahead > 0:
        try:
            from google import genai

            client = genai.Client(api_key=settings.GEMINI_API_KEY.strip())
            prompt = (
                "Predict outpatient waiting time in minutes (advisory estimate only) as strict JSON "
                'with keys "estimated_wait_mins" (int) and "explanation" (one concise sentence). '
                f"Inputs: patients_ahead={patients_ahead}, "
                f"total_appointments_on_date={total_appointments_date}, "
                f"doctor_configured_avg_mins={doctor.avg_consultation_mins}, "
                f"historical_avg_mins={historical_avg}, "
                f"data_basis={data_basis}, "
                f"baseline_estimate_mins={baseline_wait}, "
                f"specialization={doctor.specialization}."
            )
            response = client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=prompt,
            )
            raw = (response.text or "").strip().strip("`")
            if raw.startswith("json"):
                raw = raw[4:].strip()
            parsed = json.loads(raw)
            ai_mins = int(parsed.get("estimated_wait_mins", baseline_wait))
            if 0 <= ai_mins <= 600:
                estimated_wait = ai_mins
                explanation = str(parsed.get("explanation") or explanation)
                method = "gemini_ai"
        except Exception:
            pass

    low = max(0, int(round(estimated_wait * 0.85)))
    high = max(low, int(round(estimated_wait * 1.2)))
    confidence_range = f"{low}-{high} mins" if estimated_wait > 0 else "0 mins"

    return WaitTimePredictResponse(
        doctor_id=doctor.id,
        doctor_name=doctor.full_name,
        queue_date=queue_date,
        actual_queue_position=actual_position,
        actual_patients_ahead=patients_ahead,
        is_estimate=True,
        estimate_label="Estimated Wait Time (Advisory Only — Subject to Change)",
        estimated_wait_mins=estimated_wait,
        confidence_range_mins=confidence_range,
        avg_consultation_mins=doctor.avg_consultation_mins,
        historical_avg_mins=historical_avg,
        data_basis=data_basis,
        method=method,
        explanation=explanation,
    )

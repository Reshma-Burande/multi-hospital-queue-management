"""Idempotent database seed script for MediQueue AI."""

from datetime import date
from app.core.database import Base, SessionLocal, engine
from app.core.security import hash_password
import app.models  # noqa: F401
from app.models.appointment import Appointment
from app.models.doctor import Doctor
from app.models.hospital import Hospital
from app.models.queue_token import QueueToken
from app.models.user import User
from app.services.queue_service import recalculate_queue_wait_times


def seed_database() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if db.query(Hospital).count() == 0:
            hospitals = [
                Hospital(
                    name="Apex Care Multi-Specialty Hospital",
                    city="Pune",
                    address="142 Baner Main Road, Baner, Pune 411045",
                    phone="+91 20 6712 4400",
                    email="care@apexhospital.example.com",
                    departments="Cardiology, General Medicine, Orthopedics, Pediatrics",
                    emergency_24x7=True,
                ),
                Hospital(
                    name="Metro Heart & Neuro Institute",
                    city="Mumbai",
                    address="88 Linking Road, Bandra West, Mumbai 400050",
                    phone="+91 22 4901 8800",
                    email="info@metroheart.example.com",
                    departments="Cardiology, Neurology, Pulmonology",
                    emergency_24x7=True,
                ),
                Hospital(
                    name="Sunrise City General Hospital",
                    city="Pune",
                    address="27 MG Road, Camp, Pune 411001",
                    phone="+91 20 2613 9100",
                    email="support@sunrisecity.example.com",
                    departments="General Medicine, Dermatology, ENT, Pediatrics",
                    emergency_24x7=False,
                ),
            ]
            db.add_all(hospitals)
            db.flush()

            doctors = [
                Doctor(
                    hospital_id=hospitals[0].id,
                    full_name="Dr. Aarav Deshmukh",
                    specialization="Cardiology",
                    qualification="MD, DM (Cardiology)",
                    experience_years=12,
                    consultation_fee=700,
                    avg_consultation_mins=15,
                    available_days="Mon,Tue,Wed,Thu,Fri",
                    start_time="09:30 AM",
                    end_time="02:00 PM",
                    is_available=True,
                ),
                Doctor(
                    hospital_id=hospitals[0].id,
                    full_name="Dr. Meera Kulkarni",
                    specialization="General Medicine",
                    qualification="MBBS, MD (Internal Medicine)",
                    experience_years=9,
                    consultation_fee=500,
                    avg_consultation_mins=12,
                    available_days="Mon,Tue,Wed,Thu,Fri,Sat",
                    start_time="10:00 AM",
                    end_time="04:00 PM",
                    is_available=True,
                ),
                Doctor(
                    hospital_id=hospitals[1].id,
                    full_name="Dr. Kavita Iyer",
                    specialization="Neurology",
                    qualification="MD, DM (Neurology)",
                    experience_years=15,
                    consultation_fee=900,
                    avg_consultation_mins=20,
                    available_days="Mon,Tue,Thu,Fri",
                    start_time="10:00 AM",
                    end_time="03:00 PM",
                    is_available=True,
                ),
                Doctor(
                    hospital_id=hospitals[2].id,
                    full_name="Dr. Priya Sharma",
                    specialization="Dermatology",
                    qualification="MBBS, DDVL",
                    experience_years=8,
                    consultation_fee=550,
                    avg_consultation_mins=10,
                    available_days="Mon,Tue,Wed,Thu,Sat",
                    start_time="10:30 AM",
                    end_time="04:30 PM",
                    is_available=True,
                ),
            ]
            db.add_all(doctors)
            db.flush()

        if not db.query(User).filter(User.email == "admin@mediqueue.example.com").first():
            admin = User(
                full_name="Hospital System Admin",
                email="admin@mediqueue.example.com",
                phone="+91 20 6712 4499",
                password_hash=hash_password("Admin@123"),
                role="admin",
                hospital_id=None,
            )
            db.add(admin)

        patient = db.query(User).filter(User.email == "riya.patil@example.com").first()
        if not patient:
            patient = User(
                full_name="Riya Patil",
                email="riya.patil@example.com",
                phone="+91 98230 11223",
                password_hash=hash_password("Patient@123"),
                role="patient",
                hospital_id=None,
            )
            db.add(patient)
            db.flush()

        if db.query(Appointment).count() == 0:
            first_doc = db.query(Doctor).order_by(Doctor.id.asc()).first()
            if first_doc:
                today = date.today()
                appt = Appointment(
                    patient_id=patient.id,
                    hospital_id=first_doc.hospital_id,
                    doctor_id=first_doc.id,
                    appointment_date=today,
                    time_slot="10:30 AM - 11:00 AM",
                    reason="Routine blood pressure follow-up",
                    status="booked",
                )
                db.add(appt)
                db.flush()
                token = QueueToken(
                    appointment_id=appt.id,
                    hospital_id=first_doc.hospital_id,
                    doctor_id=first_doc.id,
                    queue_date=today,
                    token_number=1,
                    token_code="T-001",
                    status="waiting",
                    estimated_wait_mins=0,
                )
                db.add(token)
                db.flush()
                recalculate_queue_wait_times(db, first_doc.id, today)

        db.commit()
        print("Database seeded successfully.")
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()

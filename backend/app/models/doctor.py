from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import relationship
from app.core.database import Base


class Doctor(Base):
    __tablename__ = "doctors"

    id = Column(Integer, primary_key=True, index=True)
    hospital_id = Column(Integer, ForeignKey("hospitals.id", ondelete="CASCADE"), nullable=False, index=True)
    full_name = Column(String(120), nullable=False, index=True)
    specialization = Column(String(100), nullable=False, index=True)
    qualification = Column(String(120), nullable=False)
    experience_years = Column(Integer, nullable=False, default=5)
    consultation_fee = Column(Integer, nullable=False, default=500)
    avg_consultation_mins = Column(Integer, nullable=False, default=15)
    available_days = Column(String(100), nullable=False, default="Mon,Tue,Wed,Thu,Fri")
    start_time = Column(String(20), nullable=False, default="09:30 AM")
    end_time = Column(String(20), nullable=False, default="02:30 PM")
    is_available = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    hospital = relationship("Hospital", back_populates="doctors")
    appointments = relationship("Appointment", back_populates="doctor")
    queue_tokens = relationship("QueueToken", back_populates="doctor")

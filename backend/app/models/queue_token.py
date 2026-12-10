from sqlalchemy import (
    Column,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import relationship
from app.core.database import Base


class QueueToken(Base):
    __tablename__ = "queue_tokens"
    __table_args__ = (
        UniqueConstraint(
            "doctor_id",
            "queue_date",
            "token_number",
            name="uq_doctor_date_token",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    appointment_id = Column(
        Integer,
        ForeignKey("appointments.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    hospital_id = Column(Integer, ForeignKey("hospitals.id", ondelete="CASCADE"), nullable=False, index=True)
    doctor_id = Column(Integer, ForeignKey("doctors.id", ondelete="CASCADE"), nullable=False, index=True)
    queue_date = Column(Date, nullable=False, index=True)
    token_number = Column(Integer, nullable=False)
    token_code = Column(String(20), nullable=False)
    status = Column(
        String(20),
        nullable=False,
        default="waiting",
    )  # waiting | called | in_progress | completed | skipped | cancelled
    estimated_wait_mins = Column(Integer, nullable=False, default=0)
    actual_start_time = Column(DateTime(timezone=True), nullable=True)
    completed_time = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    appointment = relationship("Appointment", back_populates="queue_token")
    doctor = relationship("Doctor", back_populates="queue_tokens")

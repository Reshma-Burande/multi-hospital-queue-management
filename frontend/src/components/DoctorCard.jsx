import { Link } from 'react-router-dom';
import { Building2, Clock, CalendarDays, IndianRupee } from 'lucide-react';
import StatusBadge from './StatusBadge';

export default function DoctorCard({ doctor }) {
  return (
    <article className="card card-hover" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      <div className="flex-between" style={{ alignItems: 'flex-start' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.1rem' }}>{doctor.fullName}</h3>
          <p className="text-sm" style={{ margin: '0.2rem 0 0', color: 'var(--primary-dark)', fontWeight: 600 }}>
            {doctor.specialization}
          </p>
          <p className="text-sm text-muted" style={{ margin: '0.15rem 0 0' }}>
            {doctor.qualification} • {doctor.experienceYears} yrs exp
          </p>
        </div>
        <StatusBadge status={doctor.isAvailable ? 'available' : 'unavailable'} />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.87rem', color: 'var(--text-secondary)' }}>
        <div className="flex-center">
          <Building2 size={15} color="var(--primary)" />
          <span>{doctor.hospitalName}</span>
        </div>
        <div className="flex-center">
          <CalendarDays size={15} color="var(--primary)" />
          <span>{doctor.availableDays.join(', ')} • {doctor.hours}</span>
        </div>
        <div className="flex-center">
          <Clock size={15} color="var(--accent)" />
          <span>Avg consultation: {doctor.avgConsultationMins} mins</span>
        </div>
        <div className="flex-center">
          <IndianRupee size={15} color="var(--primary)" />
          <span>Consultation fee: ₹{doctor.consultationFee}</span>
        </div>
      </div>

      <div
        className="flex-between"
        style={{
          background: 'var(--primary-subtle)',
          borderRadius: 'var(--radius-sm)',
          padding: '0.65rem 0.85rem',
          fontSize: '0.83rem',
        }}
      >
        <span>
          Now Serving: <strong>{doctor.currentToken}</strong>
        </span>
        <span>
          Waiting: <strong>{doctor.currentWaitingCount}</strong>
        </span>
      </div>

      <div className="flex-between" style={{ marginTop: 'auto' }}>
        <Link
          to={`/queue?doctorId=${doctor.id}`}
          className="btn btn-secondary btn-sm"
        >
          Live Queue
        </Link>
        <Link
          to={`/book?hospitalId=${doctor.hospitalId}&doctorId=${doctor.id}`}
          className="btn btn-primary btn-sm"
        >
          Book Appointment
        </Link>
      </div>
    </article>
  );
}

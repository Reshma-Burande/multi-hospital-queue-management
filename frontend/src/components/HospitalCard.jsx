import { Link } from 'react-router-dom';
import { MapPin, Phone, Users, Clock, ArrowRight, ShieldPlus } from 'lucide-react';

export default function HospitalCard({ hospital }) {
  return (
    <article className="card card-hover" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <div className="flex-between" style={{ alignItems: 'flex-start' }}>
        <div>
          <span className="badge badge-blue mb-1">{hospital.city}</span>
          <h3 style={{ margin: '0.35rem 0 0.25rem', fontSize: '1.15rem' }}>
            {hospital.name}
          </h3>
        </div>
        {hospital.emergency24x7 && (
          <span className="badge badge-success">
            <ShieldPlus size={13} />
            24x7 Care
          </span>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
        <div className="flex-center">
          <MapPin size={15} color="var(--primary)" />
          <span>{hospital.address}</span>
        </div>
        <div className="flex-center">
          <Phone size={15} color="var(--primary)" />
          <span>{hospital.phone}</span>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
        {hospital.departments.map((dept) => (
          <span key={dept} className="badge badge-neutral">
            {dept}
          </span>
        ))}
      </div>

      <div
        className="flex-between"
        style={{
          background: 'var(--primary-subtle)',
          borderRadius: 'var(--radius-sm)',
          padding: '0.7rem 0.85rem',
          fontSize: '0.84rem',
        }}
      >
        <span className="flex-center">
          <Users size={15} color="var(--primary)" />
          <strong>{hospital.activeQueueCount}</strong> in queue
        </span>
        <span className="flex-center">
          <Clock size={15} color="var(--accent)" />
          ~<strong>{hospital.estimatedAvgWaitMins} min</strong> avg wait
        </span>
      </div>

      <div className="flex-between" style={{ marginTop: 'auto', paddingTop: '0.35rem' }}>
        <Link
          to={`/doctors?hospitalId=${hospital.id}`}
          className="btn btn-secondary btn-sm"
        >
          View Doctors ({hospital.activeDoctorsCount})
        </Link>
        <Link
          to={`/book?hospitalId=${hospital.id}`}
          className="btn btn-primary btn-sm"
        >
          Book Visit
          <ArrowRight size={14} />
        </Link>
      </div>
    </article>
  );
}

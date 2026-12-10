import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div>
          <strong style={{ color: 'var(--text)' }}>MediQueue AI</strong> — Smart
          Hospital Queue &amp; Appointment Management System
        </div>
        <div className="footer-links">
          <Link to="/hospitals">Hospitals</Link>
          <Link to="/doctors">Doctors</Link>
          <Link to="/book">Book Appointment</Link>
          <Link to="/queue">Live Queue</Link>
          <Link to="/patient/dashboard">Patient Portal</Link>
          <Link to="/admin/dashboard">Admin Portal</Link>
        </div>
      </div>
    </footer>
  );
}

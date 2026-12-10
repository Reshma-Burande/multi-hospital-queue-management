import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Ticket, Clock, UserCheck, XCircle, RefreshCw } from 'lucide-react';
import { cancelAppointment, fetchMyAppointments } from '../api/appointmentApi';
import { mapAppointmentFromApi } from '../api/mappers';
import { parseApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import SampleDataNotice from '../components/SampleDataNotice';
import AiAssistantPanel from '../components/AiAssistantPanel';

export default function PatientDashboardPage() {
  const { user, isAuthenticated, loadingAuth } = useAuth();
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState('all');
  const [apiStatus, setApiStatus] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);

  const loadAppointments = useCallback(async () => {
    if (!isAuthenticated) {
      setAppointments([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const data = await fetchMyAppointments();
      setAppointments(Array.isArray(data) ? data.map(mapAppointmentFromApi) : []);
    } catch (err) {
      const parsed = parseApiError(err, 'GET /api/appointments/my');
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!loadingAuth) {
      loadAppointments();
    }
  }, [loadingAuth, loadAppointments]);

  const activeAppointment = appointments.find(
    (a) => a.status === 'checked_in' || a.status === 'booked' || a.status === 'in_consultation'
  );

  const filteredAppointments = useMemo(() => {
    if (filterTab === 'all') return appointments;
    if (filterTab === 'upcoming') {
      return appointments.filter(
        (a) =>
          a.status === 'booked' ||
          a.status === 'checked_in' ||
          a.status === 'in_consultation'
      );
    }
    return appointments.filter((a) => a.status === filterTab);
  }, [appointments, filterTab]);

  async function handleCancel(appointmentId) {
    setCancellingId(appointmentId);
    setApiStatus(null);
    try {
      await cancelAppointment(appointmentId);
      setApiStatus({
        type: 'success',
        message: `Appointment #${appointmentId} cancelled and queue token updated.`,
      });
      await loadAppointments();
    } catch (err) {
      const parsed = parseApiError(
        err,
        `PATCH /api/appointments/${appointmentId}/cancel`
      );
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setCancellingId(null);
    }
  }

  if (!loadingAuth && !isAuthenticated) {
    return (
      <section className="page-section">
        <div className="container">
          <div className="card" style={{ textAlign: 'center', padding: '2.75rem' }}>
            <h1 style={{ marginTop: 0 }}>Sign In to View Your Patient Dashboard</h1>
            <p className="text-muted">
              Log in with your patient account to see your booked appointments, live
              queue tokens, and AI assistant.
            </p>
            <div className="flex-center" style={{ justifyContent: 'center', gap: '0.75rem' }}>
              <Link to="/login" className="btn btn-primary">
                Sign In
              </Link>
              <Link to="/register" className="btn btn-secondary">
                Register Account
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="page-section">
      <div className="container">
        <div className="page-header">
          <div>
            <span className="badge badge-blue mb-1">
              <UserCheck size={13} />
              Patient Account #{user?.id}
            </span>
            <h1 className="page-title">
              Welcome, {user?.full_name || 'Patient'}
            </h1>
            <p className="page-subtitle">
              {user?.email} • {user?.phone}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={loadAppointments}
              disabled={loading}
            >
              <RefreshCw size={15} />
              Refresh
            </button>
            <Link to="/book" className="btn btn-primary">
              + Book New Appointment
            </Link>
          </div>
        </div>

        <SampleDataNotice apiStatus={apiStatus} />

        {/* Top Row: Active Token + KPI Cards */}
        <div className="grid-3 mb-3">
          {activeAppointment ? (
            <div className="token-highlight">
              <div className="flex-between">
                <span className="text-sm" style={{ opacity: 0.9 }}>
                  Your Next Active Token
                </span>
                <Ticket size={18} />
              </div>
              <div className="token-number-lg mt-1">
                {activeAppointment.tokenCode}
              </div>
              <div className="text-sm mt-1" style={{ opacity: 0.94 }}>
                {activeAppointment.doctorName} ({activeAppointment.specialization})
              </div>
              <div className="flex-between mt-2" style={{ fontSize: '0.86rem' }}>
                <span>Est. Wait: ~{activeAppointment.estimatedWaitMins} mins</span>
                <Link
                  to={`/queue?doctorId=${activeAppointment.doctorId}`}
                  style={{ textDecoration: 'underline', fontWeight: 600 }}
                >
                  Track Live →
                </Link>
              </div>
            </div>
          ) : (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <div className="text-sm text-muted mb-1">Active Queue Token</div>
              <div style={{ fontWeight: 700, fontSize: '1.15rem' }}>No active token</div>
              <Link to="/book" className="text-sm mt-1" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                Book an appointment to generate a token →
              </Link>
            </div>
          )}

          <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <div className="flex-center text-muted text-sm mb-1">
              <Calendar size={16} color="var(--primary)" />
              <span>Upcoming Visits</span>
            </div>
            <div style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--text)' }}>
              {
                appointments.filter(
                  (a) =>
                    a.status === 'booked' ||
                    a.status === 'checked_in' ||
                    a.status === 'in_consultation'
                ).length
              }
            </div>
            <p className="text-sm text-muted" style={{ margin: '0.35rem 0 0' }}>
              {activeAppointment
                ? `Next visit on ${activeAppointment.appointmentDate}`
                : 'No upcoming appointments'}
            </p>
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <div className="flex-center text-muted text-sm mb-1">
              <Clock size={16} color="var(--accent)" />
              <span>Completed Consultations</span>
            </div>
            <div style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--text)' }}>
              {appointments.filter((a) => a.status === 'completed').length}
            </div>
            <p className="text-sm text-muted" style={{ margin: '0.35rem 0 0' }}>
              Total appointment records: {appointments.length}
            </p>
          </div>
        </div>

        {/* Appointments Table */}
        <div className="card mb-3">
          <div className="flex-between mb-2" style={{ flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: '1.2rem' }}>My Appointments</h2>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {['all', 'upcoming', 'completed', 'cancelled'].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  className={`btn btn-sm ${
                    filterTab === tab ? 'btn-primary' : 'btn-secondary'
                  }`}
                  onClick={() => setFilterTab(tab)}
                  style={{ textTransform: 'capitalize' }}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <p className="text-muted">Loading your appointments...</p>
          ) : filteredAppointments.length === 0 ? (
            <p className="text-muted">No appointments found in this view.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>Hospital &amp; Doctor</th>
                    <th>Date &amp; Slot</th>
                    <th>Est. Wait</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAppointments.map((appt) => {
                    const canCancel =
                      appt.status === 'booked' || appt.status === 'checked_in';
                    return (
                      <tr key={appt.id}>
                        <td>
                          <strong style={{ color: 'var(--primary-dark)' }}>
                            {appt.tokenCode}
                          </strong>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{appt.doctorName}</div>
                          <div className="text-sm text-muted">
                            {appt.hospitalName} • {appt.specialization}
                          </div>
                        </td>
                        <td>
                          <div>{appt.appointmentDate}</div>
                          <div className="text-sm text-muted">{appt.timeSlot}</div>
                        </td>
                        <td>
                          {appt.estimatedWaitMins > 0
                            ? `~${appt.estimatedWaitMins} mins`
                            : '—'}
                        </td>
                        <td>
                          <StatusBadge status={appt.status} />
                        </td>
                        <td>
                          {canCancel ? (
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-sm"
                              onClick={() => handleCancel(appt.id)}
                              disabled={cancellingId === appt.id}
                            >
                              <XCircle size={14} />
                              {cancellingId === appt.id ? 'Cancelling...' : 'Cancel'}
                            </button>
                          ) : (
                            <span className="text-sm text-muted">No action</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* AI Assistant */}
        <AiAssistantPanel />
      </div>
    </section>
  );
}

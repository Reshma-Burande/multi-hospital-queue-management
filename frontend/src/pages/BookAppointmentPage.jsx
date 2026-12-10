import { useEffect, useMemo, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { CalendarCheck, Clock, Sparkles, Building2, Stethoscope } from 'lucide-react';
import { SAMPLE_TIME_SLOTS } from '../data/sampleData';
import { fetchHospitals } from '../api/hospitalApi';
import { fetchDoctors } from '../api/doctorApi';
import { bookAppointment } from '../api/appointmentApi';
import { predictWaitTime } from '../api/aiApi';
import { mapDoctorFromApi, mapHospitalFromApi } from '../api/mappers';
import { parseApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import SampleDataNotice from '../components/SampleDataNotice';

function getTodayIso() {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().split('T')[0];
}

export default function BookAppointmentPage() {
  const [searchParams] = useSearchParams();
  const initialHospitalId = searchParams.get('hospitalId') || '';
  const initialDoctorId = searchParams.get('doctorId') || '';

  const { isAuthenticated, isPatient } = useAuth();

  const [hospitals, setHospitals] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [hospitalId, setHospitalId] = useState(initialHospitalId);
  const [doctorId, setDoctorId] = useState(initialDoctorId);
  const [appointmentDate, setAppointmentDate] = useState(getTodayIso());
  const [timeSlot, setTimeSlot] = useState(SAMPLE_TIME_SLOTS[1]);
  const [reason, setReason] = useState('');
  const [loadingData, setLoadingData] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [apiStatus, setApiStatus] = useState(null);
  const [confirmedAppt, setConfirmedAppt] = useState(null);
  const [waitPrediction, setWaitPrediction] = useState(null);

  useEffect(() => {
    let active = true;
    async function loadOptions() {
      try {
        const [hospRes, docRes] = await Promise.all([
          fetchHospitals(),
          fetchDoctors(),
        ]);
        if (!active) return;

        const mappedHosp = Array.isArray(hospRes)
          ? hospRes.map(mapHospitalFromApi)
          : [];
        const mappedDocs = Array.isArray(docRes)
          ? docRes.map(mapDoctorFromApi)
          : [];

        setHospitals(mappedHosp);
        setDoctors(mappedDocs);

        const defaultHospitalId =
          initialHospitalId || (mappedHosp[0] ? String(mappedHosp[0].id) : '');
        setHospitalId(defaultHospitalId);

        const docsInHosp = mappedDocs.filter(
          (d) => String(d.hospitalId) === String(defaultHospitalId)
        );
        const defaultDoctorId =
          initialDoctorId && docsInHosp.some((d) => String(d.id) === String(initialDoctorId))
            ? initialDoctorId
            : docsInHosp[0]
              ? String(docsInHosp[0].id)
              : '';
        setDoctorId(defaultDoctorId);
      } catch (err) {
        if (!active) return;
        const parsed = parseApiError(err, 'GET /api/hospitals');
        setApiStatus({
          type: parsed.isBackendOffline ? 'offline' : 'error',
          message: parsed.message,
        });
      } finally {
        if (active) setLoadingData(false);
      }
    }
    loadOptions();
    return () => {
      active = false;
    };
  }, [initialHospitalId, initialDoctorId]);

  const availableDoctors = useMemo(
    () => doctors.filter((d) => String(d.hospitalId) === String(hospitalId)),
    [doctors, hospitalId]
  );

  const selectedHospital = hospitals.find(
    (h) => String(h.id) === String(hospitalId)
  );
  const selectedDoctor =
    availableDoctors.find((d) => String(d.id) === String(doctorId)) ||
    availableDoctors[0];

  useEffect(() => {
    let active = true;
    async function loadPrediction() {
      if (!selectedDoctor || !appointmentDate) {
        setWaitPrediction(null);
        return;
      }
      try {
        const pred = await predictWaitTime({
          doctor_id: selectedDoctor.id,
          hospital_id: Number(hospitalId),
          queue_date: appointmentDate,
        });
        if (active) setWaitPrediction(pred);
      } catch {
        if (active) setWaitPrediction(null);
      }
    }
    loadPrediction();
    return () => {
      active = false;
    };
  }, [selectedDoctor, hospitalId, appointmentDate]);

  function handleHospitalChange(newHospitalId) {
    setHospitalId(newHospitalId);
    const firstDoc = doctors.find(
      (d) => String(d.hospitalId) === String(newHospitalId)
    );
    setDoctorId(firstDoc ? String(firstDoc.id) : '');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!selectedDoctor) return;

    setSubmitting(true);
    setApiStatus(null);
    setConfirmedAppt(null);

    try {
      const response = await bookAppointment({
        hospital_id: Number(hospitalId),
        doctor_id: Number(selectedDoctor.id),
        appointment_date: appointmentDate,
        time_slot: timeSlot,
        reason,
      });
      setConfirmedAppt(response);
      setApiStatus({
        type: 'success',
        message: `Appointment booked! Automatically generated queue token ${response.token_code}.`,
      });
      setReason('');
    } catch (err) {
      const parsed = parseApiError(err, 'POST /api/appointments');
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="page-section">
      <div className="container">
        <div className="page-header">
          <div>
            <h1 className="page-title">Book an Appointment</h1>
            <p className="page-subtitle">
              Choose your hospital, specialist, and slot. A queue token is generated
              automatically in SQLite upon booking.
            </p>
          </div>
          <Link to="/doctors" className="btn btn-secondary">
            Browse All Doctors
          </Link>
        </div>

        {!isAuthenticated && (
          <div className="alert alert-warning">
            <div>
              <strong>Patient Sign-In Required:</strong> Please{' '}
              <Link to="/login" style={{ textDecoration: 'underline', fontWeight: 600 }}>
                sign in
              </Link>{' '}
              or{' '}
              <Link to="/register" style={{ textDecoration: 'underline', fontWeight: 600 }}>
                register as a patient
              </Link>{' '}
              before submitting an appointment booking.
            </div>
          </div>
        )}

        {isAuthenticated && !isPatient && (
          <div className="alert alert-warning">
            <div>
              <strong>Patient Role Required:</strong> You are currently signed in as an
              administrator. Appointment booking is restricted to patient accounts.
            </div>
          </div>
        )}

        <SampleDataNotice apiStatus={apiStatus} />

        {confirmedAppt && (
          <div className="token-highlight mb-3">
            <div className="flex-between" style={{ flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <div className="text-sm" style={{ opacity: 0.9 }}>
                  Booking Confirmed • {confirmedAppt.hospital_name}
                </div>
                <div className="token-number-lg mt-1">
                  Token {confirmedAppt.token_code}
                </div>
                <div className="text-sm mt-1">
                  {confirmedAppt.doctor_name} • {confirmedAppt.appointment_date} ({confirmedAppt.time_slot})
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                <Link to="/patient/dashboard" className="btn btn-secondary">
                  View My Appointments
                </Link>
                <Link
                  to={`/queue?doctorId=${confirmedAppt.doctor_id}`}
                  className="btn"
                  style={{ background: '#0f2744', color: '#ffffff' }}
                >
                  Track Live Queue
                </Link>
              </div>
            </div>
          </div>
        )}

        {loadingData ? (
          <div className="card">Loading hospitals and doctors from FastAPI...</div>
        ) : (
          <div className="grid-2" style={{ alignItems: 'start' }}>
            {/* Booking Form */}
            <form className="card" onSubmit={handleSubmit}>
              <h2 style={{ marginTop: 0, fontSize: '1.2rem' }}>Visit Details</h2>

              <div className="form-group">
                <label className="form-label" htmlFor="book-hospital">
                  Select Hospital
                </label>
                <select
                  id="book-hospital"
                  className="form-control"
                  value={hospitalId}
                  onChange={(e) => handleHospitalChange(e.target.value)}
                >
                  {hospitals.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.city})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="book-doctor">
                  Select Doctor
                </label>
                <select
                  id="book-doctor"
                  className="form-control"
                  value={selectedDoctor?.id || ''}
                  onChange={(e) => setDoctorId(e.target.value)}
                >
                  {availableDoctors.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.fullName} — {doc.specialization} (
                      {doc.isAvailable ? 'Available' : 'Unavailable'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid-2" style={{ gap: '0.85rem' }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="book-date">
                    Appointment Date
                  </label>
                  <input
                    id="book-date"
                    type="date"
                    required
                    className="form-control"
                    value={appointmentDate}
                    onChange={(e) => setAppointmentDate(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="book-slot">
                    Preferred Time Slot
                  </label>
                  <select
                    id="book-slot"
                    className="form-control"
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value)}
                  >
                    {SAMPLE_TIME_SLOTS.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="book-reason">
                  Symptoms / Reason for Visit
                </label>
                <textarea
                  id="book-reason"
                  rows={3}
                  required
                  minLength={3}
                  className="form-control"
                  placeholder="Briefly describe your symptoms or checkup purpose..."
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                style={{ width: '100%' }}
                disabled={submitting || !selectedDoctor || !isPatient}
              >
                <CalendarCheck size={17} />
                {submitting ? 'Confirming Booking...' : 'Confirm & Generate Queue Token'}
              </button>
            </form>

            {/* Live Prediction Summary */}
            <aside className="card" style={{ background: 'var(--surface-alt)' }}>
              <div className="flex-between mb-2">
                <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Booking Summary</h2>
                <span className="badge badge-blue">Live DB Estimate</span>
              </div>

              {selectedHospital && (
                <div className="mb-2" style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-start' }}>
                  <Building2 size={18} color="var(--primary)" style={{ marginTop: 3 }} />
                  <div>
                    <div style={{ fontWeight: 600 }}>{selectedHospital.name}</div>
                    <div className="text-sm text-muted">{selectedHospital.address}</div>
                  </div>
                </div>
              )}

              {selectedDoctor && (
                <div className="mb-2" style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-start' }}>
                  <Stethoscope size={18} color="var(--primary)" style={{ marginTop: 3 }} />
                  <div>
                    <div style={{ fontWeight: 600 }}>{selectedDoctor.fullName}</div>
                    <div className="text-sm text-muted">
                      {selectedDoctor.specialization} • Fee ₹{selectedDoctor.consultationFee}
                    </div>
                  </div>
                </div>
              )}

              <div
                className="card"
                style={{
                  background: '#ffffff',
                  marginTop: '1rem',
                  padding: '1.1rem',
                }}
              >
                <div className="flex-between mb-1">
                  <div className="flex-center" style={{ color: 'var(--primary-dark)', fontWeight: 600 }}>
                    <Sparkles size={16} />
                    <span>Estimated Wait Time</span>
                  </div>
                  <span className="badge badge-warning">Estimate Only</span>
                </div>
                <div className="flex-between text-sm mb-1">
                  <span className="text-muted">Actual Patients Ahead ({appointmentDate}):</span>
                  <strong>
                    {waitPrediction
                      ? waitPrediction.actual_patients_ahead
                      : selectedDoctor?.currentWaitingCount ?? 0}
                  </strong>
                </div>
                <div className="flex-between text-sm mb-1">
                  <span className="text-muted">Avg Consultation Pace:</span>
                  <strong>
                    {waitPrediction
                      ? `${waitPrediction.avg_consultation_mins} mins/patient`
                      : `${selectedDoctor?.avgConsultationMins ?? 15} mins/patient`}
                  </strong>
                </div>
                <div className="flex-between text-sm">
                  <span className="text-muted flex-center">
                    <Clock size={14} /> AI Estimated Wait:
                  </span>
                  <strong style={{ color: 'var(--accent)' }}>
                    ~{waitPrediction ? waitPrediction.estimated_wait_mins : 0} mins
                    {waitPrediction?.confidence_range_mins
                      ? ` (${waitPrediction.confidence_range_mins})`
                      : ''}
                  </strong>
                </div>
                <p className="text-sm text-muted" style={{ margin: '0.65rem 0 0', fontSize: '0.78rem' }}>
                  {waitPrediction?.explanation ||
                    'Wait predictions are advisory estimates separate from your actual queue position.'}
                </p>
              </div>
            </aside>
          </div>
        )}
      </div>
    </section>
  );
}

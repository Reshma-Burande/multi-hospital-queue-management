import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity, RefreshCw, Sparkles, Clock } from 'lucide-react';
import { fetchHospitals } from '../api/hospitalApi';
import { fetchDoctors } from '../api/doctorApi';
import { fetchLiveQueue } from '../api/queueApi';
import { predictWaitTime } from '../api/aiApi';
import {
  mapDoctorFromApi,
  mapHospitalFromApi,
  mapQueueTokenFromApi,
} from '../api/mappers';
import { parseApiError } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import SampleDataNotice from '../components/SampleDataNotice';

function getTodayIso() {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().split('T')[0];
}

export default function QueueStatusPage() {
  const [searchParams] = useSearchParams();
  const initialDoctorId = searchParams.get('doctorId') || '';

  const [hospitals, setHospitals] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [hospitalId, setHospitalId] = useState('');
  const [doctorId, setDoctorId] = useState(initialDoctorId);
  const [queueDate, setQueueDate] = useState(getTodayIso());
  const [queueData, setQueueData] = useState({
    now_serving_token: null,
    called_next_token: null,
    waiting_count: 0,
    tokens: [],
  });
  const [apiStatus, setApiStatus] = useState(null);
  const [aiEstimate, setAiEstimate] = useState(null);
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [loadingAi, setLoadingAi] = useState(false);

  useEffect(() => {
    let active = true;
    async function initSelectors() {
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

        const matchedDoc = initialDoctorId
          ? mappedDocs.find((d) => String(d.id) === String(initialDoctorId))
          : mappedDocs[0];

        if (matchedDoc) {
          setHospitalId(String(matchedDoc.hospitalId));
          setDoctorId(String(matchedDoc.id));
        } else if (mappedHosp[0]) {
          setHospitalId(String(mappedHosp[0].id));
        }
      } catch (err) {
        if (!active) return;
        const parsed = parseApiError(err, 'GET /api/doctors');
        setApiStatus({
          type: parsed.isBackendOffline ? 'offline' : 'error',
          message: parsed.message,
        });
        setLoadingQueue(false);
      }
    }
    initSelectors();
    return () => {
      active = false;
    };
  }, [initialDoctorId]);

  const doctorsForHospital = useMemo(
    () => doctors.filter((d) => String(d.hospitalId) === String(hospitalId)),
    [doctors, hospitalId]
  );

  const selectedDoctor =
    doctorsForHospital.find((d) => String(d.id) === String(doctorId)) ||
    doctorsForHospital[0];

  const loadQueue = useCallback(async () => {
    if (!selectedDoctor) {
      setLoadingQueue(false);
      return;
    }
    setLoadingQueue(true);
    try {
      const data = await fetchLiveQueue({
        doctor_id: selectedDoctor.id,
        queue_date: queueDate,
      });
      setQueueData({
        now_serving_token: data?.now_serving_token || null,
        called_next_token: data?.called_next_token || null,
        waiting_count: data?.waiting_count ?? 0,
        tokens: Array.isArray(data?.tokens)
          ? data.tokens.map(mapQueueTokenFromApi)
          : [],
      });
    } catch (err) {
      const parsed = parseApiError(err, 'GET /api/queue/live');
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setLoadingQueue(false);
    }
  }, [selectedDoctor, queueDate]);

  useEffect(() => {
    loadQueue();
    const interval = setInterval(loadQueue, 10000);
    return () => clearInterval(interval);
  }, [loadQueue]);

  function handleHospitalChange(newHospitalId) {
    setHospitalId(newHospitalId);
    const firstDoc = doctors.find(
      (d) => String(d.hospitalId) === String(newHospitalId)
    );
    setDoctorId(firstDoc ? String(firstDoc.id) : '');
    setAiEstimate(null);
  }

  async function handlePredictWait() {
    if (!selectedDoctor) return;
    setLoadingAi(true);
    setApiStatus(null);
    try {
      const data = await predictWaitTime({
        doctor_id: selectedDoctor.id,
        hospital_id: Number(hospitalId),
        queue_date: queueDate,
      });
      setAiEstimate(data);
      setApiStatus({
        type: 'success',
        message: `Estimated wait: ~${data.estimated_wait_mins} mins (${data.method}).`,
      });
    } catch (err) {
      const parsed = parseApiError(err, 'POST /api/ai/predict-wait-time');
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setLoadingAi(false);
    }
  }

  return (
    <section className="page-section">
      <div className="container">
        <div className="page-header">
          <div>
            <h1 className="page-title">Live Queue Status</h1>
            <p className="page-subtitle">
              Real-time queue board synced with SQLite (auto-refreshes every 10 seconds).
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={loadQueue}
              disabled={loadingQueue}
            >
              <RefreshCw size={16} />
              {loadingQueue ? 'Refreshing...' : 'Refresh Queue'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handlePredictWait}
              disabled={loadingAi || !selectedDoctor}
            >
              <Sparkles size={16} />
              {loadingAi ? 'Predicting...' : 'AI Wait Prediction'}
            </button>
          </div>
        </div>

        <SampleDataNotice apiStatus={apiStatus} />

        {/* Selector Bar */}
        <div className="filter-bar">
          <div className="filter-grow">
            <label className="form-label" htmlFor="queue-hospital" style={{ fontSize: '0.78rem' }}>
              Hospital
            </label>
            <select
              id="queue-hospital"
              className="form-control"
              value={hospitalId}
              onChange={(e) => handleHospitalChange(e.target.value)}
            >
              {hospitals.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-grow">
            <label className="form-label" htmlFor="queue-doctor" style={{ fontSize: '0.78rem' }}>
              Doctor
            </label>
            <select
              id="queue-doctor"
              className="form-control"
              value={selectedDoctor?.id || ''}
              onChange={(e) => {
                setDoctorId(e.target.value);
                setAiEstimate(null);
              }}
            >
              {doctorsForHospital.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.fullName} ({doc.specialization})
                </option>
              ))}
            </select>
          </div>

          <div className="filter-select">
            <label className="form-label" htmlFor="queue-date" style={{ fontSize: '0.78rem' }}>
              Queue Date
            </label>
            <input
              id="queue-date"
              type="date"
              className="form-control"
              value={queueDate}
              onChange={(e) => setQueueDate(e.target.value)}
            />
          </div>
        </div>

        {/* Highlight Cards */}
        <div className="grid-3 mb-3">
          <div className="token-highlight">
            <div className="flex-between">
              <span className="text-sm" style={{ opacity: 0.9 }}>
                Now Serving
              </span>
              <Activity size={18} />
            </div>
            <div className="token-number-lg mt-1">
              {queueData.now_serving_token || '—'}
            </div>
            <div className="text-sm mt-1" style={{ opacity: 0.92 }}>
              {queueData.now_serving_token
                ? 'Consultation in progress'
                : 'No active consultation right now'}
            </div>
          </div>

          <div className="card">
            <div className="text-sm text-muted">Called Next</div>
            <div
              style={{
                fontSize: '2.1rem',
                fontWeight: 800,
                color: 'var(--primary)',
                margin: '0.35rem 0',
              }}
            >
              {queueData.called_next_token || '—'}
            </div>
            <div className="text-sm text-muted">
              {queueData.called_next_token
                ? 'Please proceed toward consultation room'
                : 'No token currently called'}
            </div>
          </div>

          <div className="card">
            <div className="flex-between">
              <div className="flex-center text-sm text-muted">
                <Clock size={15} color="var(--accent)" />
                <span>Actual Queue Depth</span>
              </div>
              <span className="badge badge-neutral">Live SQLite</span>
            </div>
            <div
              style={{
                fontSize: '2.1rem',
                fontWeight: 800,
                color: 'var(--text)',
                margin: '0.35rem 0',
              }}
            >
              {queueData.waiting_count} Waiting
            </div>
            <div className="text-sm text-muted">
              Doctor pace: {selectedDoctor?.avgConsultationMins ?? 15} mins/patient
            </div>
          </div>
        </div>

        {aiEstimate && (
          <div
            className="card mb-3"
            style={{
              borderColor: '#99f6e4',
              background: 'linear-gradient(135deg, #ffffff 0%, #f0fdfa 100%)',
            }}
          >
            <div className="flex-between mb-1" style={{ flexWrap: 'wrap' }}>
              <div className="flex-center" style={{ fontWeight: 700, color: 'var(--text)' }}>
                <Sparkles size={17} color="var(--accent)" />
                <span>{aiEstimate.estimate_label}</span>
              </div>
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                <span className="badge badge-warning">ESTIMATE ONLY</span>
                <span className="badge badge-blue">
                  {aiEstimate.method === 'gemini_ai'
                    ? 'Gemini AI'
                    : 'Historical Baseline'}
                </span>
              </div>
            </div>
            <div className="grid-3 mt-1">
              <div>
                <div className="text-sm text-muted">Estimated Wait (Advisory)</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--accent)' }}>
                  ~{aiEstimate.estimated_wait_mins} mins
                </div>
                <div className="text-sm text-muted">
                  Range: {aiEstimate.confidence_range_mins}
                </div>
              </div>
              <div>
                <div className="text-sm text-muted">Actual Patients Ahead</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>
                  {aiEstimate.actual_patients_ahead}
                </div>
                <div className="text-sm text-muted">
                  Data basis:{' '}
                  {aiEstimate.data_basis === 'live_and_historical_db'
                    ? 'Live + Historical DB'
                    : 'Sample Historical Baseline'}
                </div>
              </div>
              <div>
                <div className="text-sm text-muted">Reasoning</div>
                <div className="text-sm" style={{ marginTop: '0.2rem' }}>
                  {aiEstimate.explanation}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Queue Table */}
        <div className="card">
          <div className="flex-between mb-2">
            <h2 style={{ margin: 0, fontSize: '1.2rem' }}>
              Token Queue {selectedDoctor ? `— ${selectedDoctor.fullName}` : ''}
            </h2>
            {selectedDoctor && (
              <span className="badge badge-blue">
                {selectedDoctor.specialization}
              </span>
            )}
          </div>

          {loadingQueue ? (
            <p className="text-muted">Loading live queue...</p>
          ) : queueData.tokens.length === 0 ? (
            <p className="text-muted" style={{ margin: '1rem 0' }}>
              No queue tokens recorded for this doctor on {queueDate}.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>Patient</th>
                    <th>Slot Time</th>
                    <th>Est. Wait</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {queueData.tokens.map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <strong style={{ color: 'var(--primary-dark)' }}>
                          {entry.tokenCode}
                        </strong>
                      </td>
                      <td>{entry.patientName}</td>
                      <td>{entry.timeSlot}</td>
                      <td>
                        {entry.status === 'in_progress'
                          ? 'Now'
                          : entry.estimatedWaitMins > 0
                            ? `~${entry.estimatedWaitMins} mins`
                            : '—'}
                      </td>
                      <td>
                        <StatusBadge status={entry.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

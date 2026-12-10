import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  CalendarCheck,
  CheckCircle2,
  Clock,
  PlusCircle,
  Play,
  SkipForward,
  PhoneCall,
  RefreshCw,
  Bot,
  Webhook,
} from 'lucide-react';
import { fetchHospitals } from '../api/hospitalApi';
import { createDoctor, fetchDoctors, updateDoctor } from '../api/doctorApi';
import {
  fetchAdminDashboard,
  fetchLiveQueue,
  updateQueueTokenStatus,
} from '../api/queueApi';
import {
  fetchIntegrationsStatus,
  runOpenClawBriefing,
  testN8nWebhook,
} from '../api/integrationsApi';
import {
  mapDoctorFromApi,
  mapHospitalFromApi,
  mapQueueTokenFromApi,
} from '../api/mappers';
import { parseApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import SampleDataNotice from '../components/SampleDataNotice';

export default function AdminDashboardPage() {
  const { user, isAuthenticated, isAdmin, loadingAuth } = useAuth();

  const [hospitals, setHospitals] = useState([]);
  const [selectedHospitalId, setSelectedHospitalId] = useState('');
  const [metrics, setMetrics] = useState(null);
  const [hospitalDoctors, setHospitalDoctors] = useState([]);
  const [hospitalQueue, setHospitalQueue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [apiStatus, setApiStatus] = useState(null);
  const [busyAction, setBusyAction] = useState(null);
  const [integrationsStatus, setIntegrationsStatus] = useState(null);
  const [openClawBriefing, setOpenClawBriefing] = useState(null);

  const [newDoctor, setNewDoctor] = useState({
    fullName: '',
    specialization: '',
    qualification: '',
    consultationFee: '600',
    avgConsultationMins: '15',
  });

  const loadAdminData = useCallback(async (hospId) => {
    if (!hospId) return;
    setLoading(true);
    try {
      const [dashRes, docsRes, queueRes, intRes] = await Promise.all([
        fetchAdminDashboard({ hospital_id: hospId }),
        fetchDoctors({ hospital_id: hospId }),
        fetchLiveQueue({ hospital_id: hospId }),
        fetchIntegrationsStatus(),
      ]);
      setMetrics(dashRes);
      setHospitalDoctors(Array.isArray(docsRes) ? docsRes.map(mapDoctorFromApi) : []);
      setHospitalQueue(
        Array.isArray(queueRes?.tokens)
          ? queueRes.tokens.map(mapQueueTokenFromApi)
          : []
      );
      setIntegrationsStatus(intRes);
    } catch (err) {
      const parsed = parseApiError(err, 'GET /api/admin/dashboard');
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (loadingAuth || !isAdmin) {
      setLoading(false);
      return;
    }

    let active = true;
    async function init() {
      try {
        const hospRes = await fetchHospitals();
        if (!active) return;
        const mapped = Array.isArray(hospRes)
          ? hospRes.map(mapHospitalFromApi)
          : [];
        setHospitals(mapped);
        const initialId = user?.hospital_id
          ? String(user.hospital_id)
          : mapped[0]
            ? String(mapped[0].id)
            : '';
        setSelectedHospitalId(initialId);
        if (initialId) {
          await loadAdminData(initialId);
        }
      } catch (err) {
        if (!active) return;
        const parsed = parseApiError(err, 'GET /api/hospitals');
        setApiStatus({
          type: parsed.isBackendOffline ? 'offline' : 'error',
          message: parsed.message,
        });
        setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [loadingAuth, isAdmin, user, loadAdminData]);

  async function handleHospitalChange(newId) {
    setSelectedHospitalId(newId);
    await loadAdminData(newId);
  }

  async function handleQueueAction(tokenId, nextStatus) {
    setBusyAction(`token-${tokenId}-${nextStatus}`);
    setApiStatus(null);
    try {
      await updateQueueTokenStatus(tokenId, nextStatus);
      setApiStatus({
        type: 'success',
        message: `Queue token updated to "${nextStatus}".`,
      });
      await loadAdminData(selectedHospitalId);
    } catch (err) {
      const parsed = parseApiError(err, `PATCH /api/queue/${tokenId}/status`);
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRunOpenClawBriefing() {
    setBusyAction('openclaw');
    setApiStatus(null);
    try {
      const data = await runOpenClawBriefing({
        hospital_id: Number(selectedHospitalId) || null,
        bottleneck_threshold: 3,
        notify_n8n: false,
      });
      setOpenClawBriefing(data);
      setApiStatus({
        type: 'success',
        message: `OpenClaw briefing generated (${data.bottlenecks?.length || 0} bottleneck(s) flagged).`,
      });
    } catch (err) {
      const parsed = parseApiError(err, 'POST /api/integrations/openclaw/briefing');
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleTestN8n() {
    setBusyAction('n8n');
    setApiStatus(null);
    try {
      const res = await testN8nWebhook();
      setApiStatus({
        type: res.dispatched ? 'success' : 'info',
        message: res.dispatched
          ? 'n8n test webhook dispatched successfully.'
          : `n8n status: ${res.status} — ${res.detail || 'Configure N8N_WEBHOOK_URL in backend/.env to enable live delivery.'}`,
      });
    } catch (err) {
      const parsed = parseApiError(err, 'POST /api/integrations/n8n/test');
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggleDoctor(doctor) {
    setBusyAction(`doc-${doctor.id}`);
    setApiStatus(null);
    try {
      await updateDoctor(doctor.id, { is_available: !doctor.isAvailable });
      setApiStatus({
        type: 'success',
        message: `Updated availability for ${doctor.fullName}.`,
      });
      await loadAdminData(selectedHospitalId);
    } catch (err) {
      const parsed = parseApiError(err, `PUT /api/doctors/${doctor.id}`);
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRunOpenClawBriefing() {
    setBusyAction('openclaw');
    setApiStatus(null);
    try {
      const data = await runOpenClawBriefing({
        hospital_id: Number(selectedHospitalId) || null,
        bottleneck_threshold: 3,
        notify_n8n: false,
      });
      setOpenClawBriefing(data);
      setApiStatus({
        type: 'success',
        message: `OpenClaw briefing generated (${data.bottlenecks?.length || 0} bottleneck(s) flagged).`,
      });
    } catch (err) {
      const parsed = parseApiError(err, 'POST /api/integrations/openclaw/briefing');
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleTestN8n() {
    setBusyAction('n8n');
    setApiStatus(null);
    try {
      const res = await testN8nWebhook();
      setApiStatus({
        type: res.dispatched ? 'success' : 'info',
        message: res.dispatched
          ? 'n8n test webhook dispatched successfully.'
          : `n8n status: ${res.status} — ${res.detail || 'Configure N8N_WEBHOOK_URL in backend/.env to enable live delivery.'}`,
      });
    } catch (err) {
      const parsed = parseApiError(err, 'POST /api/integrations/n8n/test');
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAddDoctor(e) {
    e.preventDefault();
    if (!selectedHospitalId) return;
    setBusyAction('add-doctor');
    setApiStatus(null);
    try {
      await createDoctor({
        hospital_id: Number(selectedHospitalId),
        full_name: newDoctor.fullName,
        specialization: newDoctor.specialization,
        qualification: newDoctor.qualification,
        consultation_fee: Number(newDoctor.consultationFee),
        avg_consultation_mins: Number(newDoctor.avgConsultationMins),
      });
      setApiStatus({
        type: 'success',
        message: `Doctor "${newDoctor.fullName}" added to hospital.`,
      });
      setNewDoctor({
        fullName: '',
        specialization: '',
        qualification: '',
        consultationFee: '600',
        avgConsultationMins: '15',
      });
      await loadAdminData(selectedHospitalId);
    } catch (err) {
      const parsed = parseApiError(err, 'POST /api/doctors');
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRunOpenClawBriefing() {
    setBusyAction('openclaw');
    setApiStatus(null);
    try {
      const data = await runOpenClawBriefing({
        hospital_id: Number(selectedHospitalId) || null,
        bottleneck_threshold: 3,
        notify_n8n: false,
      });
      setOpenClawBriefing(data);
      setApiStatus({
        type: 'success',
        message: `OpenClaw briefing generated (${data.bottlenecks?.length || 0} bottleneck(s) flagged).`,
      });
    } catch (err) {
      const parsed = parseApiError(err, 'POST /api/integrations/openclaw/briefing');
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleTestN8n() {
    setBusyAction('n8n');
    setApiStatus(null);
    try {
      const res = await testN8nWebhook();
      setApiStatus({
        type: res.dispatched ? 'success' : 'info',
        message: res.dispatched
          ? 'n8n test webhook dispatched successfully.'
          : `n8n status: ${res.status} — ${res.detail || 'Configure N8N_WEBHOOK_URL in backend/.env to enable live delivery.'}`,
      });
    } catch (err) {
      const parsed = parseApiError(err, 'POST /api/integrations/n8n/test');
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setBusyAction(null);
    }
  }

  if (!loadingAuth && (!isAuthenticated || !isAdmin)) {
    return (
      <section className="page-section">
        <div className="container">
          <div className="card" style={{ textAlign: 'center', padding: '2.75rem' }}>
            <h1 style={{ marginTop: 0 }}>Administrator Sign-In Required</h1>
            <p className="text-muted">
              Only users with the <code>admin</code> role can view hospital statistics,
              advance live queue tokens, and manage doctors.
            </p>
            <Link to="/login" className="btn btn-primary">
              Sign In as Administrator
            </Link>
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
            <span className="badge badge-blue mb-1">Hospital Operations Console</span>
            <h1 className="page-title">Hospital Admin Dashboard</h1>
            <p className="page-subtitle">
              Manage live patient queues, doctor availability, and daily OPD performance.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ minWidth: 250 }}>
              <label className="form-label" htmlFor="admin-hospital" style={{ fontSize: '0.78rem' }}>
                Active Hospital Scope
              </label>
              <select
                id="admin-hospital"
                className="form-control"
                value={selectedHospitalId}
                disabled={Boolean(user?.hospital_id)}
                onChange={(e) => handleHospitalChange(e.target.value)}
              >
                {hospitals.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => loadAdminData(selectedHospitalId)}
              disabled={loading}
            >
              <RefreshCw size={15} />
              Refresh
            </button>
          </div>
        </div>

        <SampleDataNotice apiStatus={apiStatus} />

        {/* KPI Cards */}
        <div className="grid-4 mb-3">
          <div className="card">
            <div className="flex-center text-sm text-muted mb-1">
              <CalendarCheck size={16} color="var(--primary)" />
              <span>Today&apos;s Appointments</span>
            </div>
            <div style={{ fontSize: '1.9rem', fontWeight: 700 }}>
              {metrics?.today_appointments ?? 0}
            </div>
          </div>

          <div className="card">
            <div className="flex-center text-sm text-muted mb-1">
              <Users size={16} color="var(--warning)" />
              <span>Active Queue</span>
            </div>
            <div style={{ fontSize: '1.9rem', fontWeight: 700 }}>
              {metrics?.active_queue_count ?? 0}
            </div>
          </div>

          <div className="card">
            <div className="flex-center text-sm text-muted mb-1">
              <CheckCircle2 size={16} color="var(--success)" />
              <span>Completed Today</span>
            </div>
            <div style={{ fontSize: '1.9rem', fontWeight: 700 }}>
              {metrics?.completed_today ?? 0}
            </div>
          </div>

          <div className="card">
            <div className="flex-center text-sm text-muted mb-1">
              <Clock size={16} color="var(--accent)" />
              <span>Avg Wait Time</span>
            </div>
            <div style={{ fontSize: '1.9rem', fontWeight: 700 }}>
              {metrics?.avg_wait_mins ?? 0} min
            </div>
          </div>
        </div>

        {/* Live Queue Control Table */}
        <div className="card mb-3">
          <div className="flex-between mb-2">
            <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Live Queue Control</h2>
            <span className="badge badge-neutral">
              {hospitalQueue.length} Token(s) Today
            </span>
          </div>

          {loading ? (
            <p className="text-muted">Loading queue entries...</p>
          ) : hospitalQueue.length === 0 ? (
            <p className="text-muted">No queue entries recorded today for this hospital.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>Patient</th>
                    <th>Doctor</th>
                    <th>Status</th>
                    <th>Queue Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {hospitalQueue.map((item) => {
                    const isClosed =
                      item.status === 'completed' || item.status === 'cancelled';
                    return (
                      <tr key={item.id}>
                        <td>
                          <strong style={{ color: 'var(--primary-dark)' }}>
                            {item.tokenCode}
                          </strong>
                        </td>
                        <td>{item.patientName}</td>
                        <td>{item.doctorName}</td>
                        <td>
                          <StatusBadge status={item.status} />
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={busyAction !== null || isClosed}
                              onClick={() => handleQueueAction(item.id, 'called')}
                            >
                              <PhoneCall size={13} />
                              Call
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={busyAction !== null || isClosed}
                              onClick={() => handleQueueAction(item.id, 'in_progress')}
                            >
                              <Play size={13} />
                              Start
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={busyAction !== null || isClosed}
                              onClick={() => handleQueueAction(item.id, 'completed')}
                            >
                              <CheckCircle2 size={13} />
                              Complete
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-sm"
                              disabled={busyAction !== null || isClosed}
                              onClick={() => handleQueueAction(item.id, 'skipped')}
                            >
                              <SkipForward size={13} />
                              Skip
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Doctor Management & Add Doctor Form */}
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <div className="card">
            <h2 style={{ marginTop: 0, fontSize: '1.15rem' }}>
              Hospital Doctors ({hospitalDoctors.length})
            </h2>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Doctor</th>
                    <th>Pace</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {hospitalDoctors.map((doc) => (
                    <tr key={doc.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{doc.fullName}</div>
                        <div className="text-sm text-muted">
                          {doc.specialization}
                        </div>
                      </td>
                      <td>{doc.avgConsultationMins} min</td>
                      <td>
                        <StatusBadge
                          status={doc.isAvailable ? 'available' : 'unavailable'}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busyAction !== null}
                          onClick={() => handleToggleDoctor(doc)}
                        >
                          {doc.isAvailable ? 'Set Unavailable' : 'Set Available'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form className="card" onSubmit={handleAddDoctor}>
            <div className="flex-center mb-2">
              <PlusCircle size={20} color="var(--primary)" />
              <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Add New Doctor</h2>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="doc-name">
                Full Name
              </label>
              <input
                id="doc-name"
                type="text"
                required
                className="form-control"
                placeholder="Dr. Snehal Deshpande"
                value={newDoctor.fullName}
                onChange={(e) =>
                  setNewDoctor({ ...newDoctor, fullName: e.target.value })
                }
              />
            </div>

            <div className="grid-2" style={{ gap: '0.85rem' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="doc-spec">
                  Specialization
                </label>
                <input
                  id="doc-spec"
                  type="text"
                  required
                  className="form-control"
                  placeholder="Cardiology"
                  value={newDoctor.specialization}
                  onChange={(e) =>
                    setNewDoctor({ ...newDoctor, specialization: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="doc-qual">
                  Qualification
                </label>
                <input
                  id="doc-qual"
                  type="text"
                  required
                  className="form-control"
                  placeholder="MBBS, MD"
                  value={newDoctor.qualification}
                  onChange={(e) =>
                    setNewDoctor({ ...newDoctor, qualification: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="grid-2" style={{ gap: '0.85rem' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="doc-fee">
                  Consultation Fee (₹)
                </label>
                <input
                  id="doc-fee"
                  type="number"
                  min="0"
                  required
                  className="form-control"
                  value={newDoctor.consultationFee}
                  onChange={(e) =>
                    setNewDoctor({ ...newDoctor, consultationFee: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="doc-mins">
                  Avg Consult Mins
                </label>
                <input
                  id="doc-mins"
                  type="number"
                  min="5"
                  max="60"
                  required
                  className="form-control"
                  value={newDoctor.avgConsultationMins}
                  onChange={(e) =>
                    setNewDoctor({
                      ...newDoctor,
                      avgConsultationMins: e.target.value,
                    })
                  }
                />
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%' }}
              disabled={busyAction !== null}
            >
              {busyAction === 'add-doctor' ? 'Saving Doctor...' : 'Add Doctor to Hospital'}
            </button>
          </form>
        </div>

        {/* AI & Automation Integrations Console */}
        <div className="card mt-3">
          <div className="flex-between mb-2" style={{ flexWrap: 'wrap' }}>
            <div className="flex-center">
              <Bot size={20} color="var(--primary)" />
              <h2 style={{ margin: 0, fontSize: '1.15rem' }}>
                AI &amp; Automation Console (OpenClaw, n8n, RAG, MCP)
              </h2>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={busyAction !== null}
                onClick={handleTestN8n}
              >
                <Webhook size={14} />
                {busyAction === 'n8n' ? 'Testing n8n...' : 'Test n8n Webhook'}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busyAction !== null}
                onClick={handleRunOpenClawBriefing}
              >
                <Bot size={14} />
                {busyAction === 'openclaw' ? 'Running Briefing...' : 'Run OpenClaw Briefing'}
              </button>
            </div>
          </div>

          {integrationsStatus && (
            <div className="grid-4 mb-2">
              <div className="card" style={{ padding: '0.85rem', background: 'var(--surface-alt)' }}>
                <div className="text-sm text-muted">Gemini API</div>
                <strong>
                  {integrationsStatus.gemini?.configured ? 'Key Configured' : 'Fallback Mode'}
                </strong>
              </div>
              <div className="card" style={{ padding: '0.85rem', background: 'var(--surface-alt)' }}>
                <div className="text-sm text-muted">RAG Knowledge Base</div>
                <strong>{integrationsStatus.rag?.static_faq_count ?? 0} FAQs + Live DB</strong>
              </div>
              <div className="card" style={{ padding: '0.85rem', background: 'var(--surface-alt)' }}>
                <div className="text-sm text-muted">n8n Webhooks</div>
                <strong>
                  {integrationsStatus.n8n?.configured ? 'URL Configured' : 'Unconfigured'}
                </strong>
              </div>
              <div className="card" style={{ padding: '0.85rem', background: 'var(--surface-alt)' }}>
                <div className="text-sm text-muted">MCP &amp; OpenClaw</div>
                <strong>
                  {integrationsStatus.mcp?.server_script_present ? 'Modules Ready' : 'Missing'}
                </strong>
              </div>
            </div>
          )}

          {openClawBriefing && (
            <div
              className="card"
              style={{ background: 'var(--primary-subtle)', borderColor: 'var(--border-strong)' }}
            >
              <div className="flex-between mb-1">
                <strong>{openClawBriefing.hospital_name} — OpenClaw OPD Briefing</strong>
                <span className="badge badge-blue">{openClawBriefing.summary_source}</span>
              </div>
              <p className="text-sm" style={{ margin: '0.35rem 0 0.75rem' }}>
                {openClawBriefing.summary}
              </p>
              {openClawBriefing.bottlenecks?.length > 0 ? (
                <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.88rem' }}>
                  {openClawBriefing.bottlenecks.map((b) => (
                    <li key={b.doctor_id}>{b.recommended_action}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted" style={{ margin: 0 }}>
                  No OPD bottlenecks detected above threshold ({openClawBriefing.bottleneck_threshold} waiting).
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarCheck,
  Clock,
  Building2,
  Sparkles,
  Activity,
  ArrowRight,
  Stethoscope,
  ShieldCheck,
} from 'lucide-react';
import { fetchHospitals } from '../api/hospitalApi';
import { fetchLiveQueue } from '../api/queueApi';
import { mapHospitalFromApi, mapQueueTokenFromApi } from '../api/mappers';
import { parseApiError } from '../api/client';
import HospitalCard from '../components/HospitalCard';
import StatusBadge from '../components/StatusBadge';
import SampleDataNotice from '../components/SampleDataNotice';
import AiAssistantPanel from '../components/AiAssistantPanel';

export default function HomePage() {
  const [hospitals, setHospitals] = useState([]);
  const [liveTokens, setLiveTokens] = useState([]);
  const [nowServing, setNowServing] = useState(null);
  const [waitingCount, setWaitingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [apiStatus, setApiStatus] = useState(null);

  useEffect(() => {
    let active = true;
    async function loadOverview() {
      try {
        const [hospData, queueData] = await Promise.all([
          fetchHospitals(),
          fetchLiveQueue(),
        ]);
        if (!active) return;
        setHospitals(Array.isArray(hospData) ? hospData.map(mapHospitalFromApi) : []);
        setLiveTokens(
          Array.isArray(queueData?.tokens)
            ? queueData.tokens.map(mapQueueTokenFromApi)
            : []
        );
        setNowServing(queueData?.now_serving_token || null);
        setWaitingCount(queueData?.waiting_count ?? 0);
      } catch (err) {
        if (!active) return;
        const parsed = parseApiError(err, 'GET /api/hospitals');
        setApiStatus({
          type: parsed.isBackendOffline ? 'offline' : 'error',
          message: parsed.message,
        });
      } finally {
        if (active) setLoading(false);
      }
    }
    loadOverview();
    return () => {
      active = false;
    };
  }, []);

  const featuredHospitals = hospitals.slice(0, 3);
  const liveSnapshot = liveTokens.slice(0, 3);

  return (
    <div>
      {/* Hero Section */}
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <span className="badge badge-blue">
              <Sparkles size={14} />
              AI-Powered Healthcare Queue Management
            </span>
            <h1 className="hero-title">
              Skip Long Waiting Rooms with <span>Smart Hospital Queues</span>
            </h1>
            <p className="hero-text">
              Compare nearby hospitals, browse verified specialists, book
              appointments in seconds, receive an automatic queue token, and
              track AI-predicted waiting times in real time.
            </p>
            <div className="hero-actions">
              <Link to="/book" className="btn btn-primary btn-lg">
                Book Appointment
                <ArrowRight size={18} />
              </Link>
              <Link to="/queue" className="btn btn-secondary btn-lg">
                Track Live Queue
              </Link>
              <Link to="/hospitals" className="btn btn-ghost btn-lg">
                Explore Hospitals
              </Link>
            </div>

            <div className="hero-stats">
              <div>
                <div className="stat-value">{hospitals.length}</div>
                <div className="stat-label">Active Partner Hospitals</div>
              </div>
              <div>
                <div className="stat-value">Instant</div>
                <div className="stat-label">Auto Queue Token Generation</div>
              </div>
              <div>
                <div className="stat-value">Gemini AI</div>
                <div className="stat-label">Smart Wait Prediction &amp; Help</div>
              </div>
            </div>
          </div>

          {/* Live Queue Snapshot Card */}
          <div className="card" style={{ padding: '1.5rem', boxShadow: 'var(--shadow-lg)' }}>
            <div className="flex-between mb-2">
              <div className="flex-center">
                <Activity size={18} color="var(--primary)" />
                <strong style={{ fontSize: '1rem' }}>Today&apos;s Live Queue</strong>
              </div>
              <span className="badge badge-success">Live SQLite</span>
            </div>

            <div className="token-highlight mb-2">
              <div className="text-sm" style={{ opacity: 0.9 }}>
                Now Serving (All Active Clinics)
              </div>
              <div className="flex-between mt-1">
                <div className="token-number-lg">{nowServing || '—'}</div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>
                    {liveTokens.length} total today
                  </div>
                  <div className="text-sm" style={{ opacity: 0.88 }}>
                    {waitingCount} patient(s) waiting
                  </div>
                </div>
              </div>
            </div>

            {loading ? (
              <p className="text-sm text-muted">Loading live queue...</p>
            ) : liveSnapshot.length === 0 ? (
              <p className="text-sm text-muted">
                No queue tokens generated yet today. Book an appointment to create one.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {liveSnapshot.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex-between"
                    style={{
                      padding: '0.65rem 0.85rem',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--surface-alt)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <strong style={{ color: 'var(--primary-dark)' }}>{entry.tokenCode}</strong>
                      <span className="text-sm text-muted" style={{ marginLeft: '0.6rem' }}>
                        {entry.patientName} • {entry.doctorName}
                      </span>
                    </div>
                    <StatusBadge status={entry.status} />
                  </div>
                ))}
              </div>
            )}

            <div className="mt-2" style={{ textAlign: 'right' }}>
              <Link to="/queue" className="text-sm" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                Open full queue board →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Core Features */}
      <section className="page-section">
        <div className="container">
          <SampleDataNotice apiStatus={apiStatus} />

          <div className="page-header">
            <div>
              <h2 className="page-title">Everything Built for Patients &amp; Hospitals</h2>
              <p className="page-subtitle">
                Designed to eliminate crowded OPD lobbies and keep consultations predictable.
              </p>
            </div>
          </div>

          <div className="grid-4">
            <div className="card">
              <Building2 size={26} color="var(--primary)" className="mb-1" />
              <h3 style={{ margin: '0.35rem 0', fontSize: '1.05rem' }}>Multi-Hospital Directory</h3>
              <p className="text-sm text-muted" style={{ margin: 0 }}>
                Search hospitals by city or department and check current queue load before traveling.
              </p>
            </div>

            <div className="card">
              <CalendarCheck size={26} color="var(--primary)" className="mb-1" />
              <h3 style={{ margin: '0.35rem 0', fontSize: '1.05rem' }}>Automatic Queue Tokens</h3>
              <p className="text-sm text-muted" style={{ margin: 0 }}>
                Every confirmed appointment automatically receives a unique daily queue token.
              </p>
            </div>

            <div className="card">
              <Clock size={26} color="var(--accent)" className="mb-1" />
              <h3 style={{ margin: '0.35rem 0', fontSize: '1.05rem' }}>AI Wait Prediction</h3>
              <p className="text-sm text-muted" style={{ margin: 0 }}>
                Combines live queue length and doctor pace with Gemini AI to estimate waiting times.
              </p>
            </div>

            <div className="card">
              <ShieldCheck size={26} color="var(--primary)" className="mb-1" />
              <h3 style={{ margin: '0.35rem 0', fontSize: '1.05rem' }}>Hospital Admin Console</h3>
              <p className="text-sm text-muted" style={{ margin: 0 }}>
                Dedicated dashboard to manage doctors, call next tokens, and monitor daily metrics.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Hospitals */}
      <section className="page-section" style={{ paddingTop: 0 }}>
        <div className="container">
          <div className="page-header">
            <div>
              <h2 className="page-title">Partner Hospitals</h2>
              <p className="page-subtitle">
                Live hospital records served directly from the FastAPI + SQLite database.
              </p>
            </div>
            <Link to="/hospitals" className="btn btn-secondary">
              View All Hospitals
            </Link>
          </div>

          {loading ? (
            <div className="card">Loading hospitals from backend...</div>
          ) : featuredHospitals.length === 0 ? (
            <div className="card">No hospitals found in database.</div>
          ) : (
            <div className="grid-3">
              {featuredHospitals.map((hospital) => (
                <HospitalCard key={hospital.id} hospital={hospital} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* AI Hospital Service Assistant */}
      <section className="page-section" style={{ paddingTop: 0 }}>
        <div className="container">
          <AiAssistantPanel />
        </div>
      </section>

      {/* Quick Role Navigation Strip */}
      <section className="page-section" style={{ paddingTop: 0 }}>
        <div className="container">
          <div
            className="card"
            style={{
              background: 'linear-gradient(135deg, var(--primary) 0%, #134eb1 100%)',
              color: '#ffffff',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '1.25rem',
              padding: '2rem',
            }}
          >
            <div>
              <div className="flex-center mb-1" style={{ opacity: 0.9 }}>
                <Stethoscope size={18} />
                <span className="text-sm" style={{ fontWeight: 600 }}>
                  Explore Portals
                </span>
              </div>
              <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.5rem' }}>
                Manage appointments or run hospital queues
              </h2>
              <p style={{ margin: 0, opacity: 0.9, maxWidth: 620 }}>
                Sign in as a patient to view your appointment history and tokens, or
                sign in as an administrator to manage doctors and live queues.
              </p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
              <Link to="/patient/dashboard" className="btn btn-secondary">
                Patient Dashboard
              </Link>
              <Link
                to="/admin/dashboard"
                className="btn"
                style={{ background: '#0ea5a4', color: '#ffffff' }}
              >
                Admin Dashboard
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';

const navItems = [
  { path: '/', label: 'Home' },
  { path: '/hospitals', label: 'Hospitals' },
  { path: '/doctors', label: 'Doctors' },
  { path: '/book', label: 'Book appointment' },
  { path: '/appointments', label: 'My appointments' },
];

const statusOptions = ['Confirmed', 'Checked In', 'Completed', 'Cancelled', 'No Show'];

function useLocation() {
  const [location, setLocation] = useState(window.location.pathname + window.location.search);
  useEffect(() => {
    const onPopState = () => setLocation(window.location.pathname + window.location.search);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const navigate = (path) => {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  return { location, navigate };
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || data.message || 'Something went wrong.');
  return data;
}

function formatDate(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value}T00:00:00`));
}

function App() {
  const { location, navigate } = useLocation();
  const [session, setSession] = useState(() => {
    try { return JSON.parse(localStorage.getItem('careroute_session')) || null; } catch { return null; }
  });
  const path = location.split('?')[0];

  const signIn = (payload) => {
    localStorage.setItem('careroute_session', JSON.stringify(payload));
    setSession(payload);
  };
  const signOut = () => {
    localStorage.removeItem('careroute_session');
    setSession(null);
    navigate('/');
  };

  const pageProps = { navigate, session, signIn };
  let page;
  if (path === '/') page = <HomePage {...pageProps} />;
  else if (path === '/register') page = <RegisterPage {...pageProps} />;
  else if (path === '/login') page = <LoginPage {...pageProps} />;
  else if (path === '/hospitals') page = <HospitalsPage {...pageProps} />;
  else if (path === '/doctors') page = <DoctorsPage {...pageProps} />;
  else if (path === '/book') page = <BookPage {...pageProps} />;
  else if (path === '/appointments') page = <AppointmentsPage {...pageProps} />;
  else if (path === '/admin') page = <AdminPage {...pageProps} />;
  else page = <NotFoundPage navigate={navigate} />;

  return (
    <div className="app-shell">
      <Header session={session} navigate={navigate} signOut={signOut} />
      <main>{page}</main>
      <footer className="site-footer"><span className="footer-mark">✦</span> CareRoute · clearer care journeys for every visit</footer>
    </div>
  );
}

function Header({ session, navigate, signOut }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <button className="brand" onClick={() => navigate('/')} aria-label="Go to CareRoute home">
          <span className="brand-mark"><span /></span>
          <span><strong>CareRoute</strong><small>hospital care, in view</small></span>
        </button>
        <button className="menu-button" onClick={() => setMenuOpen((value) => !value)} aria-label="Toggle navigation">☰</button>
        <nav className={`nav-links ${menuOpen ? 'open' : ''}`}>
          {navItems.map((item) => <button key={item.path} onClick={() => { navigate(item.path); setMenuOpen(false); }}>{item.label}</button>)}
          {session?.user?.role === 'admin' && <button onClick={() => { navigate('/admin'); setMenuOpen(false); }}>Admin desk</button>}
        </nav>
        <div className="account-actions">
          {session ? <><span className="user-greeting">Hi, {session.user.full_name.split(' ')[0]}</span><button className="button button-ghost small" onClick={signOut}>Sign out</button></> : <><button className="button button-ghost small" onClick={() => navigate('/login')}>Log in</button><button className="button button-primary small" onClick={() => navigate('/register')}>Register</button></>}
        </div>
      </div>
    </header>
  );
}

function PageIntro({ eyebrow, title, description, action }) {
  return <section className="page-intro"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>{action}</section>;
}

function HomePage({ navigate, session }) {
  return <>
    <section className="hero container">
      <div className="hero-copy"><span className="eyebrow">A calmer way to plan care</span><h1>Your next visit,<br /><em>in view.</em></h1><p className="hero-lead">Find the right hospital, choose a doctor, and keep your queue token close. CareRoute brings the details of every appointment into one reassuring place.</p><div className="hero-actions"><button className="button button-primary" onClick={() => navigate(session ? '/book' : '/register')}>{session ? 'Book an appointment' : 'Create your patient account'} <span>→</span></button><button className="text-link" onClick={() => navigate('/hospitals')}>Explore hospitals <span>↗</span></button></div><div className="hero-note"><span className="pulse-dot" /> Your appointment details stay saved in your dashboard.</div></div>
      <div className="hero-visual"><div className="visual-orbit orbit-one" /><div className="visual-orbit orbit-two" /><div className="care-card floating-card"><div className="care-card-top"><span className="mini-icon">+</span><span className="status-pill status-confirmed">Confirmed</span></div><span className="card-label">Next appointment</span><strong>Dr. Aisha Mehta</strong><span className="muted">Northstar Medical Centre</span><div className="card-divider" /><div className="appointment-meta"><span>Tue, 18 Jun</span><span>10:30 AM</span></div><div className="token-ribbon"><small>QUEUE TOKEN</small><strong>Q1-024</strong></div></div><div className="visual-spark spark-a">✦</div><div className="visual-spark spark-b">✧</div></div>
    </section>
    <section className="container section-space"><div className="section-heading"><div><span className="eyebrow">Everything in one place</span><h2>Care coordination, without the clutter.</h2></div><p>Simple tools for patients today, and the hospital teams helping them move forward.</p></div><div className="feature-grid"><FeatureCard icon="01" title="Find your fit" text="Browse hospitals and specialties with the details you need to choose confidently." action="View hospitals" onClick={() => navigate('/hospitals')} /><FeatureCard icon="02" title="Book in minutes" text="Choose a doctor, date, and time. Your queue token is generated when you confirm." action="Book appointment" onClick={() => navigate('/book')} /><FeatureCard icon="03" title="Stay in the loop" text="See appointment details and status changes from a single patient dashboard." action="Open dashboard" onClick={() => navigate('/appointments')} /></div></section>
    <section className="trust-strip"><div className="container trust-inner"><span>DESIGNED FOR REAL CLINIC DAYS</span><div><strong>3</strong><small>sample hospitals</small></div><div><strong>9</strong><small>available doctors</small></div><div><strong>1</strong><small>clear dashboard</small></div></div></section>
  </>;
}

function FeatureCard({ icon, title, text, action, onClick }) { return <article className="feature-card"><span className="feature-number">{icon}</span><h3>{title}</h3><p>{text}</p><button className="text-link" onClick={onClick}>{action} <span>→</span></button></article>; }

function RegisterPage({ navigate }) {
  const [form, setForm] = useState({ full_name: '', email: '', password: '' });
  const [state, setState] = useState({ loading: false, error: '', success: '' });
  const submit = async (event) => { event.preventDefault(); setState({ loading: true, error: '', success: '' }); try { await api('/api/auth/register', { method: 'POST', body: JSON.stringify(form) }); setState({ loading: false, error: '', success: 'Your account is ready. Take a breath, then log in.' }); setTimeout(() => navigate('/login'), 800); } catch (error) { setState({ loading: false, error: error.message, success: '' }); } };
  return <AuthLayout eyebrow="New patient" title="Let’s get you set up." description="Create one account to keep hospital details, appointments, and queue tokens together." aside="A clearer start to every care journey."><form className="form-stack" onSubmit={submit}><FormField label="Full name" value={form.full_name} onChange={(value) => setForm({ ...form, full_name: value })} placeholder="e.g. Reshma Burande" required /><FormField label="Email address" type="email" value={form.email} onChange={(value) => setForm({ ...form, email: value })} placeholder="you@example.com" required /><FormField label="Password" type="password" value={form.password} onChange={(value) => setForm({ ...form, password: value })} placeholder="At least 6 characters" minLength={6} required />{state.error && <div className="inline-alert error">{state.error}</div>}{state.success && <div className="inline-alert success">{state.success}</div>}<button className="button button-primary full" disabled={state.loading}>{state.loading ? 'Creating account…' : 'Create patient account'} <span>→</span></button><p className="form-footnote">Already have an account? <button type="button" className="inline-button" onClick={() => navigate('/login')}>Log in</button></p></form></AuthLayout>;
}

function LoginPage({ navigate, signIn }) {
  const [role, setRole] = useState('patient');
  const [form, setForm] = useState({ email: '', password: '' });
  const [state, setState] = useState({ loading: false, error: '' });
  const submit = async (event) => { event.preventDefault(); setState({ loading: true, error: '' }); try { const data = await api('/api/auth/login', { method: 'POST', body: JSON.stringify(form) }); if (role === 'admin' && data.user.role !== 'admin') throw new Error('This account is not a hospital admin account.'); signIn(data); navigate(data.user.role === 'admin' ? '/admin' : '/appointments'); } catch (error) { setState({ loading: false, error: error.message }); } };
  return <AuthLayout eyebrow="Welcome back" title="Good to see you again." description="Sign in to see your next visit, queue token, and appointment history." aside="The details you need, right when you need them."><div className="role-switch"><button className={role === 'patient' ? 'active' : ''} onClick={() => setRole('patient')}>Patient login</button><button className={role === 'admin' ? 'active' : ''} onClick={() => setRole('admin')}>Hospital admin</button></div><form className="form-stack" onSubmit={submit}><FormField label="Email address" type="email" value={form.email} onChange={(value) => setForm({ ...form, email: value })} placeholder={role === 'admin' ? 'admin@carebridge.test' : 'you@example.com'} required /><FormField label="Password" type="password" value={form.password} onChange={(value) => setForm({ ...form, password: value })} placeholder="Your password" required />{role === 'admin' && <div className="demo-hint"><strong>Demo admin access</strong><span>admin@carebridge.test · admin123</span></div>}{state.error && <div className="inline-alert error">{state.error}</div>}<button className="button button-primary full" disabled={state.loading}>{state.loading ? 'Signing in…' : 'Sign in'} <span>→</span></button><p className="form-footnote">New to CareRoute? <button type="button" className="inline-button" onClick={() => navigate('/register')}>Create an account</button></p></form></AuthLayout>;
}

function AuthLayout({ eyebrow, title, description, aside, children }) { return <section className="auth-page container"><div className="auth-aside"><span className="eyebrow">{eyebrow}</span><h1>{aside}</h1><div className="aside-quote"><span>“</span><p>When the process feels simple, there is more room to focus on what matters: feeling better.</p></div><div className="aside-line" /></div><div className="auth-panel"><h2>{title}</h2><p>{description}</p>{children}</div></section>; }

function FormField({ label, value, onChange, type = 'text', placeholder, required, minLength }) { return <label className="field"><span>{label}</span><input type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} required={required} minLength={minLength} /></label>; }

function HospitalsPage({ navigate }) {
  const [hospitals, setHospitals] = useState([]); const [query, setQuery] = useState(''); const [state, setState] = useState({ loading: true, error: '' });
  useEffect(() => { api('/api/hospitals').then((data) => { setHospitals(data); setState({ loading: false, error: '' }); }).catch((error) => setState({ loading: false, error: error.message })); }, []);
  const filtered = hospitals.filter((hospital) => `${hospital.name} ${hospital.city} ${hospital.specialties.join(' ')}`.toLowerCase().includes(query.toLowerCase()));
  return <section className="container page-section"><PageIntro eyebrow="Find your care team" title="Hospitals that feel closer." description="Explore our connected hospital network, then choose a doctor who fits your needs." action={<div className="search-wrap"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by hospital, city, or specialty" /></div>} />{state.loading && <LoadingState text="Finding hospitals…" />}{state.error && <div className="inline-alert error">{state.error}</div>}<div className="hospital-grid">{filtered.map((hospital) => <article className="hospital-card" key={hospital.id}><div className="hospital-card-top"><span className="hospital-symbol">✚</span><span className="city-label">{hospital.city}</span></div><h3>{hospital.name}</h3><p className="muted">{hospital.address}</p><div className="hospital-detail"><span>Specialties</span><strong>{hospital.specialties.join(' · ')}</strong></div><div className="hospital-detail"><span>Hours</span><strong>{hospital.open_hours}</strong></div><div className="card-actions"><button className="button button-secondary" onClick={() => navigate(`/doctors?hospital=${hospital.id}`)}>View doctors</button><button className="text-link" onClick={() => navigate(`/book?hospital=${hospital.id}`)}>Book here <span>→</span></button></div></article>)}</div>{!state.loading && filtered.length === 0 && <EmptyState title="No hospitals match that search" text="Try a different city, specialty, or hospital name." />}</section>;
}

function DoctorsPage({ navigate }) {
  const initialHospital = new URLSearchParams(window.location.search).get('hospital') || '';
  const [hospitals, setHospitals] = useState([]); const [hospitalId, setHospitalId] = useState(initialHospital); const [doctors, setDoctors] = useState([]); const [state, setState] = useState({ loading: false, error: '' });
  useEffect(() => { api('/api/hospitals').then((data) => { setHospitals(data); if (!hospitalId && data[0]) setHospitalId(String(data[0].id)); }).catch((error) => setState({ loading: false, error: error.message })); }, []);
  useEffect(() => { if (!hospitalId) return; setState({ loading: true, error: '' }); api(`/api/hospitals/${hospitalId}/doctors`).then((data) => { setDoctors(data); setState({ loading: false, error: '' }); }).catch((error) => setState({ loading: false, error: error.message })); }, [hospitalId]);
  const hospital = hospitals.find((item) => String(item.id) === String(hospitalId));
  return <section className="container page-section"><PageIntro eyebrow="Meet the clinicians" title="Doctors for your needs." description="Choose a hospital to see the clinicians and specialties available there." action={<select className="select-control" value={hospitalId} onChange={(event) => setHospitalId(event.target.value)}><option value="">Choose a hospital</option>{hospitals.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>} />{hospital && <div className="context-banner"><span className="hospital-symbol small-symbol">✚</span><div><strong>{hospital.name}</strong><span>{hospital.city} · {hospital.specialties.join(' · ')}</span></div><button className="text-link" onClick={() => navigate(`/book?hospital=${hospital.id}`)}>Book at this hospital →</button></div>}{state.loading && <LoadingState text="Loading doctors…" />}{state.error && <div className="inline-alert error">{state.error}</div>}<div className="doctor-grid">{doctors.map((doctor) => <article className="doctor-card" key={doctor.id}><div className="doctor-avatar">{doctor.name.replace('Dr. ', '').split(' ').map((part) => part[0]).join('').slice(0, 2)}</div><div className="doctor-info"><span className="eyebrow">{doctor.specialty}</span><h3>{doctor.name}</h3><p>{doctor.experience} experience</p><div className="availability"><span className="pulse-dot" /> {doctor.availability}</div><button className="button button-secondary" onClick={() => navigate(`/book?hospital=${doctor.hospital_id}&doctor=${doctor.id}`)}>Choose doctor</button></div></article>)}</div></section>;
}

function BookPage({ navigate, session }) {
  const params = new URLSearchParams(window.location.search); const [hospitals, setHospitals] = useState([]); const [doctors, setDoctors] = useState([]); const [form, setForm] = useState({ hospital_id: params.get('hospital') || '', doctor_id: params.get('doctor') || '', appointment_date: '', appointment_time: '10:00', notes: '' }); const [state, setState] = useState({ loading: true, saving: false, error: '', success: null });
  useEffect(() => { api('/api/hospitals').then((data) => { setHospitals(data); const selected = form.hospital_id || String(data[0]?.id || ''); setForm((current) => ({ ...current, hospital_id: selected })); setState((current) => ({ ...current, loading: false })); }).catch((error) => setState({ loading: false, saving: false, error: error.message, success: null })); }, []);
  useEffect(() => { if (!form.hospital_id) return; api(`/api/hospitals/${form.hospital_id}/doctors`).then((data) => { setDoctors(data); if (!data.some((doctor) => String(doctor.id) === String(form.doctor_id))) setForm((current) => ({ ...current, doctor_id: String(data[0]?.id || '') })); }).catch((error) => setState((current) => ({ ...current, error: error.message }))); }, [form.hospital_id]);
  const submit = async (event) => { event.preventDefault(); if (!session) { navigate('/login?redirect=/book'); return; } setState((current) => ({ ...current, saving: true, error: '', success: null })); try { const data = await api('/api/appointments', { method: 'POST', headers: { Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ ...form, hospital_id: Number(form.hospital_id), doctor_id: Number(form.doctor_id) }) }); setState({ loading: false, saving: false, error: '', success: data.appointment }); } catch (error) { setState((current) => ({ ...current, saving: false, error: error.message, success: null })); } };
  if (state.success) return <section className="container success-page"><div className="success-icon">✓</div><span className="eyebrow">Appointment confirmed</span><h1>You’re all set.</h1><p>Your appointment is saved. Keep this queue token handy when you arrive.</p><div className="token-large"><small>YOUR QUEUE TOKEN</small><strong>{state.success.queue_token}</strong><span>{formatDate(state.success.appointment_date)} · {state.success.appointment_time}</span></div><div className="hero-actions"><button className="button button-primary" onClick={() => navigate('/appointments')}>View my appointments →</button><button className="text-link" onClick={() => { setState({ loading: false, saving: false, error: '', success: null }); setForm((current) => ({ ...current, appointment_date: '', notes: '' })); }}>Book another</button></div></section>;
  return <section className="container page-section narrow"><PageIntro eyebrow="Reserve your visit" title="Book an appointment." description="Choose where and when you’d like to be seen. We’ll create your queue token right away." />{!session && <div className="inline-alert info">You can explore the form first. You’ll be asked to log in before saving the appointment.</div>}<form className="booking-form" onSubmit={submit}><div className="form-grid"><label className="field"><span>Hospital</span><select value={form.hospital_id} onChange={(event) => setForm({ ...form, hospital_id: event.target.value, doctor_id: '' })} required><option value="">Choose a hospital</option>{hospitals.map((hospital) => <option key={hospital.id} value={hospital.id}>{hospital.name} · {hospital.city}</option>)}</select></label><label className="field"><span>Doctor</span><select value={form.doctor_id} onChange={(event) => setForm({ ...form, doctor_id: event.target.value })} required><option value="">Choose a doctor</option>{doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name} · {doctor.specialty}</option>)}</select></label><label className="field"><span>Date</span><input type="date" min={new Date().toISOString().split('T')[0]} value={form.appointment_date} onChange={(event) => setForm({ ...form, appointment_date: event.target.value })} required /></label><label className="field"><span>Time</span><input type="time" value={form.appointment_time} onChange={(event) => setForm({ ...form, appointment_time: event.target.value })} required /></label></div><label className="field"><span>Note for the care team <small>(optional)</small></span><textarea rows="4" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Share anything helpful before your visit…" /></label>{state.error && <div className="inline-alert error">{state.error}</div>}<button className="button button-primary" disabled={state.saving || state.loading}>{state.saving ? 'Saving appointment…' : 'Confirm appointment'} <span>→</span></button></form></section>;
}

function AppointmentsPage({ navigate, session }) {
  const [appointments, setAppointments] = useState([]); const [state, setState] = useState({ loading: Boolean(session), error: '', action: null });
  const load = () => { if (!session) return; setState((current) => ({ ...current, loading: true })); api('/api/appointments/me', { headers: { Authorization: `Bearer ${session.token}` } }).then((data) => { setAppointments(data); setState({ loading: false, error: '', action: null }); }).catch((error) => setState({ loading: false, error: error.message, action: null })); };
  useEffect(() => { load(); }, [session]);
  const cancel = async (id) => { setState((current) => ({ ...current, action: id, error: '' })); try { await api(`/api/appointments/${id}/cancel`, { method: 'PATCH', headers: { Authorization: `Bearer ${session.token}` } }); load(); } catch (error) { setState((current) => ({ ...current, action: null, error: error.message })); } };
  if (!session) return <section className="container empty-page"><span className="eyebrow">Patient dashboard</span><h1>Your appointments live here.</h1><p>Log in to see saved visits, queue tokens, and appointment status updates.</p><button className="button button-primary" onClick={() => navigate('/login')}>Log in to continue →</button></section>;
  return <section className="container page-section"><PageIntro eyebrow="Patient dashboard" title="My appointments." description="Your upcoming visits and their latest status, all in one calm view." action={<button className="button button-primary" onClick={() => navigate('/book')}>+ Book another</button>} />{state.error && <div className="inline-alert error">{state.error}</div>}{state.loading ? <LoadingState text="Loading your appointments…" /> : appointments.length === 0 ? <EmptyState title="No appointments yet" text="When you book a visit, it will appear here with its queue token." action={<button className="button button-primary" onClick={() => navigate('/book')}>Book your first appointment →</button>} /> : <div className="appointment-list">{appointments.map((appointment) => <AppointmentCard key={appointment.id} appointment={appointment} onCancel={cancel} actionId={state.action} />)}</div>}</section>;
}

function AppointmentCard({ appointment, onCancel, actionId, admin = false, onStatusChange }) { return <article className={`appointment-card ${appointment.status.toLowerCase().replace(' ', '-')}`}><div className="appointment-date"><strong>{new Date(`${appointment.appointment_date}T00:00:00`).getDate()}</strong><span>{new Intl.DateTimeFormat('en', { month: 'short' }).format(new Date(`${appointment.appointment_date}T00:00:00`))}</span></div><div className="appointment-main"><div className="appointment-heading"><div><span className="eyebrow">{appointment.specialty}</span><h3>{appointment.doctor_name}</h3></div><span className={`status-pill status-${appointment.status.toLowerCase().replace(' ', '-')}`}>{appointment.status}</span></div><p className="appointment-location">{appointment.hospital_name} · {appointment.city}</p><div className="appointment-meta"><span>◷ {appointment.appointment_time}</span>{appointment.queue_token && <span className="queue-inline">Queue {appointment.queue_token}</span>}{admin && <span>Patient: {appointment.patient_name}</span>}</div>{admin ? <div className="admin-controls"><label>Status<select value={appointment.status} onChange={(event) => onStatusChange(appointment.id, event.target.value)}>{statusOptions.map((option) => <option key={option}>{option}</option>)}</select></label></div> : appointment.status !== 'Cancelled' && appointment.status !== 'Completed' && <button className="cancel-link" disabled={actionId === appointment.id} onClick={() => onCancel(appointment.id)}>{actionId === appointment.id ? 'Cancelling…' : 'Cancel appointment'}</button>}</div></article>; }

function AdminPage({ navigate, session }) {
  const [appointments, setAppointments] = useState([]); const [state, setState] = useState({ loading: Boolean(session), error: '', action: null });
  const load = () => { if (!session) return; setState((current) => ({ ...current, loading: true })); api('/api/admin/appointments', { headers: { Authorization: `Bearer ${session.token}` } }).then((data) => { setAppointments(data); setState({ loading: false, error: '', action: null }); }).catch((error) => setState({ loading: false, error: error.message, action: null })); };
  useEffect(() => { load(); }, [session]);
  const changeStatus = async (id, nextStatus) => { setState((current) => ({ ...current, action: id, error: '' })); try { await api(`/api/admin/appointments/${id}/status`, { method: 'PATCH', headers: { Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ status: nextStatus }) }); load(); } catch (error) { setState((current) => ({ ...current, action: null, error: error.message })); } };
  if (!session) return <section className="container empty-page"><span className="eyebrow">Hospital operations</span><h1>The admin desk is protected.</h1><p>Sign in with the demo hospital admin account to monitor and update appointments.</p><button className="button button-primary" onClick={() => navigate('/login')}>Open admin login →</button></section>;
  if (session.user.role !== 'admin') return <section className="container empty-page"><span className="eyebrow">Access limited</span><h1>This view is for hospital teams.</h1><p>Your patient account can manage personal appointments from the dashboard.</p><button className="button button-primary" onClick={() => navigate('/appointments')}>Go to my appointments →</button></section>;
  return <section className="container page-section"><PageIntro eyebrow="Hospital operations" title="Admin appointment desk." description="Monitor today’s flow and keep every appointment status up to date." action={<div className="admin-summary"><strong>{appointments.length}</strong><span>appointments<br />in view</span></div>} />{state.error && <div className="inline-alert error">{state.error}</div>}{state.loading ? <LoadingState text="Loading appointment desk…" /> : appointments.length === 0 ? <EmptyState title="No booked appointments yet" text="New patient bookings will appear here automatically." /> : <div className="appointment-list admin-list">{appointments.map((appointment) => <AppointmentCard key={appointment.id} appointment={appointment} admin onStatusChange={changeStatus} actionId={state.action} />)}</div>}</section>;
}

function LoadingState({ text }) { return <div className="loading-state"><span className="spinner" />{text}</div>; }
function EmptyState({ title, text, action }) { return <div className="empty-state"><div className="empty-icon">○</div><h3>{title}</h3><p>{text}</p>{action}</div>; }
function NotFoundPage({ navigate }) { return <section className="container empty-page"><span className="eyebrow">404</span><h1>That page took a wrong turn.</h1><p>Let’s get you back to a useful place.</p><button className="button button-primary" onClick={() => navigate('/')}>Return home →</button></section>; }

export default App;

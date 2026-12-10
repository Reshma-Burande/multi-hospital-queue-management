import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, LogIn } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { parseApiError } from '../api/client';
import SampleDataNotice from '../components/SampleDataNotice';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    email: '',
    password: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [apiStatus, setApiStatus] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setApiStatus(null);

    try {
      const result = await login({
        email: form.email,
        password: form.password,
      });
      const role = result?.user?.role;
      navigate(role === 'admin' ? '/admin/dashboard' : '/patient/dashboard');
    } catch (err) {
      const parsed = parseApiError(err, 'POST /api/auth/login');
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        <div className="mb-2">
          <span className="badge badge-blue mb-1">Account Access</span>
          <h1 style={{ margin: '0.35rem 0 0.25rem', fontSize: '1.6rem' }}>
            Sign In to MediQueue AI
          </h1>
          <p className="text-sm text-muted" style={{ margin: 0 }}>
            Access your appointments, live tokens, or hospital admin controls.
          </p>
        </div>

        <SampleDataNotice apiStatus={apiStatus} />

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="login-email">
              Email Address
            </label>
            <div className="input-with-icon">
              <Mail size={16} />
              <input
                id="login-email"
                type="email"
                required
                className="form-control"
                placeholder="you@example.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="login-password">
              Password
            </label>
            <div className="input-with-icon">
              <Lock size={16} />
              <input
                id="login-password"
                type="password"
                required
                className="form-control"
                placeholder="Enter your password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={submitting}
          >
            <LogIn size={17} />
            {submitting ? 'Signing In...' : 'Sign In'}
          </button>
        </form>

        <div
          className="mt-2"
          style={{
            paddingTop: '1rem',
            borderTop: '1px solid var(--border)',
            fontSize: '0.84rem',
          }}
        >
          <p className="text-muted" style={{ margin: '0 0 0.65rem', textAlign: 'center' }}>
            New patient?{' '}
            <Link to="/register" style={{ color: 'var(--primary)', fontWeight: 600 }}>
              Create a patient account
            </Link>
          </p>
          <div
            style={{
              background: 'var(--primary-subtle)',
              padding: '0.75rem',
              borderRadius: 'var(--radius-sm)',
              color: 'var(--text-secondary)',
            }}
          >
            <strong>Seeded Accounts (after running seed.py):</strong>
            <div>Patient: riya.patil@example.com / Patient@123</div>
            <div>Admin: admin@mediqueue.example.com / Admin@123</div>
          </div>
        </div>
      </div>
    </div>
  );
}

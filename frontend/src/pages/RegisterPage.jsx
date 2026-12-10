import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { User, Mail, Phone, Lock, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { parseApiError } from '../api/client';
import SampleDataNotice from '../components/SampleDataNotice';

export default function RegisterPage() {
  const { register, login } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [apiStatus, setApiStatus] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();

    if (form.password.length < 6) {
      setApiStatus({
        type: 'error',
        message: 'Password must be at least 6 characters long.',
      });
      return;
    }

    if (form.password !== form.confirmPassword) {
      setApiStatus({
        type: 'error',
        message: 'Passwords do not match.',
      });
      return;
    }

    setSubmitting(true);
    setApiStatus(null);

    try {
      await register({
        full_name: form.fullName,
        email: form.email,
        phone: form.phone,
        password: form.password,
      });
      await login({ email: form.email, password: form.password });
      navigate('/patient/dashboard');
    } catch (err) {
      const parsed = parseApiError(err, 'POST /api/auth/register');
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
      <div className="auth-card" style={{ maxWidth: 500 }}>
        <div className="mb-2">
          <span className="badge badge-blue mb-1">Patient Onboarding</span>
          <h1 style={{ margin: '0.35rem 0 0.25rem', fontSize: '1.6rem' }}>
            Create Patient Account
          </h1>
          <p className="text-sm text-muted" style={{ margin: 0 }}>
            Register once to book appointments across partner hospitals.
          </p>
        </div>

        <SampleDataNotice apiStatus={apiStatus} />

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="reg-name">
              Full Name
            </label>
            <div className="input-with-icon">
              <User size={16} />
              <input
                id="reg-name"
                type="text"
                required
                className="form-control"
                placeholder="Riya Patil"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              />
            </div>
          </div>

          <div className="grid-2" style={{ gap: '0.85rem' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="reg-email">
                Email Address
              </label>
              <div className="input-with-icon">
                <Mail size={16} />
                <input
                  id="reg-email"
                  type="email"
                  required
                  className="form-control"
                  placeholder="riya@example.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="reg-phone">
                Phone Number
              </label>
              <div className="input-with-icon">
                <Phone size={16} />
                <input
                  id="reg-phone"
                  type="tel"
                  required
                  className="form-control"
                  placeholder="+91 98230 11223"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
            </div>
          </div>

          <div className="grid-2" style={{ gap: '0.85rem' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="reg-password">
                Password
              </label>
              <div className="input-with-icon">
                <Lock size={16} />
                <input
                  id="reg-password"
                  type="password"
                  required
                  className="form-control"
                  placeholder="Min 6 characters"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="reg-confirm">
                Confirm Password
              </label>
              <div className="input-with-icon">
                <Lock size={16} />
                <input
                  id="reg-confirm"
                  type="password"
                  required
                  className="form-control"
                  placeholder="Repeat password"
                  value={form.confirmPassword}
                  onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={submitting}
          >
            <UserPlus size={17} />
            {submitting ? 'Creating Account...' : 'Register as Patient'}
          </button>
        </form>

        <p
          className="text-sm text-muted mt-2"
          style={{ textAlign: 'center', marginBottom: 0 }}
        >
          Already registered?{' '}
          <Link to="/login" style={{ color: 'var(--primary)', fontWeight: 600 }}>
            Sign in here
          </Link>
        </p>
      </div>
    </div>
  );
}

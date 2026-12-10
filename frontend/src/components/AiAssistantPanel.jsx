import { useState } from 'react';
import { Sparkles, Send, ShieldAlert } from 'lucide-react';
import { askHospitalAssistant } from '../api/aiApi';
import { parseApiError } from '../api/client';
import SampleDataNotice from './SampleDataNotice';

const SERVICE_QUICK_PROMPTS = [
  'Which hospitals and departments are available?',
  'What are the Cardiology OPD hours and consultation fees?',
  'How does automatic queue token generation and cancellation work?',
];

export default function AiAssistantPanel() {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [apiStatus, setApiStatus] = useState(null);
  const [lastSource, setLastSource] = useState(null);
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Hello! I am the MediQueue AI Hospital Service Assistant. Ask me about partner hospitals, departments, OPD timings, consultation fees, appointment booking, or how queue tokens work.',
    },
  ]);

  async function handleAsk(questionText) {
    const trimmed = questionText.trim();
    if (!trimmed) return;

    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setPrompt('');
    setLoading(true);
    setApiStatus(null);

    try {
      const response = await askHospitalAssistant({ message: trimmed });
      setLastSource(response.source || null);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: response.reply || JSON.stringify(response),
          source: response.source,
        },
      ]);
    } catch (err) {
      const parsed = parseApiError(err, 'POST /api/ai/assistant');
      setApiStatus({
        type: parsed.isBackendOffline ? 'offline' : 'error',
        message: parsed.message,
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="card">
      <div className="flex-between mb-2" style={{ flexWrap: 'wrap' }}>
        <div className="flex-center">
          <span
            style={{
              width: 34,
              height: 34,
              borderRadius: '10px',
              background: 'var(--primary-light)',
              color: 'var(--primary)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Sparkles size={18} />
          </span>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem' }}>
              AI Hospital Service Assistant
            </h3>
            <p className="text-sm text-muted" style={{ margin: 0 }}>
              General hospital information, departments, timings &amp; queue guidance
            </p>
          </div>
        </div>
        <span className="badge badge-blue">
          {lastSource === 'gemini_ai'
            ? 'Gemini AI'
            : lastSource === 'safety_guardrail'
              ? 'Safety Guardrail'
              : 'Backend Gemini Ready'}
        </span>
      </div>

      <div
        className="alert alert-info"
        style={{ padding: '0.65rem 0.85rem', fontSize: '0.82rem', marginBottom: '0.9rem' }}
      >
        <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          <strong>Hospital Service Queries Only:</strong> This assistant does not
          provide medical diagnosis or treatment recommendations.
        </span>
      </div>

      {apiStatus && <SampleDataNotice apiStatus={apiStatus} />}

      <div
        style={{
          background: 'var(--surface-alt)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-sm)',
          padding: '0.9rem',
          maxHeight: 240,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.65rem',
          marginBottom: '0.9rem',
        }}
      >
        {messages.map((msg, index) => (
          <div
            key={index}
            style={{
              alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
              maxWidth: '88%',
              padding: '0.6rem 0.85rem',
              borderRadius: '10px',
              fontSize: '0.88rem',
              background: msg.role === 'user' ? 'var(--primary)' : '#ffffff',
              color: msg.role === 'user' ? '#ffffff' : 'var(--text)',
              border: msg.role === 'user' ? 'none' : '1px solid var(--border)',
            }}
          >
            {msg.text}
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '0.85rem' }}>
        {SERVICE_QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ fontSize: '0.76rem', whiteSpace: 'normal', textAlign: 'left' }}
            onClick={() => handleAsk(q)}
            disabled={loading}
          >
            {q}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleAsk(prompt);
        }}
        style={{ display: 'flex', gap: '0.6rem' }}
      >
        <input
          type="text"
          className="form-control"
          placeholder="Ask about hospital departments, OPD hours, fees, or queue tokens..."
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          disabled={loading}
        />
        <button type="submit" className="btn btn-primary" disabled={loading}>
          <Send size={16} />
          {loading ? 'Sending...' : 'Ask'}
        </button>
      </form>
    </section>
  );
}

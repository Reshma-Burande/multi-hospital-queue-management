import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

export default function SampleDataNotice({ apiStatus = null }) {
  if (!apiStatus) return null;

  const variantClass =
    apiStatus.type === 'success'
      ? 'alert-success'
      : apiStatus.type === 'offline'
        ? 'alert-warning'
        : apiStatus.type === 'error'
          ? 'alert-danger'
          : 'alert-info';

  const Icon =
    apiStatus.type === 'success'
      ? CheckCircle2
      : apiStatus.type === 'info'
        ? Info
        : AlertCircle;

  const prefix =
    apiStatus.type === 'success'
      ? 'Success:'
      : apiStatus.type === 'offline'
        ? 'Backend Unavailable:'
        : apiStatus.type === 'error'
          ? 'Error:'
          : 'Info:';

  return (
    <div className={`alert ${variantClass}`} role="status">
      <Icon size={18} style={{ flexShrink: 0, marginTop: 2 }} />
      <div>
        <strong>{prefix}</strong> {apiStatus.message}
      </div>
    </div>
  );
}

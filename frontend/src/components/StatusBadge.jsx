const STATUS_MAP = {
  in_progress: { label: 'In Consultation', className: 'badge-blue' },
  called: { label: 'Called Next', className: 'badge-warning' },
  waiting: { label: 'Waiting', className: 'badge-neutral' },
  checked_in: { label: 'Checked In', className: 'badge-blue' },
  booked: { label: 'Booked', className: 'badge-blue' },
  completed: { label: 'Completed', className: 'badge-success' },
  cancelled: { label: 'Cancelled', className: 'badge-danger' },
  skipped: { label: 'Skipped', className: 'badge-warning' },
  available: { label: 'Available', className: 'badge-success' },
  unavailable: { label: 'Unavailable', className: 'badge-danger' },
};

export default function StatusBadge({ status }) {
  const key = String(status || '').toLowerCase();
  const config = STATUS_MAP[key] || {
    label: status || 'Unknown',
    className: 'badge-neutral',
  };

  return <span className={`badge ${config.className}`}>{config.label}</span>;
}

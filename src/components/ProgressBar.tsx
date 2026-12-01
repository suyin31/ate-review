export default function ProgressBar({ value, total, label = '掌握度' }: { value: number; total: number; label?: string }) {
  const percent = total > 0 ? Math.min(100, Math.max(0, 100 * value / total)) : 0
  return <div className="progress-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}>
    <span style={{ width: percent + '%' }} />
  </div>
}

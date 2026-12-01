export function Slider({ label, value, display, min, max, step, change }: {
  label: string; value: number; display: string; min: number; max: number; step: number; change: (n: number) => void
}) {
  return <label className="diagram-slider">{label} <output>{display}</output><input type="range" aria-label={label} aria-valuetext={display} {...{ min, max, step, value }} onChange={e => change(e.target.valueAsNumber)}/></label>
}
export function Choices({ labels, selected, change }: { labels: string[]; selected: number; change: (i: number) => void }) {
  return <div className="choices">{labels.map((label,i) => <button key={label} aria-pressed={selected===i} onClick={() => change(i)}>{label}</button>)}</div>
}

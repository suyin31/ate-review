import { Link } from 'react-router-dom'
import type { Entry } from '../lib/data'
import './cards.css'
export default function ModuleCard({ entry, number }: { entry: Entry; number: string }) {
  const verified = entry.status === 'verified'
  return <Link className="v-card v-paper v-module" to={'/modules/' + entry.id}>
    <span className="v-paper-no">{number}</span><h3>{entry.title}</h3><p className="v-line">{entry.question}</p>
    <small className="v-pill">{entry.minutes} 分钟 · <span className={verified ? 'v-ok' : 'v-pending'} aria-hidden="true">●</span> {verified ? '已核实' : '待确认'}</small>
  </Link>
}

import { Link } from 'react-router-dom'
import type { Entry } from '../lib/data'
export default function ModuleCard({ entry, number }: { entry: Entry; number: string }) {
  const verified = entry.status === 'verified'
  return <Link className="v-card v-module" to={'/modules/' + entry.id}>
    <small>{number}</small><h3>{entry.title}</h3><p className="v-line">{entry.question}</p>
    <small>{entry.minutes} 分钟 · <span className={verified ? 'v-ok' : 'v-pending'}>●</span> {verified ? '已核实' : '待确认'}</small>
  </Link>
}

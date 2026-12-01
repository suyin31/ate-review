import type { MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { description, platforms, reviewed, type BlockInfo, type Entry } from '../lib/data'
export default function BlockCard({ block, entries, onClick }: { block: BlockInfo; entries: Entry[]; onClick?: (e: MouseEvent<HTMLAnchorElement>) => void }) {
  const groups = platforms(entries)
  const count = entries.filter(e => reviewed(e.id)).length
  const total = entries.length
  const pct = total ? Math.min(100, Math.round(count / total * 100)) : 0
  return <Link className={'v-card ' + (groups.length ? 'v-chip' : 'v-wide')} to={'/learn/' + block.id} onClick={onClick}>
    <h3>{block.title}</h3><p>{description(block)}</p><small>{groups.length ? groups.map(p => p + ' · ' + entries.filter(e => e.platform === p).length + ' 节').join('　') : entries.length + ' 节'}</small>
    <div className="v-progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={count} aria-label={'已复习 ' + count + ' 节'}>
      {pct > 0 && <span style={{ width: pct + '%' }} />}
    </div>
  </Link>
}

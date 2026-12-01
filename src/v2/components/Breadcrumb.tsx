import { Link } from 'react-router-dom'
import type { BlockInfo, Entry } from '../lib/data'
export default function Breadcrumb({ block, entry }: { block: BlockInfo; entry: Entry }) {
  return <nav aria-label="面包屑"><Link to={'/learn/' + block.id}>{block.title}</Link> › {entry.platform || '通用原理'} › <span aria-current="page">{entry.title}</span></nav>
}

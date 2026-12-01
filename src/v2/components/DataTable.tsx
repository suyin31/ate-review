import type { Table } from '../lib/data'
import Inline from './Inline'
export default function DataTable({ columns, rows, caption }: Table) {
  return <div className="v-table" tabIndex={0} role="region" aria-label={caption}>
    <table aria-label={caption}><thead><tr>{columns.map(c => <th scope="col" key={c.key}><Inline text={c.label} /></th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{columns.map(c => <td key={c.key}><Inline text={r.cells[c.key]} /></td>)}</tr>)}</tbody></table>
  </div>
}

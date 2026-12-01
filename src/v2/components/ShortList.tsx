import Inline from './Inline'
export default function ShortList({ ordered, items }: { ordered: boolean; items: string[] }) {
  const List = ordered ? 'ol' : 'ul'
  return <List className="v-list">{items.map((s, i) => <li key={i}><Inline text={s} /></li>)}</List>
}

import Inline from './Inline'
export default function Takeaway({ text }: { text: string }) {
  return <aside className="v-card v-takeaway"><Inline text={text} /></aside>
}

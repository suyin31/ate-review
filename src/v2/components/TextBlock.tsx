import Inline from './Inline'
export default function TextBlock({ text }: { text: string }) {
  return <p className="v-text"><Inline text={text} /></p>
}

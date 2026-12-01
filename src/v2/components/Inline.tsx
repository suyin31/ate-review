export default function Inline({ text }: { text: string }) {
  return text.split(/(`[^`\n]+`)/g).map((part, i) => part.startsWith('`') && part.endsWith('`')
    ? <code key={i}>{part.slice(1, -1)}</code> : part)
}

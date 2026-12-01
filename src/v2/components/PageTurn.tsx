import { useEffect, useRef } from 'react'
import '../styles/book.css'

const TOTAL_MS = 500
const REDUCED_MS = 150

export const turnSeenKey = (blockId: string) => 'turn_seen_' + blockId

type Props = { label: string; sub?: string; onDone(): void }

export default function PageTurn({ label, sub, onDone }: Props) {
  const done = useRef(false)
  const doneRef = useRef(onDone)
  doneRef.current = onDone

  const finish = () => {
    if (done.current) return
    done.current = true
    doneRef.current()
  }

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(finish, reduced ? REDUCED_MS : TOTAL_MS)
    return () => window.clearTimeout(timer)
  }, [])

  const face = <div className="turn-face">
    <h2 className="turn-label">{label}</h2>
    {sub && <p className="turn-sub">{sub}</p>}
  </div>

  return (
    <div className="turn-layer" role="dialog" aria-label={label} onClick={finish}>
      <div className="turn-half turn-half-left" aria-hidden="true">{face}</div>
      <div className="turn-half turn-half-right" aria-hidden="true">{face}</div>
    </div>
  )
}

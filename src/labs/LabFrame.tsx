import { useEffect, useRef, useState } from 'react'
import './labs.css'

type Props = { file?: string; title?: string }

const MIN_H = 420
const MAX_H = 1100

export default function LabFrame({ file = 'push-pull.html', title = '推挽 vs 开漏 交互电路' }: Props) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(480)

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const data = e.data as { type?: string; h?: number } | null
      if (!data || data.type !== 'lab-height' || typeof data.h !== 'number') return
      if (ref.current && e.source !== ref.current.contentWindow) return
      setHeight(Math.min(MAX_H, Math.max(MIN_H, Math.ceil(data.h))))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  const sync = () => {
    try {
      const doc = ref.current?.contentDocument
      if (!doc) return
      const h = Math.max(doc.body?.scrollHeight ?? 0, doc.documentElement?.scrollHeight ?? 0)
      if (h > 0) setHeight(Math.min(MAX_H, Math.max(MIN_H, Math.ceil(h) + 8)))
    } catch {
      /* 跨域时交给 postMessage */
    }
  }

  useEffect(() => {
    const timers = [120, 400, 900, 1600].map((ms) => window.setTimeout(sync, ms))
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, [])

  return (
    <div className="lab-frame">
      <iframe
        ref={ref}
        src={import.meta.env.BASE_URL + 'labs/' + file}
        title={title}
        loading="lazy"
        width="100%"
        height={height}
        onLoad={sync}
        style={{ width: '100%', border: 0, display: 'block', background: 'transparent', height }}
      />
    </div>
  )
}

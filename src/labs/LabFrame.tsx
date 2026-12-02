import { useEffect, useRef, useState } from 'react'
import './labs.css'

type Props = { file?: string; title?: string }

const MIN_H = 520
const MAX_H = 1100

export default function LabFrame({ file = 'push-pull.html', title = '推挽 vs 开漏 交互电路' }: Props) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(760)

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

  return (
    <div className="lab-frame">
      <iframe
        ref={ref}
        src={import.meta.env.BASE_URL + 'labs/' + file}
        title={title}
        loading="lazy"
        width="100%"
        height={height}
        style={{ border: 0, display: 'block', width: '100%', height }}
      />
    </div>
  )
}

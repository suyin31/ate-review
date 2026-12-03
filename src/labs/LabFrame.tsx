import { useEffect, useRef, useState } from 'react'
import './labs.css'

type Props = { file?: string; title?: string }

const MIN_H = 420
const MAX_H = 780

/**
 * 本地 AGY 原版单文件 HTML 的容器。
 * 页面本身一个字不改；只是把整站的亮/暗切换同步到 iframe 的 data-theme，
 * 免得暗色页面里嵌一块纯白电路。
 */
export default function LabFrame({ file = 'push-pull.html', title = '推挽 vs 开漏 交互电路' }: Props) {
  const ref = useRef<HTMLIFrameElement>(null)
  const bound = useRef<Document | null>(null)
  const [height, setHeight] = useState(620)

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
    const frame = ref.current
    const doc = frame?.contentDocument
    if (!frame || !doc) return
    try {
      const theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
      if (doc.documentElement.getAttribute('data-theme') !== theme) {
        doc.documentElement.setAttribute('data-theme', theme)
      }
      // 真页面的 html/body 是透明的，暗色下浏览器会给 iframe 铺一层白底，
      // 这里直接把站点底色填给 iframe 的页面。
      const pageBg = theme === 'dark' ? getComputedStyle(document.body).backgroundColor : ''
      if (doc.documentElement.style.backgroundColor !== pageBg) doc.documentElement.style.backgroundColor = pageBg
      if (doc.body.style.backgroundColor !== pageBg) doc.body.style.backgroundColor = pageBg
      // 只量 body 内容的底边：documentElement.scrollHeight 会跟着 iframe 自身高度涨，形成反馈循环
      const body = doc.body
      const pad = body ? parseFloat(getComputedStyle(body).paddingBottom) || 0 : 0
      const bottom = body ? [...body.children].reduce((m, el) => Math.max(m, el.getBoundingClientRect().bottom), 0) : 0
      const h = Math.ceil(bottom + pad)
      if (h > 0) setHeight(Math.min(MAX_H, Math.max(MIN_H, h + 4)))
      if (bound.current !== doc) {
        bound.current = doc
        const remeasure = () => window.setTimeout(sync, 90)
        doc.addEventListener('click', remeasure, true)
        doc.addEventListener('change', remeasure, true)
      }
    } catch {
      /* 跨域时交给 postMessage */
    }
  }

  // 首次载入后量高，并把主题推给 iframe
  useEffect(() => {
    const timers = [120, 400, 900, 1600].map(ms => window.setTimeout(sync, ms))
    return () => timers.forEach(t => window.clearTimeout(t))
  }, [])

  // 站点主题变化时同步
  useEffect(() => {
    const obs = new MutationObserver(sync)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => obs.disconnect()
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

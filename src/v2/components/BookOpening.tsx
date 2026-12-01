import { siteConfig } from '../../config/site'
import { useEffect, useRef, useState } from 'react'
import '../styles/book.css'

const TOTAL_MS = 750
const heroSrc = import.meta.env.BASE_URL + 'assets/hero-ate-wafer.png'

export default function BookOpening({ onOpen }: { onOpen: () => void }) {
  const [opening, setOpening] = useState(false)
  const done = useRef(false)
  const timer = useRef<number | undefined>(undefined)

  const finish = () => {
    if (done.current) return
    done.current = true
    window.clearTimeout(timer.current)
    onOpen()
  }

  const open = () => {
    if (opening) return
    setOpening(true)
    timer.current = window.setTimeout(finish, TOTAL_MS)
  }

  useEffect(() => () => window.clearTimeout(timer.current), [])

  return (
    <div className={'book-layer' + (opening ? ' is-open' : '')} role="dialog" aria-label="打开复习手册">
      <div className="book-stage">
        <button type="button" className="book" onClick={open} aria-label="点击翻开">
          <div className="book-pages" />
          <div className="book-spine" />
          <div className="book-curl" />
          {(['near', 'mid', 'far'] as const).map(seg => (
            <div key={seg} className={'book-seg book-seg-' + seg}>
              <div className="book-cover">
                <span className="book-edition">{siteConfig.edition} · {siteConfig.program}</span>
                <h1
                  className="book-title"
                  style={{ fontSize: '33px', lineHeight: 1.28, fontWeight: 700, whiteSpace: 'normal', width: '230px', left: '36px', top: '150px', margin: 0, letterSpacing: '0' }}
                >
                  {'ATE 芯片测试'}
                  <br />
                  {'复习手册'}
                </h1>
                <p
                  className="book-sub"
                  style={{ top: '292px', left: '36px', width: '210px', fontSize: '12px', lineHeight: 1.7, whiteSpace: 'normal', color: 'rgba(28,27,24,.55)' }}
                >
                  七个项目 · 三颗芯片 · 一张桌子的复习台
                </p>
                <img
                  className="book-hero"
                  src={heroSrc}
                  alt=""
                  style={{ right: '30px', top: '120px', width: '190px', height: '300px', objectFit: 'cover' }}
                />
              </div>
            </div>
          ))}
        </button>
        <button type="button" className="book-open" onClick={open}>翻开手册 →</button>
      </div>
      <button type="button" className="book-skip" onClick={finish}>跳过</button>
    </div>
  )
}

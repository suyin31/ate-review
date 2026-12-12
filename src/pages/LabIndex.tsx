import { Link } from 'react-router-dom'
import { findChapter } from '../lib/catalog.ts'
import { LABS } from '../labs/meta.ts'
import { useIsMobile } from '../components/Panels.tsx'
import './pages.css'
import './lab-index.css'

export default function LabIndex() {
  const mobile = useIsMobile()
  return (
    <main id="main" tabIndex={-1} className="page page-enter sub-page">
      <p className="eyebrow">Labs · 交互电路</p>
      <h1 className="sub-title">八张交互电路，把测量讲成看得见的事</h1>
      <p className="sub-desc">
        每张电路都跟着对应章节走：拖动参数，看读数怎么变、判定怎么翻。手机上同样可以拖动。
        {mobile && ' 建议横屏看波形。'}
      </p>

      <ul className="lab-index">
        {LABS.map((l, i) => {
          const ch = findChapter(l.chapter)
          return (
            <li key={l.id}>
              <Link to={`/labs/${l.id}`} className="card card-link lab-index-item">
                <span className="lab-index-i num">{String(i + 1).padStart(2, '0')}</span>
                <span className="lab-index-body">
                  <span className="lab-index-name">{l.name}</span>
                  <span className="lab-index-desc">{l.desc}</span>
                </span>
                {ch && <span className="lab-index-ch num">{ch.num}</span>}
              </Link>
            </li>
          )
        })}
      </ul>
    </main>
  )
}

import { Suspense } from 'react'
import { Link, useParams } from 'react-router-dom'
import { findChapter } from '../lib/catalog.ts'
import { LabFallback, labs } from '../labs/registry.tsx'
import { LABS, labMeta } from '../labs/meta.ts'
import './pages.css'
import './lab-index.css'

export default function Lab() {
  const { labId = '' } = useParams()
  const meta = labMeta(labId)
  const Lab = labs[labId]
  const chapter = meta ? findChapter(meta.chapter) : undefined
  const title = meta?.name ?? '交互电路实验室'
  const others = LABS.filter(l => l.id !== labId)

  const body = !meta || !Lab ? <p className="lab-empty">该演示正在整理</p> : <Suspense fallback={<LabFallback />}><Lab /></Suspense>

  return (
    <main id="main" tabIndex={-1} className="page page-enter sub-page">
      <p className="eyebrow"><Link to="/labs" className="lab-crumb">Lab</Link>{labId ? ` · ${labId}` : ''}</p>
      <h1 className="sub-title">{title}</h1>
      <p className="sub-desc">
        {meta?.desc ?? '交互演示，配合对应章节阅读。'}
        {chapter && <> 对应章节：<Link to={`/c/${chapter.id}`} className="link-accent"><span className="num">{chapter.num}</span> {chapter.title}</Link></>}
      </p>
      <div className={'lab-box' + (labId === 'pushpull' ? '' : ' has-lab')}>{body}</div>

      <section className="lab-more" aria-label="其他实验">
        <p className="eyebrow">其他实验</p>
        <ul className="lab-more-list">
          {others.map(l => (
            <li key={l.id}>
              <Link to={`/labs/${l.id}`} className="lab-more-item">
                <span className="lab-more-name">{l.name}</span>
                <span className="lab-more-desc">{l.desc}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}

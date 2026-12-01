import { siteConfig } from '../../config/site'
import { forwardRef, useEffect, useRef, useState, type MouseEvent, type ReactNode, type SyntheticEvent } from 'react'
import HTMLFlipBook from 'react-pageflip'
import registry from '../../data/v2/registry.json'
import './book.css'

const BASE = import.meta.env.BASE_URL
const MIN_PER_MODULE = 6

type Chapter = { id: string; title: string; gist: string; tags: string[] }

const chapters: Chapter[] = [
  { id: 'b1', title: '基础知识与专业名词', gist: '从测试链、仪表与时序入手，定位读数异常。', tags: ['ATE 测试链', 'PMU / FVMI', 'Kelvin 连接', '时序与 Strobe'] },
  { id: 'b2', title: 'LDO 稳压器', gist: '反馈环调节输出电压，沿使能、限流与压差找到稳压边界。', tags: ['TLV70233', 'Dropout', '负载调整率', '限流保护'] },
  { id: 'b3', title: 'GX100 & GX1831', gist: '从温度转换到总线读数，追踪两颗传感器的数据路径。', tags: ['单总线', 'I²C', '温度转换', 'CBIT'] },
  { id: 'b4', title: '74LS138 译码器', gist: '按使能条件和三位地址，选通八路低有效输出之一。', tags: ['3-8 译码', '低有效输出', '使能组合', '真值表'] },
  { id: 'b5', title: '量产数据分析实战', gist: '用良率、过程能力与量测重复性判断量产波动。', tags: ['良率', 'Cpk', 'GR&R', 'Bin 分布'] }
]

// 封二目录
const toc = [
  { id: 'b1', no: '01', title: '基础知识与专业名词', count: '8 节' },
  { id: 'b2', no: '02', title: '芯片 1 · LDO', count: '13 节' },
  { id: 'b3', no: '03', title: '芯片 2 · GX100 & GX1831', count: '10 节' },
  { id: 'b4', no: '04', title: '芯片 3 · 74LS138', count: '7 节' },
  { id: 'b5', no: '05', title: '量产数据分析实战', count: '4 节' }
]

// 每块模块数取自 registry，时长按每节 6 分钟估算
const moduleCount: Record<string, number> = {}
for (const m of registry.modules) moduleCount[m.blockId] = (moduleCount[m.blockId] ?? 0) + 1
const chapterMeta = (id: string) => {
  const n = moduleCount[id] ?? 0
  return `${n} 节 · 约 ${n * MIN_PER_MODULE} 分钟`
}

// 封面、封二、各章节页、封底
const TOTAL = chapters.length + 3

type PageProps = { className?: string; hard?: boolean; children: ReactNode }

const Page = forwardRef<HTMLDivElement, PageProps>(({ className, hard, children }, ref) => (
  <div ref={ref} className={'bs-page ' + (className ?? '')} data-density={hard ? 'hard' : 'soft'}>
    <div className="bs-page-inner">{children}</div>
  </div>
))
Page.displayName = 'BookPage'

// 阻止按钮上的按下事件触发翻页拖拽
const stop = (e: SyntheticEvent) => e.stopPropagation()

function useNarrow(query = '(max-width: 760px)') {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setNarrow(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return narrow
}

const ZOOM_MS = 600
const ZOOM_EASE = 'cubic-bezier(.22,.61,.24,1)'

// 克隆被点页面到 fixed 覆盖层，从原矩形推近到铺满视口，结束后回调
function zoomInto(pageEl: HTMLElement, done: () => void): () => void {
  const r = pageEl.getBoundingClientRect()
  const vw = window.innerWidth
  const vh = window.innerHeight
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduce || r.width === 0 || r.height === 0) { done(); return () => {} }

  const layer = document.createElement('div')
  layer.className = 'bs-zoom-layer'
  layer.setAttribute('aria-hidden', 'true')
  const backdrop = document.createElement('div')
  backdrop.className = 'bs-zoom-backdrop'
  const clone = pageEl.cloneNode(true) as HTMLElement
  clone.removeAttribute('style')
  clone.className = 'bs-page bs-zoom-page ' + Array.from(pageEl.classList).filter(c => c.startsWith('bs-') && c !== 'bs-page').join(' ')
  Object.assign(clone.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' })
  layer.append(backdrop, clone)
  document.body.append(layer)

  // 等比放大到覆盖视口，并把页面中心移到视口中心
  const scale = Math.max(vw / r.width, vh / r.height)
  const dx = vw / 2 - (r.left + r.width / 2)
  const dy = vh / 2 - (r.top + r.height / 2)
  const timing = { duration: ZOOM_MS, easing: ZOOM_EASE, fill: 'forwards' as const }
  backdrop.animate([{ opacity: 0 }, { opacity: 1 }], timing)
  const anim = clone.animate([
    { transform: 'translate(0px, 0px) scale(1)', opacity: 1, offset: 0 },
    { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 1, offset: 0.7 },
    { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0, offset: 1 }
  ], timing)
  let finished = false
  anim.onfinish = () => { if (!finished) { finished = true; done() } }
  return () => { finished = true; anim.cancel(); layer.remove() }
}

export default function BookStage({ onEnter }: { onEnter: (blockId?: string) => void }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const book = useRef<any>(null)
  const [page, setPage] = useState(0)
  const narrow = useNarrow()
  // 横版合上时只显示一半：封面在右半，封底在左半
  const closed = narrow ? '' : page === 0 ? ' is-closed-front' : page >= TOTAL - 1 ? ' is-closed-back' : ''
  const flip = () => book.current?.pageFlip()
  const [zooming, setZooming] = useState(false)
  const cleanupZoom = useRef<() => void>(() => {})
  useEffect(() => () => cleanupZoom.current(), [])

  const enter = (id: string) => (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    if (zooming) return
    const pageEl = e.currentTarget.closest<HTMLElement>('.bs-page')
    if (!pageEl) { onEnter(id); return }
    setZooming(true)
    cleanupZoom.current = zoomInto(pageEl, () => onEnter(id))
  }

  return (
    <div className="desk" style={{ ['--desk-img' as string]: `url(${BASE}desk-texture.jpg)` }}>
      <div className="desk-mark">ATE REVIEW · EDITION 02</div>

      <div className="desk-center">
        <div
          className={'book-wrap book-shadow' + (narrow ? ' is-narrow' : '') + closed}
          style={narrow ? undefined : { transform: page === 0 ? 'translateX(-25%)' : 'translateX(0)' }}
        >
          <div className="book-body" aria-hidden="true"><span className="book-edge-bottom" /></div>
          <HTMLFlipBook
            key={narrow ? 'portrait' : 'landscape'}
            ref={book}
            className="bs-book"
            style={{}}
            startPage={page}
            size={narrow ? 'stretch' : 'fixed'}
            width={narrow ? 340 : 420}
            height={narrow ? 520 : 580}
            minWidth={narrow ? 280 : 300}
            maxWidth={narrow ? 340 : 420}
            minHeight={420}
            maxHeight={narrow ? 520 : 580}
            drawShadow={true}
            flippingTime={800}
            usePortrait={narrow}
            startZIndex={0}
            autoSize={true}
            maxShadowOpacity={0.5}
            showCover={true}
            mobileScrollSupport={true}
            clickEventForward={true}
            useMouseEvents={true}
            swipeDistance={30}
            showPageCorners={true}
            disableFlipByClick={false}
            onFlip={(e: { data: number }) => setPage(e.data)}
          >
            <Page className="bs-cover" hard>
              <span className="bs-kicker">EDITION 02</span>
              <h1 className="bs-cover-title">ATE 芯片测试<br />复习手册</h1>
              <p className="bs-cover-sub">七个项目 · 三颗芯片<br />一张桌子的复习台</p>
              <div
                className="bs-wafer"
                aria-hidden="true"
                style={{ backgroundImage: `url(${BASE}assets/hero-ate-wafer.png)` }}
              />
              <span className="bs-hint">点击或拖动右侧翻页 →</span>
            </Page>

            <Page className="bs-endpaper" hard>
              <span className="bs-toc-kicker">CONTENTS</span>
              <ul className="bs-toc">
                {toc.map(t => (
                  <li key={t.id}>
                    <button
                      type="button"
                      className="bs-toc-row"
                      onMouseDown={stop}
                      onTouchStart={stop}
                      onClick={e => { e.stopPropagation(); onEnter(t.id) }}
                    >
                      <span className="bs-toc-no">{t.no}</span>
                      <span className="bs-toc-title">{t.title}</span>
                      <span className="bs-toc-dots" aria-hidden="true" />
                      <span className="bs-toc-count">{t.count}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Page>

            {chapters.map((c, i) => (
              <Page key={c.id} className="bs-chapter bs-gutter">
                <span className="bs-kicker">CHAPTER {String(i + 1).padStart(2, '0')}</span>
                <h2 className="bs-ch-title">{c.title}</h2>
                <p className="bs-ch-gist">{c.gist}</p>
                <p className="bs-ch-meta">{chapterMeta(c.id)}</p>
                <ul className="bs-tags">
                  {c.tags.map(t => <li key={t}>{t}</li>)}
                </ul>
                <button
                  type="button"
                  className="bs-enter"
                  onMouseDown={stop}
                  onTouchStart={stop}
                  onClick={enter(c.id)}
                >
                  开始学习 →
                </button>
                <span className="bs-folio">{i + 3}</span>
              </Page>
            ))}

            <Page className="bs-back" hard>
              <p className="bs-motto">把每一个读数，都当成芯片在说话。</p>
              <p className="bs-source">{siteConfig.sourceNote}</p>
            </Page>
          </HTMLFlipBook>
        </div>

        <nav className="bs-controls" aria-label="翻页控制">
          <button type="button" className="bs-arrow" aria-label="上一页" onClick={() => flip()?.flipPrev()}>←</button>
          <div className="bs-dots">
            {Array.from({ length: TOTAL }, (_, i) => (
              <button
                key={i}
                type="button"
                className={'bs-dot' + (i === page ? ' is-active' : '')}
                aria-label={`第 ${i + 1} 页`}
                aria-current={i === page ? 'page' : undefined}
                onClick={() => flip()?.flip(i)}
              />
            ))}
          </div>
          <button type="button" className="bs-arrow" aria-label="下一页" onClick={() => flip()?.flipNext()}>→</button>
          <button type="button" className="bs-skip" onClick={() => onEnter()}>跳过开场</button>
        </nav>
      </div>
    </div>
  )
}

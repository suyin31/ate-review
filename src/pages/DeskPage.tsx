import { Component, Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Spread from '../components/Spread.tsx'
import { markLast } from '../lib/study.ts'
import { usePanels } from '../app/Panels.tsx'
import '../components/panels.css'
import type { BookStageState } from '../scene/BookStage.tsx'
import '../scene/scene.css'

// 3D 翻开时间轴总长（OpenBook：相机 0–800ms、封面 150–850ms、印刷纸 800–1450ms、回弹到 1600ms）
const OPEN_MIN_MS = 1200
// 交叉溶解：canvas 380→780ms 淡出，780ms 后才卸载 3D
const SETTLE_MS = 780

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const SceneFrame = lazy(() => import('../scene/SceneFrame.tsx'))

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

/** lazy 加载失败或场景渲染出错时切到静态封面 */
class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.warn('3D 场景不可用，改用静态封面', error)
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function SceneLoading() {
  return (
    <div className="desk-loading" aria-busy="true" aria-label="加载中">
      <div className="desk-loading__line" />
    </div>
  )
}

function SearchPill() {
  const { openSearch } = usePanels()
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
  return (
    <button type="button" className="desk-search" onClick={openSearch} aria-label="搜索">
      <svg width="13" height="13" viewBox="0 0 18 18" aria-hidden="true">
        <circle cx="7.5" cy="7.5" r="5.75" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M12 12l4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <span className="desk-search__label">搜索 {mac ? '⌘K' : 'Ctrl K'}</span>
    </button>
  )
}

function StaticCover() {
  return (
    <main className="desk-static">
      <div className="static-cover" role="img" aria-label="把芯片测明白">
        <p className="static-cover__tag">ATE · 芯片测试</p>
        <h1 className="static-cover__title">
          把芯片
          <br />
          测明白
        </h1>
        <div className="static-cover__rule" />
        <p className="static-cover__sub">从一颗芯片做完，到把它测明白。</p>
        <p className="static-cover__foot">5 部分 · 44 章 · 2026</p>
      </div>
      <Link className="desk-static__enter" to="/block/b1">
        进入目录 ›
      </Link>
    </main>
  )
}

export default function DeskPage() {
  const [webgl] = useState(hasWebGL)
  const navigate = useNavigate()
  const [stage, setStage] = useState<BookStageState>('closed')
  const [entering, setEntering] = useState(false)
  const timers = useRef<number[]>([])

  const later = useCallback((ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms))
  }, [])
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])

  // 点书的那次点击在手机上可能穿透到刚挂载的目录层：onOpen 后 500ms 内忽略一次 handleClose
  const ignoreCloseUntil = useRef(0)
  // 点击开书的时刻；翻开动画完整播完（≥1250ms）才开始交叉溶解
  const openedAtRef = useRef(0)

  const handleOpen = useCallback(() => {
    ignoreCloseUntil.current = performance.now() + 500
    openedAtRef.current = performance.now()
    setStage((s) => (s === 'closed' ? 'opening' : s))
  }, [])

  // 3D 落定 → settling（canvas 与 Spread 同时在场交叉溶解）→ 780ms 后 open 卸载 3D
  const handleOpened = useCallback(() => {
    const toSettling = () => {
      setStage((s) => (s === 'opening' ? 'settling' : s))
      later(prefersReducedMotion() ? 1 : SETTLE_MS, () => setStage((s) => (s === 'settling' ? 'open' : s)))
    }
    const elapsed = performance.now() - openedAtRef.current
    if (elapsed >= OPEN_MIN_MS) toSettling()
    else later(OPEN_MIN_MS - elapsed, toSettling)
  }, [later])

  // 合上书本：卸载目录，3D 重新挂载并直接停在合上状态（本轮不播反向动画）
  const handleClose = useCallback(() => {
    if (ignoreCloseUntil.current && performance.now() < ignoreCloseUntil.current) {
      ignoreCloseUntil.current = 0
      return
    }
    ignoreCloseUntil.current = 0
    setStage('closed')
  }, [])

  const handleClosed = useCallback(() => {
    setStage((s) => (s === 'closing' ? 'closed' : s))
  }, [])

  const handleEnter = useCallback(
    (id: string) => {
      if (entering) return
      markLast(id)
      setEntering(true)
      later(380, () => navigate('/c/' + id))
    },
    [entering, later, navigate],
  )

  const handleLab = useCallback(
    (labId: string) => {
      setStage('closed')
      navigate('/labs/' + labId)
    },
    [navigate],
  )

  if (!webgl)
    return (
      <>
        <SearchPill />
        <StaticCover />
      </>
    )

  return (
    <>
      {stage !== 'open' && stage !== 'settling' && <SearchPill />}
      {stage !== 'open' && (
        <div className={'desk-scene' + (stage === 'settling' ? ' is-settling' : '')}>
          <SceneBoundary fallback={<StaticCover />}>
            <Suspense fallback={<SceneLoading />}>
              <SceneFrame stage={stage} onOpen={handleOpen} onOpened={handleOpened} onClosed={handleClosed} />
            </Suspense>
          </SceneBoundary>
        </div>
      )}
      {/* settling 起挂载，切到 open 时同一位置不重挂载，450ms 防穿透计时不受影响 */}
      {(stage === 'settling' || stage === 'open') && (
        <Spread leaving={false} onEnter={handleEnter} onClose={handleClose} onLab={handleLab} />
      )}
      {entering && <div className="enter-wipe" aria-hidden="true" />}
    </>
  )
}

import { Component, Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Spread from '../components/Spread.tsx'
import { markLast } from '../lib/study.ts'
import { usePanels } from '../app/Panels.tsx'
import '../components/panels.css'
import type { BookStageState } from '../scene/BookStage.tsx'
import '../scene/scene.css'

const OPEN_MIN_MS = 1500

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
  // 点击开书的时刻；翻开动画至少完整播 1.5s 才切到 DOM 目录
  const openedAtRef = useRef(0)

  const handleOpen = useCallback(() => {
    ignoreCloseUntil.current = performance.now() + 500
    openedAtRef.current = performance.now()
    setStage((s) => (s === 'closed' ? 'opening' : s))
  }, [])

  // 3D 翻开完成：距点击不足 1500ms 时补足再切，保证翻开动画完整可见
  const handleOpened = useCallback(() => {
    const toOpen = () => setStage((s) => (s === 'opening' ? 'open' : s))
    const elapsed = performance.now() - openedAtRef.current
    if (elapsed >= OPEN_MIN_MS) toOpen()
    else later(OPEN_MIN_MS - elapsed, toOpen)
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
      {stage !== 'open' && <SearchPill />}
      {stage !== 'open' && (
        <SceneBoundary fallback={<StaticCover />}>
          <Suspense fallback={<SceneLoading />}>
            <SceneFrame stage={stage} onOpen={handleOpen} onOpened={handleOpened} onClosed={handleClosed} />
          </Suspense>
        </SceneBoundary>
      )}
      {stage === 'open' && <Spread leaving={false} onEnter={handleEnter} onClose={handleClose} onLab={handleLab} />}
      {entering && <div className="enter-wipe" aria-hidden="true" />}
    </>
  )
}

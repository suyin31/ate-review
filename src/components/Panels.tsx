import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

// 面板按需加载：第一次打开时才拉对应 chunk
const SearchOverlay = lazy(() => import('./SearchOverlay.tsx'))
const TermsSheet = lazy(() => import('./TermsSheet.tsx'))
const TutorSheet = lazy(() => import('./TutorSheet.tsx'))

type Panel = 'search' | 'terms' | 'tutor' | null
type PanelsApi = { openSearch: () => void, openTerms: () => void, openTutor: { (): void; (quote: string): void }, close: () => void }

const PanelsContext = createContext<PanelsApi | null>(null)

export function usePanels(): PanelsApi {
  const api = useContext(PanelsContext)
  if (!api) throw new Error('usePanels 必须在 PanelsProvider 内使用')
  return api
}

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
}

export function PanelsProvider({ children }: { children: ReactNode }) {
  const [panel, setPanel] = useState<Panel>(null)
  const opener = useRef<HTMLElement | null>(null)
  const open = useCallback((next: Exclude<Panel, null>) => {
    const active = document.activeElement
    if (!opener.current && active instanceof HTMLElement) opener.current = active
    setPanel(next)
  }, [])
  useEffect(() => {
    if (panel) return
    const target = opener.current
    opener.current = null
    if (target?.isConnected) target.focus({ preventScroll: true })
  }, [panel])
  const openSearch = useCallback(() => open('search'), [open])
  const openTerms = useCallback(() => open('terms'), [open])
  const [quote, setQuote] = useState('')
  const openTutor = useCallback((value?: unknown) => {
    setQuote(typeof value === 'string' ? value : '')
    open('tutor')
  }, [open])
  const close = useCallback(() => setPanel(null), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (panel === 'search') close()
        else openSearch()
      } else if (e.key === '/' && !isTyping(e.target) && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        openSearch()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [panel, close, openSearch])

  // 面板打开时锁定页面滚动
  useEffect(() => {
    if (!panel) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [panel])

  const api = useMemo(() => ({ openSearch, openTerms, openTutor, close }), [openSearch, openTerms, openTutor, close])

  return (
    <PanelsContext.Provider value={api}>
      {children}
      <Suspense fallback={null}>
        {panel === 'search' && <SearchOverlay onClose={close} />}
        {panel === 'terms' && <TermsSheet onClose={close} />}
        {panel === 'tutor' && <TutorSheet quote={quote} onClose={close} />}
      </Suspense>
    </PanelsContext.Provider>
  )
}

/** 小屏判断（≤720px），用于切换抽屉方向。 */
export function useIsMobile(query = '(max-width: 720px)') {
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setMobile(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return mobile
}

export function SearchIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

export function CloseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

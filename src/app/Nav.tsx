import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { CloseIcon, SearchIcon, useIsMobile, usePanels } from '../components/Panels.tsx'
import { useTheme } from '../lib/theme.ts'
import { useBrand } from '../config/brand.ts'
import { dueList, dueItemCount } from '../lib/studyStore.ts'
import { useStudyVersion } from '../lib/useStudy.ts'
import './nav.css'

const LAB_PATH = '/labs'

function ChipMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="4.5" y="4.5" width="11" height="11" rx="2" stroke="currentColor" strokeWidth="1.25" />
      <path d="M7.5 1.5v3M12.5 1.5v3M7.5 15.5v3M12.5 15.5v3M1.5 7.5h3M1.5 12.5h3M15.5 7.5h3M15.5 12.5h3" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
      <circle cx="10" cy="10" r="1.75" fill="var(--accent-blue)" />
    </svg>
  )
}

function ThemeIcon({ dark }: { dark: boolean }) {
  return dark ? (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <circle cx="9" cy="9" r="3.25" stroke="currentColor" strokeWidth="1.4" />
      <path d="M9 1.75v1.5M9 14.75v1.5M1.75 9h1.5M14.75 9h1.5M3.87 3.87l1.06 1.06M13.07 13.07l1.06 1.06M3.87 14.13l1.06-1.06M13.07 4.93l1.06-1.06" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  ) : (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M15 10.6A6.25 6.25 0 0 1 7.4 3a6.25 6.25 0 1 0 7.6 7.6Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  )
}

export default function Nav() {
  const brand = useBrand()
  const { openSearch, openTerms, openTutor } = usePanels()
  const navigate = useNavigate()
  const location = useLocation()
  useStudyVersion()
  const due = dueList().length + dueItemCount()
  const reviewing = location.pathname === '/review'
  const mobile = useIsMobile()
  const { theme, toggle } = useTheme()
  const [menu, setMenu] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const firstItem = useRef<HTMLButtonElement>(null)
  function closeMenu() {
    if (firstItem.current) menuButton.current?.focus({ preventScroll: true })
    setMenu(false)
  }
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
  const dark = theme === 'dark'
  const themeLabel = dark ? '切换到浅色模式' : '切换到暗色模式'

  useEffect(() => { closeMenu() }, [location.pathname])
  useEffect(() => {
    if (!menu) return
    firstItem.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeMenu() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menu])

  return (
    <>
      <header className="nav" role="navigation" aria-label="主导航">
        <div className="nav-inner">
          <Link to="/" className="nav-brand" aria-label={`${brand.institution} · ${brand.course} 首页`}>
            <ChipMark />
            <span className="nav-word">{brand.institution}</span>
            <span className="nav-sep" aria-hidden="true" />
            <span className="nav-sub">{brand.course}</span>
          </Link>
          <div className="nav-actions">
            <button className="nav-search" onClick={openSearch} aria-label="搜索章节、测试项或函数">
              <SearchIcon />
              <span className="nav-search-text">搜索章节、测试项或函数</span>
              <kbd className="nav-search-kbd">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
            </button>
            {!mobile && (
              <>
                <button className="btn-text" onClick={() => navigate('/chapters')}>全部章节</button>
                <Link className="btn-text rv-nav" to="/review" aria-current={reviewing ? 'page' : undefined}
                  aria-label={due ? `复习，${due} 张到期` : undefined}>
                  复习{due > 0 && <span aria-hidden="true" className="rv-dot" />}
                </Link>
                <button className="btn-text" onClick={() => navigate(LAB_PATH)}>电路实验室</button>
                <button className="btn-text" onClick={openTerms}>术语速查</button>
                <button className="nav-tutor" onClick={openTutor}>
                  <span className="nav-tutor-dot" aria-hidden="true" />AI 助教
                </button>
              </>
            )}
            <button className="nav-icon" onClick={toggle} aria-label={themeLabel} title={themeLabel} aria-pressed={dark}>
              <ThemeIcon dark={dark} />
            </button>
            {mobile && (
              <button ref={menuButton} className="nav-icon" onClick={() => setMenu(true)} aria-label="打开菜单" aria-expanded={menu} aria-controls={menu ? 'nav-menu' : undefined}>
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                  <path d="M3 6h12M3 12h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </header>
      {menu && (
        <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) closeMenu() }}>
          <div id="nav-menu" className="sheet sheet-bottom" role="dialog" aria-modal="true" aria-label="菜单">
            <div className="sheet-head">
              <h2>菜单</h2>
              <button className="sheet-close" onClick={() => closeMenu()} aria-label="关闭"><CloseIcon /></button>
            </div>
            <div className="menu-list">
              <button ref={firstItem} onClick={() => { closeMenu(); navigate('/') }}>首页</button>
              <button onClick={() => { closeMenu(); openSearch() }}>搜索章节、测试项或函数</button>
              <button onClick={() => { closeMenu(); navigate('/chapters') }}>全部章节</button>
              <button aria-current={reviewing ? 'page' : undefined}
                onClick={() => { closeMenu(); navigate('/review') }}>复习中心</button>
              <button aria-current={location.pathname === '/mistakes' ? 'page' : undefined}
                onClick={() => { closeMenu(); navigate('/mistakes') }}>错题本</button>
              <button onClick={() => { closeMenu(); navigate(LAB_PATH) }}>电路实验室</button>
              <button onClick={() => { closeMenu(); openTutor() }}>AI 助教</button>
              <button onClick={() => { closeMenu(); openTerms() }}>术语速查</button>
              <button onClick={toggle} className="menu-theme">
                <span>{dark ? '浅色模式' : '暗色模式'}</span>
                <ThemeIcon dark={dark} />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

import { useEffect, useState } from 'react'

export type Theme = 'light' | 'dark'
const KEY = 'ate.v4.theme'
const mq = () => window.matchMedia('(prefers-color-scheme: dark)')

function stored(): Theme | null {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'dark' || v === 'light' ? v : null
  } catch { return null }
}

function apply(t: Theme) {
  document.documentElement.dataset.theme = t
}

/** 主题：用户选择存 localStorage；未选择时跟随系统 prefers-color-scheme。 */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => stored() ?? (mq().matches ? 'dark' : 'light'))

  useEffect(() => { apply(theme) }, [theme])

  useEffect(() => {
    const m = mq()
    const onChange = (e: MediaQueryListEvent) => { if (!stored()) setTheme(e.matches ? 'dark' : 'light') }
    m.addEventListener('change', onChange)
    return () => m.removeEventListener('change', onChange)
  }, [])

  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    try { localStorage.setItem(KEY, next) } catch { /* Storage unavailable */ }
    setTheme(next)
  }
  return { theme, toggle }
}

import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/** 首页、模块页、实验索引页加顶部光晕；其余页面只保留点阵。 */
function bgFor(pathname: string): 'halo' | null {
  if (pathname === '/' || pathname === '/labs' || pathname === '/labs/') return 'halo'
  if (pathname.startsWith('/block/')) return 'halo'
  return null
}

/** 不渲染 DOM，只按路由写 document.body.dataset.bg。 */
export default function Background() {
  const { pathname } = useLocation()
  useEffect(() => {
    const bg = bgFor(pathname)
    if (bg) document.body.dataset.bg = bg
    else delete document.body.dataset.bg
    return () => {
      delete document.body.dataset.bg
    }
  }, [pathname])
  return null
}

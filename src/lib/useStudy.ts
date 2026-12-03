import { useEffect, useState } from 'react'

const EVENT = 'ate-study-change'

/** 复习/进度写入后调用，通知所有订阅组件重新读取 localStorage。 */
export function notifyStudyChange() {
  window.dispatchEvent(new Event(EVENT))
}

/** 返回一个随学习记录变化而递增的版本号，用作重新计算进度的依赖。 */
export function useStudyVersion() {
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const bump = () => setVersion(v => v + 1)
    window.addEventListener(EVENT, bump)
    window.addEventListener('storage', bump)
    return () => {
      window.removeEventListener(EVENT, bump)
      window.removeEventListener('storage', bump)
    }
  }, [])
  return version
}

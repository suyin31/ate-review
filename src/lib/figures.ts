import { useEffect, useState } from 'react'

export type FigureSpec = {
  id: string
  type: string
  caption: string
  aria: string
  anchor: { pos: 'before' | 'after'; h2: string }
  [k: string]: unknown
}

export type FigureFile = { chapterId: string; figure: FigureSpec }

const loaders = import.meta.glob<{ default: FigureFile }>('../data/figures/*.json')

/** 按章号懒加载图 JSON；没有对应文件时返回 null。 */
export async function loadFigure(chapterId: string): Promise<FigureFile | null> {
  const load = loaders[`../data/figures/${chapterId}.json`]
  if (!load) return null
  try {
    const mod = await load()
    return mod.default
  } catch {
    return null
  }
}

/** 视口宽度 ≤ maxWidth 时为 true，跟随 matchMedia 与 resize 更新。 */
export function useNarrow(maxWidth = 720): boolean {
  const query = `(max-width: ${maxWidth}px)`
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(query).matches,
  )
  useEffect(() => {
    const mq = window.matchMedia(query)
    const update = () => setNarrow(mq.matches)
    update()
    mq.addEventListener('change', update)
    window.addEventListener('resize', update)
    return () => {
      mq.removeEventListener('change', update)
      window.removeEventListener('resize', update)
    }
  }, [query])
  return narrow
}

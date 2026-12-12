import { readPreference, writePreference } from '../../lib/studyStore.ts'
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { ChapterDoc } from '../../lib/markdown.ts'

type Position = { id: string; h2: string; ratio: number }

function read(id: string): Position | null {
  try {
    const p = JSON.parse(readPreference('position') ?? 'null')
    if (p?.id === id && typeof p.h2 === 'string' && Number.isFinite(p.ratio)
      && p.ratio > .05 && p.ratio <= 1) return p
  } catch { /* 存储不可用 */ }
  return null
}

function behavior() {
  return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
}

// 正文首行到达顶栏下方为起点，末行进入视口为终点。
function range(body: HTMLElement) {
  const rect = body.getBoundingClientRect()
  const inset = parseFloat(getComputedStyle(body).scrollPaddingTop)
  return { start: rect.top + window.scrollY - inset, length: Math.max(1, rect.height - innerHeight + inset) }
}

export function useReading(id: string, doc: ChapterDoc | null, ref: RefObject<HTMLDivElement | null>) {
  const restoring = useRef(false)
  const [saved] = useState(() => read(id))
  const [progress, setProgress] = useState(0)
  const [section, setSection] = useState('')

  useLayoutEffect(() => {
    const body = ref.current
    if (!body || !doc) return
    const heads = [...body.querySelectorAll<HTMLElement>('h2[id]')]
    let position: Position | undefined
    let timer = 0
    const save = () => {
      clearTimeout(timer)
      if (!position) return
      writePreference('position', JSON.stringify(position))
    }
    const measure = () => {
      const { start, length } = range(body)
      const ratio = Math.min(1, Math.max(0, (scrollY - start) / length))
      const h2 = (ratio === 1 ? heads.at(-1) : heads.findLast(h => h.getBoundingClientRect().top <= 120))?.id ?? heads[0]?.id ?? ''
      setProgress(ratio * 100)
      setSection(h2)
      if (ratio > 0 || position) position = { id, h2, ratio }
    }
    const scroll = () => {
      measure()
      clearTimeout(timer)
      timer = window.setTimeout(save, 180)
    }
    // 实验与图解异步挂载会改变正文高度，续读期间按原比例校正，用户操作立即接管。
    const stop = () => { restoring.current = false }
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown']
    events.forEach(event => window.addEventListener(event, stop, { passive: true }))
    const observer = new ResizeObserver(() => {
      if (restoring.current && saved) {
        const { start, length } = range(body)
        window.scrollTo({ top: start + saved.ratio * length, behavior: behavior() })
      }
      measure()
    })
    observer.observe(body)
    measure()
    window.addEventListener('scroll', scroll, { passive: true })
    window.addEventListener('resize', measure)
    window.addEventListener('pagehide', save)
    return () => {
      save()
      observer.disconnect()
      events.forEach(event => window.removeEventListener(event, stop))
      window.removeEventListener('scroll', scroll)
      window.removeEventListener('resize', measure)
      window.removeEventListener('pagehide', save)
    }
  }, [id, doc, ref])

  const jump = (target: string) => document.getElementById(target)?.scrollIntoView({ behavior: behavior() })
  const resume = () => {
    if (!saved || !ref.current) return
    restoring.current = true
    const { start, length } = range(ref.current)
    window.scrollTo({ top: start + saved.ratio * length, behavior: behavior() })
  }
  return { section, progress, jump, resume, previous: doc?.toc.find(t => t.id === saved?.h2) }
}

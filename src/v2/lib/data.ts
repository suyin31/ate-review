import { useEffect, useState } from 'react'
import { Rating, type Grade } from 'ts-fsrs'
import { loadProgress, saveProgress, type FsrsCardRecord } from '../../lib/storage'
import { ratingPatch } from '../../lib/fsrs'
import { getJson, loadTestItems, loadCodeSnippets } from '../../lib/data'

export type BlockInfo = { id: string; title: string; subtitle: string; order: number }
export type Entry = { id: string; blockId: string; layer: 'chip' | 'platform'; platform: string | null; title: string; question: string; minutes: number; status: 'verified' | 'pending' }
export type Table = { type: 'table'; caption: string; columns: { key: string; label: string }[]; rows: { cells: Record<string, string> }[] }
export type Brick = Table | { type: 'text' | 'takeaway'; text: string; caption?: string } | { type: 'list'; ordered: boolean; items: string[]; caption?: string } | { type: 'badges'; items: { label: string; value: string }[] } | { type: 'lab'; labId: string; caption: string }
export type Detail = Entry & { blocks: Brick[] }
export type Catalog = { blocks: BlockInfo[]; modules: Entry[] }
const base = import.meta.env.BASE_URL + 'data/'
async function json<T>(path: string): Promise<T> {
  const response = await fetch(base + path)
  if (!response.ok) throw new Error('数据读取失败')
  return response.json()
}
export async function catalog(): Promise<Catalog> {
  const [blocks, modules] = await Promise.all([json<BlockInfo[]>('v2/blocks.json'), json<Entry[]>('v2/index.json')])
  return { blocks, modules }
}
export const detail = (id: string) => json<Detail>('v2/module/' + encodeURIComponent(id) + '.json')
export function useResource<T>(load: () => Promise<T>) {
  const [value, setValue] = useState<T>()
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    load().then(result => { if (active) setValue(result) }, () => { if (active) setError(true) })
    return () => { active = false }
  }, [load])
  return { value, error }
}
export type Hit = { title: string; keywords: string; path: string }
export const loadTerms = () => getJson<{ term: string; moduleId: string; context: string }[]>('v2/terms.json')
export async function referenceIndex(): Promise<Hit[]> {
  const [tests, code, terms] = await Promise.all([loadTestItems(), loadCodeSnippets(), loadTerms()])
  return [...tests.map(i => ({ title: i.name, keywords: i.id + i.why, path: '/tests/' + i.id })),
    ...code.map(i => ({ title: i.title, keywords: i.id + i.code, path: '/code/' + i.id })),
    ...terms.map(t => ({ title: t.term, keywords: '术语', path: '/terms?q=' + encodeURIComponent(t.term) }))]
}
const blurbs: Record<string, string> = {
  b1: '从测试链、仪表与时序入手，定位读数异常。',
  b2: '反馈环调节输出电压，沿使能、限流与压差找到稳压边界。',
  b3: '从温度转换到总线读数，追踪两颗传感器的数据路径。',
  b4: '按使能条件和三位地址，选通八路低有效输出之一。',
  b5: '用良率、过程能力与量测重复性判断量产波动。'
}
export const description = (b: BlockInfo) => b.subtitle || blurbs[b.id]
export const platforms = (entries: Entry[]) => [...new Set(entries.flatMap(e => e.platform ? [e.platform] : []))]
export const lastKey = 'ate.v2.last'
function previousCard(id: string): FsrsCardRecord | undefined {
  try { return JSON.parse(localStorage.getItem('ate.v2.card.' + id) || 'null') ?? undefined }
  catch { return undefined }
}
function moduleCard(id: string) {
  return loadProgress().cards['module:' + id] ?? previousCard(id)
}
export const reviewed = (id: string) => Boolean(moduleCard(id))
export function rateModule(id: string, rating: Grade) {
  const key = 'module:' + id
  return saveProgress(progress => {
    const previous = progress.cards[key] ?? previousCard(id)
    return ratingPatch(previous ? { ...progress, cards: { ...progress.cards, [key]: previous } } : progress, key, rating, new Date())
  })
}
export const markReviewed = (id: string) => reviewed(id) || rateModule(id, Rating.Good)
export const isDue = (id: string) => Date.parse(moduleCard(id)?.due ?? '') <= Date.now()

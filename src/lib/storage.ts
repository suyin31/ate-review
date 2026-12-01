import type { Card } from 'ts-fsrs'

export const PROGRESS_KEY = 'ate-review:progress:v1'
export const PROGRESS_CHANGE = 'ate-progress-change'
const aiKey = 'ate-review:ai:v1'

export type StationState = 'new' | 'learning' | 'mastered'
export type FsrsCardRecord = Omit<Card, 'due' | 'last_review'> & { due: string; last_review?: string }
export interface Progress {
  version: 1
  stations: Record<string, { state: StationState; updatedAt: string; lastViewedAt?: string }>
  cards: Record<string, FsrsCardRecord>
  quiz: Record<string, { attempts: { at: string; correct: boolean }[]; lastCorrect?: boolean; wrongCount: number }>
  marks: Record<string, { at: string; quote: string; note?: string }[]>
  events: { at: string; type: 'view' | 'quiz' | 'rate' | 'mark' | 'import'; ref: string }[]
}
export interface AiSettings {
  preset: 'openai' | 'deepseek' | 'anthropic' | 'custom'
  baseUrl: string
  model: string
  apiKey: string
  temperature: number
}
const empty = (): Progress => ({ version: 1, stations: {}, cards: {}, quiz: {}, marks: {}, events: [] })
const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const CORRUPT_PREFIX = 'ate-review:progress:corrupt:'
const PREIMPORT_PREFIX = 'ate-review:progress:preimport:'
const KEEP_CORRUPT = 3

// 只校验必需字段的类型；未知字段一律放行。
function valid(v: unknown): v is Progress {
  return object(v) && object(v.stations) && object(v.cards) && object(v.quiz) && object(v.marks) && Array.isArray(v.events)
}

// 取出能读的部分：类型不对或缺失的必需字段补默认值，未知字段原样保留。
function recover(v: unknown): Progress {
  if (!object(v)) return empty()
  const d = empty()
  return { ...v, version: 1,
    stations: object(v.stations) ? v.stations : d.stations,
    cards: object(v.cards) ? v.cards : d.cards,
    quiz: object(v.quiz) ? v.quiz : d.quiz,
    marks: object(v.marks) ? v.marks : d.marks,
    events: Array.isArray(v.events) ? v.events : d.events } as Progress
}

function backupKeys(prefix: string) {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k?.startsWith(prefix)) keys.push(k)
  }
  return keys.sort((a, b) => Number(a.slice(prefix.length)) - Number(b.slice(prefix.length)))
}

// 原样备份损坏的进度，只保留最近 3 份；与最近一份相同时不重复写。
function backupCorrupt(raw: string) {
  try {
    const last = backupKeys(CORRUPT_PREFIX).at(-1)
    if (last === undefined || localStorage.getItem(last) !== raw) localStorage.setItem(CORRUPT_PREFIX + Date.now(), raw)
    const keys = backupKeys(CORRUPT_PREFIX)
    for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_CORRUPT))) localStorage.removeItem(k)
  } catch (e) { console.error('无法备份损坏的学习进度', e) }
}

export function loadProgress(): Progress {
  const raw = localStorage.getItem(PROGRESS_KEY)
  if (raw === null) return empty()
  let value: unknown
  try { value = JSON.parse(raw) } catch { backupCorrupt(raw); return empty() }
  if (!valid(value)) backupCorrupt(raw)
  return recover(value)
}

function write(progress: Progress) {
  progress.events = progress.events.slice(-500)
  if (!valid(progress)) throw new Error('学习进度格式有误')
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress))
  window.dispatchEvent(new CustomEvent(PROGRESS_CHANGE))
}

type Patch = Partial<Omit<Progress, 'version'>>
/** 写盘失败（如存储已满）只记录日志、返回 false，不抛到 UI。 */
export function saveProgress(patch: Patch | ((current: Progress) => Patch)): boolean {
  try {
    const current = loadProgress()
    const update = typeof patch === 'function' ? patch(current) : patch
    write({ ...current, stations: { ...current.stations, ...update.stations },
      quiz: { ...current.quiz, ...update.quiz }, cards: { ...current.cards, ...update.cards },
      marks: { ...current.marks, ...update.marks }, events: update.events ?? current.events })
    return true
  } catch (e) {
    console.error('学习进度保存失败', e)
    return false
  }
}

export function exportProgress(): File {
  const now = new Date()
  const stamp = [now.getFullYear(), String(now.getMonth()+1).padStart(2,'0'), String(now.getDate()).padStart(2,'0')].join('')
  return new File([JSON.stringify({ version: 1, exportedAt: now.toISOString(), progress: loadProgress() }, null, 2)],
    'ate-review-progress-' + stamp + '.json', { type: 'application/json' })
}

export async function importProgress(file: Blob) {
  let data: unknown
  try { data = JSON.parse(await file.text()) } catch { throw new Error('无法读取进度文件，请选择 JSON 备份') }
  if (!object(data) || data.version !== 1) throw new Error('不支持此进度文件版本')
  if (!valid(data.progress)) throw new Error('进度文件结构有误，请检查备份')
  const progress = recover(data.progress)
  const current = localStorage.getItem(PROGRESS_KEY)
  if (current !== null) {
    try { localStorage.setItem(PREIMPORT_PREFIX + Date.now(), current) }
    catch { throw new Error('无法备份当前进度（存储空间不足？），已取消导入') }
  }
  progress.events.push({ at: new Date().toISOString(), type: 'import', ref: 'v1' })
  write(progress)
}

export function loadAiSettings(): AiSettings {
  const defaults: AiSettings = { preset: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: '', temperature: 0.7 }
  try {
    const s = JSON.parse(localStorage.getItem(aiKey) ?? 'null')
    if (object(s) && ['openai','deepseek','anthropic','custom'].includes(String(s.preset)) &&
      ['baseUrl','model','apiKey'].every(k => typeof s[k] === 'string') && typeof s.temperature === 'number' && !Number.isNaN(s.temperature))
      return { ...(s as unknown as AiSettings), temperature: Math.min(2, Math.max(0, s.temperature)) }
  } catch { /* 已损坏的设置使用默认值。 */ }
  return defaults
}

export function saveAiSettings(settings: AiSettings) {
  localStorage.setItem(aiKey, JSON.stringify(settings))
}

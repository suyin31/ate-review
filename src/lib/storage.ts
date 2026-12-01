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
const fields = (v: unknown, keys: string): v is Record<string, unknown> =>
  object(v) && Object.keys(v).every(k => keys.split(' ').includes(k))
const date = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v))
const count = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
const dict = (v: unknown, test: (row: unknown) => boolean, pattern?: RegExp) =>
  object(v) && Object.entries(v).every(([key, row]) => (!pattern || pattern.test(key)) && test(row))

function valid(v: unknown): v is Progress {
  return fields(v, 'version stations cards quiz marks events') && v.version === 1 &&
    dict(v.stations, s => fields(s, 'state updatedAt lastViewedAt') &&
      ['new', 'learning', 'mastered'].includes(String(s.state)) && date(s.updatedAt) &&
      (s.lastViewedAt === undefined || date(s.lastViewedAt)), /^S\d+$/) &&
    dict(v.cards, c => fields(c, 'due last_review stability difficulty elapsed_days scheduled_days learning_steps reps lapses state') &&
      date(c.due) && (c.last_review === undefined || date(c.last_review)) &&
      ['stability', 'difficulty'].every(k => typeof c[k] === 'number' && Number.isFinite(c[k]) && c[k] >= 0) &&
      ['elapsed_days', 'scheduled_days', 'learning_steps', 'reps', 'lapses', 'state'].every(k => count(c[k])) &&
      Number(c.state) <= 3, /^(st:S\d+|q:S\d+:\d+)$/) &&
    dict(v.quiz, q => fields(q, 'attempts wrongCount lastCorrect') && count(q.wrongCount) &&
      (q.lastCorrect === undefined || typeof q.lastCorrect === 'boolean') && Array.isArray(q.attempts) &&
      q.attempts.every(a => fields(a, 'at correct') && date(a.at) && typeof a.correct === 'boolean'), /^S\d+:\d+$/) &&
    dict(v.marks, rows => Array.isArray(rows) && rows.every(m => fields(m, 'at quote note') &&
      date(m.at) && typeof m.quote === 'string' && (m.note === undefined || typeof m.note === 'string'))) &&
    Array.isArray(v.events) && v.events.every(e => fields(e, 'at type ref') && date(e.at) &&
      typeof e.type === 'string' && ['view', 'quiz', 'rate', 'mark', 'import'].includes(e.type) && typeof e.ref === 'string')
}

export function loadProgress(): Progress {
  const raw = localStorage.getItem(PROGRESS_KEY)
  if (raw === null) return empty()
  try {
    const value: unknown = JSON.parse(raw)
    if (valid(value)) return value
  } catch { /* 保留无法解析的原文，供恢复。 */ }
  localStorage.setItem('ate-review:progress:corrupt', raw)
  localStorage.removeItem(PROGRESS_KEY)
  return empty()
}

function write(progress: Progress) {
  progress.events = progress.events.slice(-500)
  if (!valid(progress)) throw new Error('学习进度格式有误')
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress))
  window.dispatchEvent(new CustomEvent(PROGRESS_CHANGE))
}

type Patch = Partial<Omit<Progress, 'version'>>
export function saveProgress(patch: Patch | ((current: Progress) => Patch)) {
  const current = loadProgress()
  const update = typeof patch === 'function' ? patch(current) : patch
  write({ ...current, stations: { ...current.stations, ...update.stations },
    quiz: { ...current.quiz, ...update.quiz }, cards: { ...current.cards, ...update.cards },
    marks: { ...current.marks, ...update.marks }, events: update.events ?? current.events })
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
  const progress = data.progress
  progress.events.push({ at: new Date().toISOString(), type: 'import', ref: 'v1' })
  write(progress)
}

export function loadAiSettings(): AiSettings {
  const defaults: AiSettings = { preset: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: '', temperature: 0.7 }
  try {
    const s = JSON.parse(localStorage.getItem(aiKey) ?? 'null')
    if (object(s) && ['openai','deepseek','anthropic','custom'].includes(String(s.preset)) &&
      ['baseUrl','model','apiKey'].every(k => typeof s[k] === 'string') && typeof s.temperature === 'number') return s as unknown as AiSettings
  } catch { /* 已损坏的设置使用默认值。 */ }
  return defaults
}

export function saveAiSettings(settings: AiSettings) {
  localStorage.setItem(aiKey, JSON.stringify(settings))
}

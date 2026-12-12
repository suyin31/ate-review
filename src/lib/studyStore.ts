import { createEmptyCard, fsrs, Rating, type Card as ScheduledCard, type Grade } from 'ts-fsrs'
import blocks from '../data/blocks.json'

export type Card = { chapterId: string, due: string, stability: number, difficulty: number, reps: number, lapses: number, last: string | null }
const engine = fsrs()
const grades = { again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy } as const
const ids = blocks.flatMap(b => b.chapters.map(c => c.id))
const key = (id: string) => 'ate.v5.card.' + id
const LAST = 'ate.v5.last'
const REPORT = 'ate.v5.meta.migration'
const MISTAKES = 'ate.v5.m.'
const quizKey = (id: string) => 'ate.v5.quiz.' + id
const FLASH_PREFIX = 'ate.v5.f.'
const flashKey = (chapterId: string, cardId: string) => FLASH_PREFIX + chapterId + '.' + cardId

function read(k: string) {
  try { return localStorage.getItem(k) } catch { return null }
}
function write(k: string, value: string) {
  try { localStorage.setItem(k, value) } catch { /* 存储不可用 */ }
}
function remove(k: string) {
  try { localStorage.removeItem(k) } catch { /* 存储不可用 */ }
}

// 先取键名快照，避免迁移时新增键打乱遍历顺序。
function keys(prefix: string) {
  const result: string[] = []
  let size: number
  try { size = localStorage.length } catch { return result }
  for (let i = 0; i < size; i++) {
    try {
      const k = localStorage.key(i)
      if (k?.startsWith(prefix)) result.push(k)
    } catch { /* 跳过不可读的键 */ }
  }
  return result
}

const preferences = {
  theme: 'ate.v5.theme', tutor: 'ate.v5.tutor',
  recent: 'ate.v5.search.recent', position: 'ate.v5.readpos',
}
type Preference = keyof typeof preferences

export function readPreference(name: Preference) {
  const value = read(preferences[name])
  // 旧设置仅作回退，沿用组件原有的校验。
  if (value === null && name === 'position') return read('ate.pickle.readpos')
  if (value === null && (name === 'theme' || name === 'tutor')) return read('ate.v4.' + name)
  return value
}
export function writePreference(name: Preference, value: string) {
  write(preferences[name], value)
}

function parseCard(raw: string): ScheduledCard {
  const c = JSON.parse(raw)
  const due = new Date(c.due), last_review = new Date(c.last_review)
  if (typeof c.due !== 'string' || typeof c.last_review !== 'string' || !Number.isFinite(+due) || !Number.isFinite(+last_review)
    || ![0, 1, 2, 3].includes(c.state)
    || !['stability', 'difficulty', 'reps', 'lapses', 'elapsed_days', 'scheduled_days', 'learning_steps'].every(k => Number.isFinite(c[k]) && c[k] >= 0)) throw Error()
  return { ...c, due, last_review }
}

function restore(k: string): ScheduledCard {
  const raw = read(k)
  if (raw) {
    try { return parseCard(raw) } catch { remove(k) }
  }
  return createEmptyCard()
}
export function getCard(chapterId: string): Card {
  const c = restore(key(chapterId))
  return { chapterId, due: c.due.toISOString(), stability: c.stability, difficulty: c.difficulty,
    reps: c.reps, lapses: c.lapses, last: c.last_review?.toISOString() ?? null }
}
export function loadAll() { return ids.map(getCard).filter(c => c.reps > 0) }
export function review(id: string, rating: keyof typeof grades | Grade) {
  const card = engine.next(restore(key(id)), new Date(), typeof rating === 'string' ? grades[rating] : rating).card
  write(key(id), JSON.stringify(card))
  return card.due
}
export function dueList() {
  const now = new Date().toISOString()
  return loadAll().filter(c => c.due <= now).sort((a, b) => a.due.localeCompare(b.due))
}
export function blockStats(blockId: string) {
  const chapters = blocks.find(b => b.id === blockId)?.chapters ?? []
  const cards = chapters.map(c => getCard(c.id)).filter(c => c.reps > 0)
  const total = chapters.length, learned = cards.length, now = new Date().toISOString()
  return { total, learned, due: cards.filter(c => c.due <= now).length, percent: total ? Math.round(100 * learned / total) : 0 }
}
export function lastChapter() {
  const id = read(LAST)
  if (id && ids.includes(id)) return id
  if (id) remove(LAST)
  return null
}
export function markLast(id: string) {
  if (ids.includes(id)) write(LAST, id)
}
export const resumePoint = lastChapter

export type QuizRating = 'easy' | 'good' | 'hard' | 'again'
export type QuizResult = { date: string; correct: number; total: number; rating: QuizRating }

/** 本地时区的 YYYY-MM-DD。 */
export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function mapScore(correct: number, total: number): QuizRating {
  const r = total > 0 ? correct / total : 0
  if (r >= 1) return 'easy'
  if (r >= 0.8) return 'good'
  if (r >= 0.5) return 'hard'
  return 'again'
}

function parseQuiz(raw: string): QuizResult | null {
  const v = JSON.parse(raw)
  if (typeof v?.date !== 'string' || !Number.isFinite(v.correct) || !Number.isFinite(v.total)) return null
  return v as QuizResult
}
export function readQuizResult(chapterId: string): QuizResult | null {
  const raw = read(quizKey(chapterId))
  try { return raw ? parseQuiz(raw) : null } catch { return null }
}

/** 记录一次自测。当天首次完成才给章卡评分；同日重做只更新成绩。 */
export function commitQuiz(chapterId: string, correct: number, total: number):
  { rated: boolean; rating: QuizRating; due: Date | null } {
  const rating = mapScore(correct, total)
  const date = todayKey()
  const first = readQuizResult(chapterId)?.date !== date
  const due = first ? review(chapterId, rating) : null
  write(quizKey(chapterId), JSON.stringify({ date, correct, total, rating } satisfies QuizResult))
  return { rated: first, rating, due }
}

/** 术语卡单独排程：认识→Good，否则→Again；返回下次到期时间。 */
export function reviewCard(chapterId: string, cardId: string, known: boolean): Date {
  const k = flashKey(chapterId, cardId)
  const card = engine.next(restore(k), new Date(), known ? Rating.Good : Rating.Again).card
  write(k, JSON.stringify(card))
  return card.due
}

// 章号本身含点号，卡片编号也可能含点号。
function termIds(suffix: string) {
  const chapterId = ids.find(id => suffix.startsWith(id + '.'))
  if (!chapterId) return null
  const cardId = suffix.slice(chapterId.length + 1)
  return cardId ? { chapterId, cardId } : null
}

function termList() {
  const terms: { chapterId: string; cardId: string; due: string }[] = []
  for (const k of keys(FLASH_PREFIX)) {
    const item = termIds(k.slice(FLASH_PREFIX.length))
    const raw = read(k)
    if (!item || !raw) continue
    try {
      terms.push({ ...item, due: parseCard(raw).due.toISOString() })
    } catch { /* 跳过损坏的卡片 */ }
  }
  return terms
}

export function dueTermList() {
  const now = new Date().toISOString()
  return termList().filter(c => c.due <= now).sort((a, b) => a.due.localeCompare(b.due))
}

export function dueItemCount(): number {
  return dueTermList().length
}

export function chapterCardList() {
  return loadAll().map(({ chapterId, due, reps }) => ({ chapterId, due, reps }))
}

export function nextDueAt(): string | null {
  let next: string | null = null
  for (const { due } of [...chapterCardList(), ...termList()]) {
    if (next === null || due < next) next = due
  }
  return next
}

export type Mistake = {
  chapterId: string
  qid: string
  picked: number
  at: string
  wrong: number
  ok: number
  mastered: boolean
}

const mistakeKey = (chapterId: string, qid: string) => MISTAKES + chapterId + '.' + qid

function readMistake(k: string): Mistake | null {
  try {
    const m = JSON.parse(read(k) ?? 'null')
    if (typeof m?.chapterId !== 'string' || typeof m.qid !== 'string' || !m.chapterId || !m.qid
      || mistakeKey(m.chapterId, m.qid) !== k || typeof m.mastered !== 'boolean'
      || typeof m.at !== 'string' || !Number.isFinite(Date.parse(m.at))
      || ![m.wrong, m.ok, m.picked].every(n => Number.isInteger(n) && n >= 0) || !m.wrong) return null
    return m
  } catch { return null }
}

// 与章卡一样，由组件在写入后调用 notifyStudyChange。
export function recordAnswer(chapterId: string, qid: string, picked: number, answer: number): void {
  const k = mistakeKey(chapterId, qid)
  const old = readMistake(k)
  if (picked === answer) {
    if (old) write(k, JSON.stringify({ ...old, picked, ok: old.ok + 1, mastered: true }))
    return
  }
  write(k, JSON.stringify({
    chapterId, qid, picked, at: new Date().toISOString(),
    wrong: (old?.wrong ?? 0) + 1, ok: old?.ok ?? 0, mastered: false,
  } satisfies Mistake))
}

export function listMistakes(): Mistake[] {
  return keys(MISTAKES).map(readMistake).filter(m => m !== null)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
}

export function countActiveMistakes(): number {
  return listMistakes().filter(m => !m.mastered).length
}

export function setMastered(chapterId: string, qid: string, mastered: boolean): void {
  const k = mistakeKey(chapterId, qid)
  const old = readMistake(k)
  if (old) write(k, JSON.stringify({ ...old, mastered }))
}

export function removeMistake(chapterId: string, qid: string): void {
  remove(mistakeKey(chapterId, qid))
}

type MigrationReport = { at: string; copied: number; skipped: number }
let migrated = false

function legacyTarget(k: string) {
  if (k === 'ate.v3.last') return LAST
  if (k.startsWith('ate.v3.')) return key(k.slice('ate.v3.'.length))
  if (k.startsWith('ate.v4.quiz.')) return quizKey(k.slice('ate.v4.quiz.'.length))
  if (k.startsWith('ate.v4.f.')) return FLASH_PREFIX + k.slice('ate.v4.f.'.length)
  return null
}

function validLegacy(target: string, raw: string) {
  if (target === LAST) return ids.includes(raw)
  if (target.startsWith(FLASH_PREFIX)) return termIds(target.slice(FLASH_PREFIX.length)) && parseCard(raw)
  if (target.startsWith(quizKey(''))) return ids.includes(target.slice(quizKey('').length)) && parseQuiz(raw)
  return ids.includes(target.slice(key('').length)) && parseCard(raw)
}

export function migrateLegacy(): void {
  if (migrated) return
  migrated = true
  const report = { at: new Date().toISOString(), copied: 0, skipped: 0 }
  for (const k of keys('ate.v')) {
    const target = legacyTarget(k)
    if (!target) continue
    try {
      // 读取异常不能当作键不存在，校验通过后直接复制原文。
      if (localStorage.getItem(target) !== null) continue
      const raw = localStorage.getItem(k)
      if (raw === null || !validLegacy(target, raw)) {
        report.skipped++
        continue
      }
      localStorage.setItem(target, raw)
      report.copied++
    } catch { report.skipped++ }
  }
  write(REPORT, JSON.stringify(report))
}

export function migrationReport(): MigrationReport | null {
  try {
    const r = JSON.parse(read(REPORT) ?? 'null')
    return typeof r?.at === 'string' && Number.isFinite(r.copied) && Number.isFinite(r.skipped) ? r : null
  } catch { return null }
}

if (typeof localStorage !== 'undefined') migrateLegacy()

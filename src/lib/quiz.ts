import { createEmptyCard, fsrs, Rating, type Card as ScheduledCard } from 'ts-fsrs'
import { review } from './study.ts'

export type QuizQuestion = {
  id: string
  difficulty: number
  stem: string
  options: string[]
  answer: number
  why: string
  anchor?: string
}
export type QuizCard = { id: string; term: string; def: string }
export type QuizData = { chapterId: string; questions: QuizQuestion[]; cards: QuizCard[] }

export type QuizRating = 'easy' | 'good' | 'hard' | 'again'
export type QuizResult = { date: string; correct: number; total: number; rating: QuizRating }

const files = import.meta.glob<{ default: QuizData }>('../data/quiz/*.json')

/** 按章懒加载自测数据；该章没有题目时返回 null。 */
export async function loadQuiz(chapterId: string): Promise<QuizData | null> {
  const load = files[`../data/quiz/${chapterId}.json`]
  if (!load) return null
  try { return (await load()).default } catch { return null }
}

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

const quizKey = (chapterId: string) => 'ate.v4.quiz.' + chapterId
const FLASH_PREFIX = 'ate.v4.f.'
const flashKey = (chapterId: string, cardId: string) => `${FLASH_PREFIX}${chapterId}.${cardId}`

export function readQuizResult(chapterId: string): QuizResult | null {
  try {
    const raw = localStorage.getItem(quizKey(chapterId))
    if (!raw) return null
    const v = JSON.parse(raw)
    if (typeof v?.date !== 'string' || !Number.isFinite(v.correct) || !Number.isFinite(v.total)) return null
    return v as QuizResult
  } catch { return null }
}

/** 记录一次自测。当天首次完成才给章卡评分；同日重做只更新成绩。 */
export function commitQuiz(chapterId: string, correct: number, total: number):
  { rated: boolean; rating: QuizRating; due: Date | null } {
  const rating = mapScore(correct, total)
  const date = todayKey()
  const first = readQuizResult(chapterId)?.date !== date
  const due = first ? review(chapterId, rating) : null
  try { localStorage.setItem(quizKey(chapterId), JSON.stringify({ date, correct, total, rating } satisfies QuizResult)) } catch { /* Storage unavailable */ }
  return { rated: first, rating, due }
}

const engine = fsrs()

function restoreFlash(k: string): ScheduledCard {
  try {
    const raw = localStorage.getItem(k)
    if (raw) {
      const c = JSON.parse(raw)
      const due = new Date(c.due)
      if (Number.isFinite(+due)) return { ...c, due, last_review: c.last_review ? new Date(c.last_review) : undefined }
    }
  } catch { /* fall through */ }
  return createEmptyCard()
}

/** 术语卡单独排程：认识→Good，否则→Again；返回下次到期时间。 */
export function reviewCard(chapterId: string, cardId: string, known: boolean): Date {
  const k = flashKey(chapterId, cardId)
  const card = engine.next(restoreFlash(k), new Date(), known ? Rating.Good : Rating.Again).card
  try { localStorage.setItem(k, JSON.stringify(card)) } catch { /* Storage unavailable */ }
  return card.due
}

/** 已到期的术语卡数量。 */
export function dueItemCount(): number {
  const now = Date.now()
  let n = 0
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k?.startsWith(FLASH_PREFIX)) continue
      try {
        const due = Date.parse(JSON.parse(localStorage.getItem(k) ?? 'null')?.due)
        if (Number.isFinite(due) && due <= now) n++
      } catch { /* skip corrupt entry */ }
    }
  } catch { /* Storage unavailable */ }
  return n
}

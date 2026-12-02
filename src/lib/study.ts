import { createEmptyCard, fsrs, Rating, type Card as ScheduledCard, type Grade } from 'ts-fsrs'
import blocks from '../data/blocks.json'

export type Card = { chapterId: string, due: string, stability: number, difficulty: number, reps: number, lapses: number, last: string | null }
const engine = fsrs()
const grades = { again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy } as const
const ids = blocks.flatMap(b => b.chapters.map(c => c.id))
const key = (id: string) => 'ate.v3.' + id
function clear(id: string) { try { localStorage.removeItem(key(id)) } catch { /* Storage unavailable */ } }
function restore(id: string): ScheduledCard {
  try {
    const raw = localStorage.getItem(key(id))
    if (raw) {
      const c = JSON.parse(raw)
      const due = new Date(c.due), last_review = new Date(c.last_review)
      if (typeof c.due !== 'string' || typeof c.last_review !== 'string' || !Number.isFinite(+due) || !Number.isFinite(+last_review)
        || ![0, 1, 2, 3].includes(c.state)
        || !['stability', 'difficulty', 'reps', 'lapses', 'elapsed_days', 'scheduled_days', 'learning_steps'].every(k => Number.isFinite(c[k]) && c[k] >= 0)) throw Error()
      return { ...c, due, last_review }
    }
  } catch { clear(id) }
  return createEmptyCard()
}
export function getCard(chapterId: string): Card {
  const c = restore(chapterId)
  return { chapterId, due: c.due.toISOString(), stability: c.stability, difficulty: c.difficulty,
    reps: c.reps, lapses: c.lapses, last: c.last_review?.toISOString() ?? null }
}
export function loadAll() { return ids.map(getCard).filter(c => c.reps > 0) }
export function review(id: string, rating: keyof typeof grades | Grade) {
  const card = engine.next(restore(id), new Date(), typeof rating === 'string' ? grades[rating] : rating).card
  try { localStorage.setItem(key(id), JSON.stringify(card)) } catch { /* Storage unavailable */ }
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
  try {
    const id = localStorage.getItem(key('last'))
    if (id && ids.includes(id)) return id
    if (id) clear('last')
  } catch { /* Storage unavailable */ }
  return null
}
export function markLast(id: string) {
  try { if (ids.includes(id)) localStorage.setItem(key('last'), id) } catch { /* Storage unavailable */ }
}
export const resumePoint = lastChapter

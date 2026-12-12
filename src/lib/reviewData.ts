import { blocks, findChapter } from './catalog.ts'
import { loadQuiz, type QuizData, type QuizQuestion } from './quiz.ts'
import { dueList, dueTermList } from './studyStore.ts'

const quizzes = new Map<string, Promise<QuizData | null>>()

export function loadQuizCached(chapterId: string): Promise<QuizData | null> {
  const cached = quizzes.get(chapterId)
  if (cached) return cached
  const pending = loadQuiz(chapterId).catch(() => null).then(data => {
    if (!data) quizzes.delete(chapterId)
    return data
  })
  quizzes.set(chapterId, pending)
  return pending
}

export async function loadChapterSummary(chapterId: string) {
  const chapter = findChapter(chapterId)
  const doc = await import('./markdown.ts').then(m => m.loadChapter(chapterId)).catch(() => null)
  const template = document.createElement('template')
  template.innerHTML = doc?.html ?? ''
  const text = (selector: string) =>
    template.content.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
  return {
    title: chapter?.title ?? chapterId,
    question: chapter?.question ?? '',
    conclusion: text('.conclusion') || text('p').slice(0, 120),
    keywords: doc?.meta.keywords ?? [],
  }
}

export async function dueQueue() {
  const chapters = dueList().map(({ chapterId, due }) => ({ chapterId, due }))
  const dueTerms = dueTermList()
  const ids = new Set(dueTerms.map(t => t.chapterId)).values()
  const data = new Map<string, QuizData | null>()
  async function worker() {
    for (const id of ids) data.set(id, await loadQuizCached(id))
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  // 保留到期时间，供会话跨类型排序。
  const terms = dueTerms.map(item => {
    const card = data.get(item.chapterId)?.cards?.find(c => c.id === item.cardId)
    return { ...item, term: card?.term || item.cardId, def: card?.def || '释义缺失' }
  })
  return { chapters, terms }
}

export function agoText(iso: string): string {
  const minutes = (Date.now() - Date.parse(iso)) / 60000
  if (minutes <= 5) return '刚刚'
  if (minutes < 60) return `${Math.floor(minutes)} 分钟前`
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} 小时前`
  return `${Math.floor(minutes / 1440)} 天前`
}

export function nextDueText(iso: string | null): string {
  if (!iso) return '暂无排程'
  const minutes = Math.max(1, Math.ceil((Date.parse(iso) - Date.now()) / 60000))
  return minutes < 60 ? `${minutes} 分钟` : minutes < 1440
    ? `${Math.round(minutes / 60)} 小时` : `${Math.round(minutes / 1440)} 天`
}

export type PoolQuestion = QuizQuestion & { chapterId: string; chapterNum: string }

const pools = new Map<string, Promise<PoolQuestion[]>>()
// 快速切换范围时，所有题池共享四个加载名额。
const waiting: Array<() => void> = []
let slots = 4
export async function loadPoolChapter(id: string) {
  if (slots) slots--
  else await new Promise<void>(resolve => waiting.push(resolve))
  try {
    return await loadQuizCached(id)
  } finally {
    const next = waiting.shift()
    if (next) next()
    else slots++
  }
}

export function loadPool(scope: string): Promise<PoolQuestion[]> {
  const cached = pools.get(scope)
  if (cached) return cached
  const chapters = blocks.filter(b => scope === 'all' || b.id === scope).flatMap(b => b.chapters)
  const pending = Promise.all(chapters.map(async ({ id, num }) => {
    const quiz = await loadPoolChapter(id)
    return quiz?.questions.map(q => ({ ...q, chapterId: id, chapterNum: num }))
  })).then(groups => {
    if (groups.includes(undefined)) pools.delete(scope)
    return groups.flatMap(group => group ?? [])
  })
  pools.set(scope, pending)
  return pending
}

export async function poolSize(scope: string): Promise<number> {
  return (await loadPool(scope)).length
}

export function sample<T>(list: T[], n: number): T[] {
  const shuffled = [...list]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  return shuffled.slice(0, Math.max(0, n))
}

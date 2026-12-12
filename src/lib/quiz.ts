export {
  type QuizRating, type QuizResult, todayKey, mapScore, readQuizResult, commitQuiz, reviewCard, dueItemCount,
} from './studyStore.ts'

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

const files = import.meta.glob<{ default: QuizData }>('../data/quiz/*.json')

/** 按章懒加载自测数据；该章没有题目时返回 null。 */
export async function loadQuiz(chapterId: string): Promise<QuizData | null> {
  const load = files[`../data/quiz/${chapterId}.json`]
  if (!load) return null
  try { return (await load()).default } catch { return null }
}

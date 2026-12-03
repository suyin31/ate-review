import blocksJson from '../data/blocks.json'
import { getCard } from './study.ts'

export type Block = (typeof blocksJson)[number]
export type ChapterInfo = Block['chapters'][number]
export type ChapterEntry = ChapterInfo & { blockId: string; blockNum: number }

export const blocks: Block[] = blocksJson
export const chapters: ChapterEntry[] = blocks.flatMap(b =>
  b.chapters.map(c => ({ ...c, blockId: b.id, blockNum: b.num })))

export const totalChapters = chapters.length
export const totalMinutes = chapters.reduce((sum, c) => sum + c.minutes, 0)
export const totalHours = (totalMinutes / 60).toFixed(1)
export const DEFAULT_CHAPTER = '2.6'

export const pad2 = (n: number) => String(n).padStart(2, '0')

export function findBlock(id: string | undefined): Block | undefined {
  return blocks.find(b => b.id === id)
}

export function findChapter(id: string | undefined): ChapterEntry | undefined {
  return chapters.find(c => c.id === id)
}

export function blockOfChapter(id: string): Block | undefined {
  return blocks.find(b => b.chapters.some(c => c.id === id))
}

export function neighbors(id: string) {
  const i = chapters.findIndex(c => c.id === id)
  return { prev: i > 0 ? chapters[i - 1] : undefined, next: i >= 0 && i < chapters.length - 1 ? chapters[i + 1] : undefined }
}

export function blockMinutes(block: Block) {
  return block.chapters.reduce((sum, c) => sum + c.minutes, 0)
}

/** 「芯片 1：LDO」→ { prefix: '芯片 1：', name: 'LDO' }；无前缀时 prefix 为空。原文不变，只拆开显示。 */
export function splitTitle(title: string) {
  const m = /^(芯片\s*\d+：)(.+)$/.exec(title)
  return m ? { prefix: m[1], name: m[2] } : { prefix: '', name: title }
}

/** 模块标签：取该模块各章关键词中出现次数最多的 3 个（并列时按首次出现顺序）。 */
export function blockTags(block: Block, limit = 3): string[] {
  const count = new Map<string, number>()
  for (const c of block.chapters) for (const k of c.keywords) count.set(k, (count.get(k) ?? 0) + 1)
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([k]) => k)
}

export function isDone(id: string) {
  return getCard(id).reps > 0
}

export function doneCount(ids: string[] = chapters.map(c => c.id)) {
  return ids.filter(isDone).length
}

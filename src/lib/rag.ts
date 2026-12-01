import type { SearchChunk } from '../types'
import { getJson } from './data'

export interface RetrievalContext {
  stationOrder?: number
  testItemId?: string
  codeId?: string
}
export interface RetrievedChunk extends Omit<SearchChunk, 'priority' | 'stageCode' | 'keywords'> {
  stageCode: string | null
  score: number
}
interface Manifest { shards: { file: string; keywords: string[] }[] }
interface Chunk extends Omit<SearchChunk, 'stageCode'> { keywords: string[]; stageCode: string | null }

const sourceLabels: Record<string, string> = {
  station: '站点笔记', distill: '课堂精讲', kb: '知识库', conflict: '待确认', testitem: '测试项', code: '代码',
}

export function tokenize(query: string): string[] {
  const words = query.toLowerCase().replace(/为什么|请问|怎么|什么|如何|[的了是在和与及]/gu, ' ')
  const tokens = new Set<string>()
  for (const run of words.match(/[a-z0-9]+|\p{Script=Han}+/gu) ?? []) {
    if (/^[a-z0-9]/.test(run)) tokens.add(run)
    else {
      const chars = Array.from(run)
      for (let i = 1; i < chars.length; i++) tokens.add(chars[i - 1] + chars[i])
    }
  }
  return [...tokens]
}

export async function retrieve(query: string, { k = 5, context }: { k?: number; context?: RetrievalContext } = {}): Promise<RetrievedChunk[]> {
  const tokens = tokenize(query)
  const limit = Math.floor(k)
  if (!tokens.length || !(limit > 0)) return []
  const manifest = await getJson<Manifest>('search/manifest.json')
  const ranked = manifest.shards.map(shard => {
    const keywords = new Set(shard.keywords.map(word => word.toLowerCase()))
    return { file: shard.file, hits: tokens.filter(t => keywords.has(t)).length }
  }).sort((a, b) => b.hits - a.hits)
  const shards = await Promise.all(ranked.slice(0, 3).map(s => getJson<{ chunks: Chunk[] }>('search/' + s.file)))
  const refs = new Set([context?.testItemId, context?.codeId])
  if (context?.stationOrder !== undefined) refs.add('S' + String(context.stationOrder).padStart(2, '0'))
  const candidates: RetrievedChunk[] = []
  for (const { chunks } of shards) {
    for (const c of chunks) {
      const title = c.title.toLowerCase()
      const searchable = [title, c.heading, c.text, ...c.keywords].join('\n').toLowerCase()
      const hits = tokens.filter(t => searchable.includes(t)).length
      const bonus = refs.has(c.sourceId) ? 3 : 0
      if (!hits && !bonus) continue
      const score = hits + 2 * tokens.filter(t => title.includes(t)).length - c.priority * 0.15 + bonus
      candidates.push({ id: c.id, title: c.title, heading: c.heading, text: c.text,
        sourceType: sourceLabels[c.sourceType.toLowerCase()] ?? c.sourceType, sourceId: c.sourceId,
        stageCode: c.stageCode ?? null, score })
    }
  }
  const results: RetrievedChunk[] = []
  const counts = new Map<string, number>()
  for (const hit of candidates.sort((a, b) => b.score - a.score)) {
    const count = counts.get(hit.sourceId) ?? 0
    if (count >= 2) continue
    counts.set(hit.sourceId, count + 1)
    results.push(hit)
    if (results.length >= limit) break
  }
  return results
}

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
interface Manifest { tokenBuckets: number; sourceShards: Record<string, number[]>; shards: { file: string }[] }
interface Chunk extends Omit<SearchChunk, 'stageCode'> { keywords: string[]; stageCode: string | null }

const sourceLabels: Record<string, string> = {
  station: '站点笔记', distill: '课堂精讲', kb: '知识库', conflict: '待确认', testitem: '测试项', code: '代码',
  v2: '本站正文',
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

// 倒排表按词条首字符分桶，键统一小写后合并；懒加载并缓存。
let tokenIndex: Promise<Map<string, number[]>> | null = null
function loadTokenIndex(buckets: number): Promise<Map<string, number[]>> {
  tokenIndex ??= Promise.all(Array.from({ length: buckets }, (_, n) => getJson<Record<string, number[]>>('search/token-shards-' + n + '.json')))
    .then(parts => {
      const index = new Map<string, number[]>()
      for (const part of parts) for (const [token, shards] of Object.entries(part)) {
        const key = token.toLowerCase()
        const old = index.get(key)
        index.set(key, old ? [...new Set([...old, ...shards])] : shards)
      }
      return index
    })
    .catch(e => { tokenIndex = null; throw e })
  return tokenIndex
}

export interface RetrieveOptions {
  k?: number
  context?: RetrievalContext
  // 倒排表没命中、需要加载全部分片时回调，界面据此提示「正在翻资料」。
  onFullScan?: () => void
}

export async function retrieve(query: string, { k = 5, context, onFullScan }: RetrieveOptions = {}): Promise<RetrievedChunk[]> {
  const tokens = tokenize(query)
  const limit = Math.floor(k)
  if (!tokens.length || !(limit > 0)) return []
  const manifest = await getJson<Manifest>('search/manifest.json')
  const index = await loadTokenIndex(manifest.tokenBuckets)
  const hitCounts = new Map<number, number>()
  for (const t of tokens) for (const shard of index.get(t) ?? []) hitCounts.set(shard, (hitCounts.get(shard) ?? 0) + 1)
  const refs = new Set([context?.testItemId, context?.codeId])
  if (context?.stationOrder !== undefined) refs.add('S' + String(context.stationOrder).padStart(2, '0'))
  let picked: number[]
  if (hitCounts.size) {
    picked = [...hitCounts].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 6).map(([shard]) => shard)
    for (const ref of refs) if (ref) picked.push(...manifest.sourceShards[ref] ?? [])
    picked = [...new Set(picked)]
  } else {
    onFullScan?.()
    picked = manifest.shards.map((_, i) => i)
  }
  const shards = await Promise.all(picked.map(i => getJson<{ chunks: Chunk[] }>('search/' + manifest.shards[i].file)))
  const candidates: RetrievedChunk[] = []
  for (const { chunks } of shards) {
    for (const c of chunks) {
      const title = c.title.toLowerCase()
      const searchable = [title, c.heading, c.text, ...c.keywords].join('\n').toLowerCase()
      const hits = tokens.filter(t => searchable.includes(t)).length
      const bonus = refs.has(c.sourceId) ? 3 : 0
      if (!hits && !bonus) continue
      const score = hits + 2 * tokens.filter(t => title.includes(t)).length - c.priority * 0.15 + bonus
      if (score < 0) continue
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

// Normalize legacy references before presenting retrieved material in the module reader.
export function moduleWording(text: string) {
  return text.replace(/第\s*[\d一二三四五六七八九十百]+\s*站/g, '课程资料').replace(/stations?/gi, '模块')
}

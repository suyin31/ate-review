import type { Chunk } from './retrieval.ts'

type BlockInfo = { file: string; count: number; bytes: number; sha256: string }
type Manifest = { routeHashes: string[]; total: number; sha256: string; blocks: Record<string, BlockInfo>; chapterToBlock: Record<string, string> }
let manifest: Promise<Manifest> | undefined
const cache = new Map<string, Promise<Chunk[]>>()

async function read(file: string, version: string) {
  const response = await fetch(import.meta.env.BASE_URL + 'rag/' + file + '?v=' + version)
  if (!response.ok) throw Error('RAG HTTP ' + response.status + ': ' + file)
  return response.text()
}

export function loadManifest(): Promise<Manifest> {
  return manifest ??= read('manifest.json', Math.floor(Date.now() / 60000).toString(36)).then(text => {
    const data: Manifest = JSON.parse(text)
    if (!data.chapterToBlock || !data.total || !Object.keys(data.blocks).length) throw Error('RAG 清单无效')
    return data
  }).catch(error => { manifest = undefined; throw error })
}

// 共享两个请求槽，多个调用者并发时也不会各自再开两个请求。
const slots = [Promise.resolve(), Promise.resolve()]
let slot = 0
function schedule<T>(run: () => Promise<T>) {
  const lane = slot++ % slots.length
  const task = slots[lane].then(run)
  slots[lane] = task.then(() => {}, () => {})
  return task
}

export function loadBlock(blockId: string): Promise<Chunk[]> {
  const hit = cache.get(blockId)
  if (hit) return hit
  const task = schedule(async () => {
    const { blocks, chapterToBlock } = await loadManifest()
    const info = blocks[blockId]
    if (!info?.file) throw Error('未知 RAG 模块 ' + blockId)
    const text = await read(info.file, info.sha256.slice(0, 10))
    const chunks: Chunk[] = text.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line))
    if (chunks.length !== info.count || new TextEncoder().encode(text).length !== info.bytes ||
      chunks.some(c => (chapterToBlock[c.chapter] ?? 'other') !== blockId)) throw Error('RAG 分块无效 ' + blockId)
    return chunks
  }).catch(error => { cache.delete(blockId); throw error })
  cache.set(blockId, task)
  return task
}

export async function blocksForChapter(chapterId: string): Promise<string[]> {
  const { blocks, chapterToBlock } = await loadManifest()
  const id = chapterToBlock[chapterId]
  return typeof id === 'string' && blocks[id] ? [id] : Object.keys(blocks)
}

export async function loadBlocks(ids: string[]): Promise<Chunk[]> {
  const { blocks } = await loadManifest()
  const selected = new Set(ids)
  // 输出顺序只由清单决定，避免网络返回顺序影响同分排名。
  const ordered = Object.keys(blocks).filter(id => selected.has(id))
  if (ordered.length !== selected.size) throw Error('未知 RAG 模块')
  return (await Promise.all(ordered.map(loadBlock))).flat()
}

export async function loadAllChunks() {
  const { blocks, total } = await loadManifest()
  const chunks = await loadBlocks(Object.keys(blocks))
  if (chunks.length !== total) throw Error('RAG 总条数不符')
  return chunks
}

// 每词的全库 DF、两套分词器各自的模块位图。只排除一定得零分的块。
type Routes = Record<string, [number, number, number]>
const buckets = new Map<number, Promise<Routes>>()
export function bucketFor(word: string) {
  let hash = 0
  for (let i = 0; i < word.length; i++) hash = Math.imul(hash, 31) + word.charCodeAt(i)
  return hash & 31
}

export async function loadStats(words: string[]) {
  const { routeHashes } = await loadManifest()
  const groups = new Map<number, string[]>()
  for (const word of words) {
    const id = bucketFor(word)
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id)!.push(word)
  }
  const routes: Routes = Object.create(null)
  const df = new Map<string, number>()
  await Promise.all([...groups].map(async ([id, keys]) => {
    let task = buckets.get(id)
    if (!task) {
      task = schedule(async () => JSON.parse(await read('routes/' + id + '.json', routeHashes[id].slice(0, 10))) as Routes)
        .catch(error => { buckets.delete(id); throw error })
      buckets.set(id, task)
    }
    const entries = await task
    for (const key of keys) {
      if (!Object.hasOwn(entries, key)) continue
      routes[key] = entries[key]
      if (entries[key][0]) df.set(key, entries[key][0])
    }
  }))
  return { routes, df }
}

export async function loadMatching(words: string[], mode: 'local' | 'retrieval', routes?: Routes) {
  const { blocks } = await loadManifest()
  const table = routes ?? (await loadStats(words)).routes
  const ids = Object.keys(blocks)
  const masks = words.map(t => table[t]?.[mode === 'local' ? 1 : 2] ?? 0).filter(Boolean)
  if (!masks.length) return loadAllChunks()
  // 先取关键词交集；其余可能命中的邻块按距离扩展，最后按原始顺序拼接。
  const hits = ids.map((_, i) => masks.filter(mask => mask & (1 << i)).length)
  const best = hits.indexOf(Math.max(...hits))
  await loadBlock(ids[best])
  const candidates = ids.filter((_, i) => hits[i])
  const distance = (id: string) => Math.abs(ids.indexOf(id) - best)
  await Promise.all(candidates.sort((a, b) => distance(a) - distance(b)).map(loadBlock))
  return loadBlocks(candidates)
}

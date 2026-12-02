export type Chunk = { id: string, chapter: string, section: string, text: string, terms: string[] }
let pending: Promise<Chunk[]> | undefined
const weights = new WeakMap<Chunk, Map<string, number>>()
function tokens(s: string) {
  const out: string[] = []
  for (const word of s.normalize('NFKC').toLowerCase().match(/\p{Script=Han}+|[a-z0-9]+/gu) ?? []) {
    if (!/^\p{Script=Han}/u.test(word) || word.length === 1) out.push(word)
    else for (let i = 1; i < word.length; i++) out.push(word.slice(i - 1, i + 1))
  }
  return out
}
export function loadChunks(): Promise<Chunk[]> {
  return pending ??= fetch(import.meta.env.BASE_URL + 'rag/chunks.jsonl').then(async response => {
    if (!response.ok) throw Error('RAG HTTP ' + response.status)
    const chunks: Chunk[] = (await response.text()).split(/\r?\n/).filter(s => s.trim()).map(s => JSON.parse(s))
    for (const c of chunks) {
      const tf = new Map<string, number>()
      for (const [field, weight] of [[c.text, 1], [c.section, 2], [c.terms.join(' '), 3]] as const)
        for (const t of tokens(field)) tf.set(t, (tf.get(t) ?? 0) + weight)
      weights.set(c, tf)
    }
    return chunks
  }).catch(error => { pending = undefined; throw error })
}
export async function search(query: string, k = 6, chapter?: string): Promise<Chunk[]> {
  const words = tokens(query)
  if (!words.length || k <= 0) return []
  return (await loadChunks()).filter(c => !chapter || c.chapter === chapter)
    .map(c => ({ c, score: words.reduce((sum, t) => sum + (weights.get(c)?.get(t) ?? 0), 0) }))
    .filter(r => r.score > 0).sort((a, b) => b.score - a.score).slice(0, k).map(r => r.c)
}

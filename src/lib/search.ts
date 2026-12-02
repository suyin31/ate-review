import index from '../data/search-index.json'

type Index = typeof index
type Doc = Index['docs'][number]
// Some bundlers wrap JSON default exports in another `default` layer; unwrap defensively.
const source: Index = (index as any).docs ? index : (index as any).default
const sourceDocs: Doc[] = Array.isArray(source?.docs) ? source.docs : []

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const docs = sourceDocs.map(doc => {
  const title = norm(doc.title), tags = doc.tags.map(norm)
  return { doc, title, tags, body: norm(doc.text), phonetic: [norm(doc.pinyin), norm(doc.initials)],
    words: [...new Set([title, ...tags, ...doc.title.split(/[^a-z\d]+/i).map(norm)])].filter(Boolean) }
})
export type Result = Pick<Doc, 'id' | 'title' | 'block' | 'blockTitle' | 'question'> & { snippet: string, score: number }

function near(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return false
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1]
    for (let j = 0; j < b.length; j++) next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + Number(a[i] !== b[j])))
    if (Math.min(...next) > 2) return false
    row = next
  }
  return row[b.length] <= 2
}
function score(d: typeof docs[number], q: string) {
  if (d.title.startsWith(q)) return 100
  if (d.title.includes(q)) return 80
  if (d.tags.includes(q)) return 70
  if (d.tags.some(t => t.includes(q))) return 55
  if (d.phonetic.some(t => t.includes(q))) return 50
  if (d.body.includes(q)) return 30
  if (q.length >= 4 && d.words.some(t => near(q, t))) return 20
  return d.words.some(t => {
    let i = 0
    for (const ch of t) if (ch === q[i] && ++i === q.length) return true
    return false
  }) ? 10 : 0
}
function snippet(text: string, queries: string[]) {
  const body = norm(text)
  for (const q of queries) {
    const at = body.indexOf(q)
    if (at < 0) continue
    const offsets: number[] = []
    const chars = [...text]
    chars.forEach((ch, i) => { for (let n = norm(ch).length; n > 0; n--) offsets.push(i) })
    return chars.slice(Math.max(0, offsets[at] - 30), offsets[at + q.length - 1] + 31).join('')
  }
  return [...text].slice(0, 60).join('')
}
export function search(query: string, limit = 8): Result[] {
  if (!docs.length) return []
  const tokens = query.normalize('NFKC').trim().split(/\s+/).map(norm).filter(Boolean)
  if (!tokens.length) return []
  // Source documents are in numeric chapter order. Stable sorting preserves ties.
  return docs.map(d => ({ doc: d.doc, score: tokens.reduce((n, q) => n + score(d, q), 0) }))
    .filter(r => r.score > 0).sort((a, b) => b.score - a.score).slice(0, Math.max(0, limit))
    .map(({ doc: { id, title, block, blockTitle, question, text }, score }) =>
      ({ id, title, block, blockTitle, question, snippet: snippet(text, tokens), score }))
}

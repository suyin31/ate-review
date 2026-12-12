// 只拆分已经审定的快照，保留原行（包括换行符），不调用 build-rag。
import { bucketFor } from '../src/lib/ragStore.ts'
import { tokenize } from '../src/lib/localTutor.ts'
import { tokens } from '../src/lib/retrieval.ts'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const dir = join(root, 'public/rag')
const catalog = JSON.parse(readFileSync(join(root, 'src/data/blocks.json'), 'utf8'))
const source = readFileSync(join(dir, 'chunks.jsonl'), 'utf8')
const chapterToBlock = Object.fromEntries(catalog.flatMap(b => b.chapters.map(c => [c.id, b.id])))
const groups = new Map(catalog.map(b => [b.id, []]))
const lines = source.match(/[^\n]+\n?/g) ?? []
const ids = new Set()
for (const line of lines) {
  const { id, chapter } = JSON.parse(line)
  assert(id && !ids.has(id), '重复或无效分片 ' + id)
  ids.add(id)
  const block = chapterToBlock[chapter] ?? 'other'
  if (!groups.has(block)) groups.set(block, [])
  groups.get(block).push(line)
}
assert.equal([...groups.values()].flat().join(''), source, '分块后顺序与快照不同')
const sha = text => createHash('sha256').update(text).digest('hex')
const blocks = {}
for (const [id, rows] of groups) {
  const text = rows.join('')
  const file = id + '.jsonl'
  blocks[id] = { file, count: rows.length, bytes: Buffer.byteLength(text), sha256: sha(text) }
  writeFileSync(join(dir, file), text)
  console.log(id, rows.length, 'chunks,', blocks[id].bytes, 'bytes')
}
// 两条链分词不同，分别记录每个词出现在哪些块；DF 按文档去重。
const routes = Object.create(null)
for (const [i, rows] of [...groups.values()].entries()) {
  for (const row of rows) {
    const c = JSON.parse(row)
    const fields = [c.text, c.section, c.terms.join(' ')]
    for (const t of new Set(fields.flatMap(tokenize))) {
      const entry = routes[t] ??= [0, 0, 0]
      entry[0]++
      entry[1] |= 1 << i
    }
    for (const t of new Set(fields.flatMap(tokens))) {
      const entry = routes[t] ??= [0, 0, 0]
      entry[2] |= 1 << i
    }
  }
}
const buckets = Array.from({ length: 32 }, () => Object.create(null))
for (const [key, value] of Object.entries(routes)) buckets[bucketFor(key)][key] = value
mkdirSync(join(dir, 'routes'), { recursive: true })
const routeHashes = buckets.map((bucket, i) => {
  const data = JSON.stringify(bucket)
  writeFileSync(join(dir, 'routes', i + '.json'), data)
  return sha(data)
})
const total = Object.values(blocks).reduce((n, b) => n + b.count, 0)
assert.equal(total, ids.size)
const manifest = { generatedAt: new Date().toISOString(), total, sha256: sha(source), blocks, chapterToBlock, routeHashes }
writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log('RAG split OK:', total, 'chunks,', Buffer.byteLength(source), 'bytes')

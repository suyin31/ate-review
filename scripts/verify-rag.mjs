import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'

const root = new URL('../', import.meta.url)
const server = await createServer({ root: root.pathname, configFile: false, base: '/ate-review/',
  server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true } })
const requests = []
const original = globalThis.fetch
try {
  globalThis.fetch = async path => {
    assert.match(path, /^\/ate-review\/data\/search\/(manifest|shard-\d+)\.json$/)
    requests.push(path)
    return new Response(await readFile(new URL('public/' + path.slice('/ate-review/'.length), root)))
  }
  const { retrieve } = await server.ssrLoadModule('/src/lib/rag.ts')
  const question = '为什么采样电阻必须四线开尔文？'
  const hits = await retrieve(question)
  console.log(question)
  console.table(hits.map(({ sourceId, title, heading, score }) => ({ sourceId, title, heading, score })))
  assert.equal(hits.length, 5)
  assert.ok(hits.slice(0, 3).some(h => ['S01', 'S11'].includes(h.sourceId)))
  await retrieve(question)
  assert.equal(requests.length, 4)
  assert.equal(new Set(requests).size, 4)
} finally {
  globalThis.fetch = original
  await server.close()
}

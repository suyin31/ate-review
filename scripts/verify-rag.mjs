import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'

// 用真实 rag.ts 跑检索：fetch 改为读 public/data，打印每题 Top3，并断言相关资料进入前 3。
const root = new URL('../', import.meta.url)
const server = await createServer({ root: root.pathname, configFile: false, base: '/ate-review/',
  server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true } })
const requests = []
const original = globalThis.fetch
// expect：前 3 条里至少有一条的 sourceId 落在这些来源中，或 sourceId 含 match 关键字。
const cases = [
  { question: '为什么采样电阻必须四线开尔文？', expect: ['S01', 'S11'] },
  { question: 'TLV70233 的启动时间怎么测', expect: ['S08', 'S09', 'TI08'] },
  { question: '为什么 I2C 要上拉', expect: ['S17', 'S18', 'S20', 'S21'] },
  { question: 'V50 里哪个参数 Cpk 最低', expect: ['S30', 'TI14', 'C17'], match: 'V50' },
]
try {
  globalThis.fetch = async path => {
    assert.match(path, /^\/ate-review\/data\/search\/(manifest|shard-\d+|token-shards-\d+)\.json$/)
    requests.push(path)
    return new Response(await readFile(new URL('public/' + path.slice('/ate-review/'.length), root)))
  }
  const { retrieve } = await server.ssrLoadModule('/src/lib/rag.ts')
  for (const { question, expect, match } of cases) {
    let fullScan = false
    const hits = await retrieve(question, { onFullScan: () => { fullScan = true } })
    console.log('\n' + question + (fullScan ? '（倒排表未命中，已加载全部分片）' : ''))
    console.table(hits.slice(0, 3).map(({ id, sourceId, title, heading, score }) => ({ id, sourceId, title, heading, score: +score.toFixed(2) })))
    assert.equal(hits.length, 5, question + '：应返回 5 条')
    assert.ok(hits.every(h => h.score >= 0), question + '：不应有负分')
    assert.ok(hits.slice(0, 3).some(h => expect.includes(h.sourceId) || (match && h.sourceId.includes(match))), question + '：前 3 未命中 ' + expect.join('/'))
  }
  // 分片与倒排表都只请求一次（缓存生效）。
  const before = requests.length
  await retrieve(cases[0].question)
  assert.equal(requests.length, before)
  assert.equal(new Set(requests).size, requests.length)
  console.log('\n共请求 ' + requests.length + ' 个文件，无重复')
} finally {
  globalThis.fetch = original
  await server.close()
}

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'

// 用真实 rag.ts 跑检索：fetch 改为读 public/data，打印每题 Top3，并断言相关资料进入前 3。
const root = new URL('../', import.meta.url)
const server = await createServer({ root: root.pathname, configFile: false, base: '/ate-review/',
  server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true } })
const requests = []
const original = globalThis.fetch
// 题目必须命中列出的相关来源。标记 v2 的题目还必须命中相关的本站正文。
const cases = [
  { question: '为什么采样电阻必须四线开尔文？', expect: ['a-meter', 'a-parts', 'a-chain', 'a-terms', 'b2-t861-os'] },
  { question: 'TLV70233 的启动时间怎么测', expect: ['b2-tests', 'b2-t861-startup', 'TI08'] },
  { question: 'LDO 输出电压、压差与调整率怎么测？', expect: ['b2-tests', 'b2-t861-os', 'b2-8200-migrate', 'a-meter'], v2: true },
  { question: 'UVLO 软扫怎么找开通和关断阈值？', expect: ['b2-8200-uvlo', 'b2-t861-uvlo', 'b2-tests'], v2: true },
  { question: '为什么 I2C 要上拉', expect: ['b3-chip-i2c', 'b3-chip-open-drain', 'D16', 'D17'] },
  { question: 'I2C 开漏输出的上拉电阻怎么影响边沿？', expect: ['b3-chip-i2c', 'b3-chip-open-drain', 'b3-8200-board', 'a-parts'], v2: true },
  { question: '1-Wire 复位与应答时隙怎么测？', expect: ['b3-chip-1wire'], v2: true },
  { question: '74LS138 真值表如何判断输出？', expect: ['b4-chip-truth', 'b4-plan-vectors'], v2: true },
  { question: 'V50 里哪个参数 Cpk 最低？', expect: ['b5-cpk'], v2: true },
]
try {
  globalThis.fetch = async path => {
    assert.match(path, /^\/ate-review\/data\/search\/(manifest|shard-\d+|token-shards-\d+)\.json$/)
    requests.push(path)
    return new Response(await readFile(new URL('public/' + path.slice('/ate-review/'.length), root)))
  }
  const { retrieve } = await server.ssrLoadModule('/src/lib/rag.ts')
  for (const { question, expect, v2 } of cases) {
    let fullScan = false
    const hits = await retrieve(question, { onFullScan: () => { fullScan = true } })
    console.log('\n' + question + (fullScan ? '（倒排表未命中，已加载全部分片）' : ''))
    console.table(hits.slice(0, 3).map(({ id, sourceType, sourceId, title, heading, score }) => ({ id, sourceType, sourceId, title, heading, score: +score.toFixed(2) })))
    assert.equal(hits.length, 5, question + '：应返回 5 条')
    assert.ok(hits.every(h => h.score >= 0), question + '：不应有负分')
    assert.ok(hits.slice(0, 3).some(h => expect.includes(h.sourceId) && (!v2 || h.sourceType === 'v2')), question + '：前 3 未命中 ' + expect.join('/'))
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

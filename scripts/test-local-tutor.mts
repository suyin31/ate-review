// 本地秒答引擎回归测试。
// 用法：node scripts/build-tutor-sources.mjs && node --experimental-strip-types scripts/test-local-tutor.mts
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { answerLocal, setTutorLoader, type LocalAnswer } from '../src/lib/localTutor.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pub = join(root, 'public')
setTutorLoader(async path => {
  if (path !== 'rag/chunks.jsonl') return readFileSync(join(pub, path), 'utf8')
  const manifest = JSON.parse(readFileSync(join(pub, 'rag/manifest.json'), 'utf8'))
  return Object.keys(manifest.blocks).map(id => readFileSync(join(pub, 'rag', manifest.blocks[id].file), 'utf8')).join('')
})

const cases: [string, string[]][] = [
  ['LDO 压差怎么测', ['2.3']],
  ['为什么总线必须开漏', ['3.4']],
  ['74LS138 怎么测', ['4.3', '4.4']],
  ['I2C 从机地址怎么设', ['3.2']],
  ['静态电流怎么测', ['2.3', '2.5', '2.7']],
  ['Kelvin 四线为什么要四根线', ['1.4']],
  ['Cpk 怎么算', ['5.4']],
  ['开路短路怎么判', ['2.7', '1.7', '1.9']],
  ['推挽和开漏的区别', ['3.4']],
  ['Bin 和良率是什么关系', ['5.2']],
  ['GX100 温度怎么读', ['3.1', '3.5']],
  ['继电器建立时间怎么测', ['2.11']],
  ['复测怎么做', ['2.8', '1.8']],
  ['测试程序长什么样', ['1.6']],
]
const unrelated = ['今天天气怎么样', '帮我写一首诗', '北京到上海多远']

// 包含性校验：去掉空白和标点后，答案文本必须是该章 sources json 原文的子串
const flat = (s: string) => s.normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu, '')
const sourceText = new Map<string, string>()
const textOf = (id: string) => {
  if (!sourceText.has(id)) {
    const j = JSON.parse(readFileSync(join(root, 'src/data/sources', `${id}.json`), 'utf8'))
    const all: string[] = [j.oneLine, ...j.facts.map((f: { text: string }) => f.text), ...j.pitfalls,
      ...j.numbers.flatMap((n: { label: string; value: string; note?: string }) => [n.label, n.value, n.note ?? '']),
      ...j.tables.flatMap((t: { caption: string; columns: string[]; rows: string[][] }) => [t.caption, ...t.columns, ...t.rows.flat()]),
      ...j.code.map((c: { text: string }) => c.text)]
    sourceText.set(id, all.map(flat).join('\u0000'))
  }
  return sourceText.get(id)!
}
function verify(a: LocalAnswer): string[] {
  const id = a.sources[0]?.id
  if (!id) return ['缺少主来源']
  const hay = textOf(id)
  const bad: string[] = []
  // 测试流程表拼出的句子：「短名：施加 …，读 …，判 …。」/「施加 … · 读 … · 判 …；否则 → …」，
  // 去掉模板字样后逐段校验（单元格内部的逗号也在原文里，按逗号拆开仍是原文子串）
  const pieces = (s: string) => s.split(/ · |；|：|，|。|否则 →/).map(p => p.trim().replace(/^(施加|读|判|后果) /, '')).filter(Boolean)
  const row = /^[^：]{1,16}：施加 /
  for (const s of [a.conclusion, ...a.points, ...a.pitfalls]) {
    if (hay.includes(flat(s))) continue
    if (s === a.conclusion && row.test(s)) {
      for (const p of pieces(s.slice(s.indexOf('：') + 1))) if (!hay.includes(flat(p))) bad.push(`[结论] ${p}`)
    } else bad.push(s)
  }
  for (const st of a.steps) for (const piece of pieces(st.detail))
    if (piece && !hay.includes(flat(piece))) bad.push(`[${st.label}] ${piece}`)
  for (const n of a.numbers) if (!hay.includes(flat(n.value))) bad.push(`[${n.label}] ${n.value}`)
  return bad
}

const cut = (s: string, n = 40) => ([...s].length > n ? [...s].slice(0, n).join('') + '…' : s)
let hits = 0, failed = false

// 预热：首次调用加载 chunks / 建索引
const t0 = performance.now()
await answerLocal('预热一下 LDO')
const loadMs = performance.now() - t0

const times: number[] = []
for (const [q, expect] of cases) {
  const t = performance.now()
  const a = await answerLocal(q)
  times.push(performance.now() - t)
  const top = a.sources[0]?.id ?? '-'
  const ok = a.kind === 'answer' && expect.includes(top)
  if (ok) hits++
  const bad = a.kind === 'answer' ? verify(a) : []
  if (bad.length) failed = true
  console.log(`${ok ? '✓' : '✗'} ${q}  →  top1 ${top}（${a.sources[0]?.score ?? 0}，期望 ${expect.join('/')}）`
    + `  others ${a.sources.slice(1).map(s => `${s.id}:${s.score}`).join(' ') || '-'}`)
  console.log(`    结论：${cut(a.conclusion)}`)
  console.log(`    要点 ${a.points.length} · 步骤 ${a.steps.length} · 参数 ${a.numbers.length} · 易错 ${a.pitfalls.length} · 代码 ${a.code ? 1 : 0} · 术语 ${a.terms.map(t => t.term).join('/') || '-'} · 原文 ${a.excerpts.length} · 接着看 ${a.related.map(r => r.id).join('/') || '-'}`)
  for (const s of a.steps) console.log(`    [${s.label}] ${cut(s.detail, 60)}`)
  if (bad.length) console.log(`    ✗ 原文校验失败：${bad.map(s => cut(s)).join(' | ')}`)
}

let emptyOk = 0
for (const q of unrelated) {
  const a = await answerLocal(q)
  const ok = a.kind === 'empty' && a.suggestions.length >= 3 && a.suggestions.length <= 4
  if (ok) emptyOk++
  else failed = true
  console.log(`${ok ? '✓' : '✗'} [无关] ${q}  →  ${a.kind}${a.kind === 'answer' ? ` top1 ${a.sources[0].id}（${a.sources[0].score}）` : ''}`)
}
for (const q of ['', '测']) {
  const a = await answerLocal(q)
  if (a.kind !== 'empty') failed = true
  console.log(`${a.kind === 'empty' ? '✓' : '✗'} [过短] "${q}"  →  ${a.kind}`)
}
// 空结果给出的建议必须本身能答上
for (const s of (await answerLocal('今天天气怎么样')).suggestions) {
  const a = await answerLocal(s)
  if (a.kind !== 'answer') failed = true
  console.log(`${a.kind === 'answer' ? '✓' : '✗'} [建议] ${s}  →  ${a.kind} ${a.sources[0]?.id ?? ''}`)
}
// 当前章节加成不能压过明确点名的其它章
const ctxA = await answerLocal('LDO 压差怎么测', { chapter: '5.4' })
if (ctxA.sources[0]?.id !== '2.3') failed = true
console.log(`${ctxA.sources[0]?.id === '2.3' ? '✓' : '✗'} [ctx 5.4] LDO 压差怎么测  →  ${ctxA.sources[0]?.id}`)

const avg = times.reduce((a, b) => a + b, 0) / times.length
console.log(`\n命中率 ${hits}/${cases.length}，无关问题判空 ${emptyOk}/${unrelated.length}`)
console.log(`首次加载 ${loadMs.toFixed(1)} ms；加载后单次 answerLocal 平均 ${avg.toFixed(2)} ms（最大 ${Math.max(...times).toFixed(2)} ms）`)
if (hits < 13 || emptyOk < unrelated.length || failed) {
  console.log('FAIL')
  process.exit(1)
}
console.log('PASS')

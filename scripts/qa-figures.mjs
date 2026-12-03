// 校验 src/data/figures/*.json 与 src/data/quiz/*.json 对正文 src/data/chapters/*.md 的一致性。
// 用法：node scripts/qa-figures.mjs（无依赖）。全部通过打印 FIGURES OK，否则列出 ✗ 明细并 exit 1。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = join(root, 'src/data')
const figDir = join(dataDir, 'figures')
const quizDir = join(dataDir, 'quiz')
const mdDir = join(dataDir, 'chapters')

const MAX_NODES = 12
const BIGRAM_MIN = 0.6
const WHY_MAX = 160
const DEF_MAX = 60
const TERM_MAX = 20

// 图里不属于“显示文字”的结构字段：id / 类型 / 位置 / 样式 / 引用别的 id。
// caption 与 aria 单独检查非空，不做正文匹配。
const SKIP_KEYS = new Set([
  'id', 'type', 'anchor', 'caption', 'aria', 'accent', 'style', 'kind', 'key',
  'noteSide', 'from', 'at', 'riseAt', 'settleAt', 'pos', 'cba',
  // 引用别的节点 id，不是显示文字。
  'parent', 'root',
])

const fails = []
const fail = (where, msg) => fails.push(`✗ ${where}: ${msg}`)

const len = (s) => [...s].length
// 标准化：去空白、行内反引号、圈号（①–⑳），并沿用原有的去 '·' 与 '/'。
const norm = (s) => s.replace(/[·/\s`\u2460-\u2473]/g, '')
// label 含 '·' 或 '→' 时按其拆成片段，逐段比对。
const splitLabel = (s) => (/[·→]/.test(s) ? s.split(/[·→]/) : [s]).map(norm).filter(Boolean)

const mdCache = new Map()
/** 读章节 md：返回原文行（找 h2 用）与归一化的整个 md 原文（含 front-matter 与标题行，找文字用）。 */
function loadMd(id) {
  if (mdCache.has(id)) return mdCache.get(id)
  const file = join(mdDir, `${id}.md`)
  let v = null
  if (existsSync(file)) {
    const raw = readFileSync(file, 'utf8')
    v = { h2: new Set(raw.split('\n').filter((l) => l.startsWith('## ')).map((l) => l.trimEnd())), text: norm(raw) }
  }
  mdCache.set(id, v)
  return v
}

function readJson(file, where) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (e) {
    fail(where, `JSON 解析失败：${e.message}`)
    return null
  }
}

const listJson = (dir) => (existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.json')).sort() : [])

/** 递归收集显示文字：[路径, 字符串]。 */
function collectStrings(v, path, out) {
  if (typeof v === 'string') out.push([path, v])
  else if (Array.isArray(v)) v.forEach((x, i) => collectStrings(x, `${path}[${i}]`, out))
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) if (!SKIP_KEYS.has(k)) collectStrings(x, path ? `${path}.${k}` : k, out)
  }
  return out
}

/** 整串子串命中返回 1；否则返回 2 字切片覆盖率。 */
function coverage(s, text) {
  if (text.includes(s)) return 1
  const chars = [...s]
  if (chars.length < 2) return 0
  let hit = 0
  for (let i = 0; i < chars.length - 1; i++) if (text.includes(chars[i] + chars[i + 1])) hit++
  return hit / (chars.length - 1)
}

/** 图元里的节点数：框图模块、流程步骤、链路节点加支路节点；逻辑图只有一个译码体；分布图按系列计。 */
function nodeCount(f) {
  const n = (k) => (Array.isArray(f[k]) ? f[k].length : 0)
  let c = n('modules') + n('steps') + n('links') + n('series')
  if (f.branch && typeof f.branch === 'object' && !Array.isArray(f.branch)) {
    c += Array.isArray(f.branch.nodes) ? f.branch.nodes.length : 0
    if (typeof f.branch.tail === 'string' && f.branch.tail) c += 1
  }
  if (typeof f.body === 'string' && f.body) c += 1
  return c
}

// ---------- 图 ----------
let figCount = 0
let figStrings = 0
for (const name of listJson(figDir)) {
  const id = name.replace(/\.json$/, '')
  const where = `figures/${name}`
  const file = readJson(join(figDir, name), where)
  if (!file) continue
  figCount++
  if (file.chapterId !== id) fail(where, `chapterId "${file.chapterId}" 与文件名不一致`)
  const f = file.figure
  if (!f || typeof f !== 'object') { fail(where, '缺少 figure'); continue }
  const md = loadMd(id)
  if (!md) { fail(where, `对应章节 chapters/${id}.md 不存在`); continue }

  const h2 = f.anchor?.h2
  if (typeof h2 !== 'string' || !h2.trim()) fail(where, 'anchor.h2 为空')
  else if (!md.h2.has(`## ${h2}`)) fail(where, `md 里找不到 "## ${h2}"`)
  if (f.anchor && !['before', 'after'].includes(f.anchor.pos)) fail(where, `anchor.pos 非 before/after："${f.anchor.pos}"`)
  for (const k of ['caption', 'aria']) if (typeof f[k] !== 'string' || !f[k].trim()) fail(where, `${k} 为空`)

  for (const [path, s] of collectStrings(f, '', [])) {
    const parts = splitLabel(s)
    if (!parts.length) continue
    figStrings++
    for (const t of parts) {
      const c = coverage(t, md.text)
      if (c === 1) continue
      if (c >= BIGRAM_MIN) continue
      const seg = parts.length > 1 ? ` 片段 "${t}"` : ''
      fail(where, `${path} "${s}"${seg} 正文无整串匹配，2 字切片覆盖 ${(c * 100).toFixed(0)}% < ${BIGRAM_MIN * 100}%`)
    }
  }

  const nodes = nodeCount(f)
  if (nodes > MAX_NODES) fail(where, `模块/节点数 ${nodes} > ${MAX_NODES}`)
}

// ---------- 题与卡 ----------
let qCount = 0
let cardCount = 0
const seenIds = new Map()
const checkId = (itemId, where) => {
  if (typeof itemId !== 'string' || !itemId) { fail(where, 'id 为空'); return }
  if (seenIds.has(itemId)) fail(where, `id "${itemId}" 重复（已在 ${seenIds.get(itemId)}）`)
  else seenIds.set(itemId, where)
}

for (const name of listJson(quizDir)) {
  const id = name.replace(/\.json$/, '')
  const where = `quiz/${name}`
  const file = readJson(join(quizDir, name), where)
  if (!file) continue
  if (file.chapterId !== id) fail(where, `chapterId "${file.chapterId}" 与文件名不一致`)
  const md = loadMd(id)
  if (!md) fail(where, `对应章节 chapters/${id}.md 不存在`)

  const qs = Array.isArray(file.questions) ? file.questions : []
  const cards = Array.isArray(file.cards) ? file.cards : []
  if (qs.length < 4 || qs.length > 5) fail(where, `questions ${qs.length} 条，应为 4–5 条`)
  if (cards.length < 3 || cards.length > 4) fail(where, `cards ${cards.length} 条，应为 3–4 条`)

  qs.forEach((q, i) => {
    qCount++
    const w = `${where} questions[${i}]${q?.id ? ` ${q.id}` : ''}`
    checkId(q?.id, w)
    if (typeof q?.stem !== 'string' || !q.stem.trim()) fail(w, 'stem 为空')
    const opts = Array.isArray(q?.options) ? q.options : []
    if (opts.length !== 4) fail(w, `options ${opts.length} 个，应为 4 个`)
    opts.forEach((o, j) => { if (typeof o !== 'string' || !o.trim()) fail(w, `options[${j}] 为空`) })
    if (!Number.isInteger(q?.answer) || q.answer < 0 || q.answer >= opts.length) fail(w, `answer ${JSON.stringify(q?.answer)} 越界（options 共 ${opts.length} 个）`)
    if (typeof q?.why !== 'string' || !q.why.trim()) fail(w, 'why 为空')
    else if (len(q.why) > WHY_MAX) fail(w, `why ${len(q.why)} 字 > ${WHY_MAX}`)
    if (q?.anchor != null && md) {
      const a = String(q.anchor).trim()
      const line = a.startsWith('## ') ? a : `## ${a}`
      if (!md.h2.has(line)) fail(w, `anchor "${q.anchor}" 在 md 里找不到`)
    }
  })

  cards.forEach((c, i) => {
    cardCount++
    const w = `${where} cards[${i}]${c?.id ? ` ${c.id}` : ''}`
    checkId(c?.id, w)
    if (typeof c?.term !== 'string' || !c.term.trim()) fail(w, 'term 为空')
    else if (len(c.term) > TERM_MAX) fail(w, `term ${len(c.term)} 字 > ${TERM_MAX}`)
    if (typeof c?.def !== 'string' || !c.def.trim()) fail(w, 'def 为空')
    else if (len(c.def) > DEF_MAX) fail(w, `def ${len(c.def)} 字 > ${DEF_MAX}`)
  })
}

const stats = `${figCount} 图（${figStrings} 条图内文字）· ${qCount} 题 · ${cardCount} 卡`
if (fails.length) {
  console.log(fails.join('\n'))
  console.log(`\nFIGURES FAIL：${fails.length} 项 · ${stats}`)
  process.exit(1)
}
console.log(`FIGURES OK · ${stats}`)

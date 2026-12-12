// 本地秒答引擎：检索 → 组装。只读站内资料，不调用任何外部 API，所有文字取自资料原文。
import { blocksForChapter, loadBlocks, loadManifest, loadMatching, loadStats } from './ragStore.ts'
import blocksJson from '../data/blocks.json' with { type: 'json' }
import termsJson from '../data/terms.json' with { type: 'json' }
import { buildSynonymGroups, ENTITIES } from './tutorLexicon.ts'

export type TutorSource = { id: string; num: string; title: string; section: string; score: number }
export type TutorTerm = { term: string; en?: string; def: string; chapter: string }
export type TutorStep = { label: string; detail: string }
export type LocalAnswer = {
  kind: 'answer' | 'empty'
  conclusion: string
  points: string[]
  steps: TutorStep[]
  numbers: { label: string; value: string; note?: string }[]
  pitfalls: string[]
  code?: { lang: string; caption: string; text: string }
  terms: TutorTerm[]
  sources: TutorSource[]
  excerpts: { section: string; text: string; chapter: string }[]
  related: { id: string; num: string; title: string }[]
  suggestions: string[]
}

type Chunk = { id: string; chapter: string; section: string; text: string; terms: string[] }
type ChapterSource = {
  id: string; title: string; oneLine: string
  facts: { text: string; source?: string }[]
  numbers: { label: string; value: string; note?: string; source?: string }[]
  tables: { caption: string; columns: string[]; rows: string[][] }[]
  code: { lang: string; caption: string; text: string; source?: string }[]
  pitfalls: string[]
}
type Term = { term: string; en?: string; zh?: string; def: string; chapter: string; aliases?: string[] }

/** 数据加载层。浏览器默认走 fetch(BASE_URL + path)；Node 测试可用 setTutorLoader 注入 fs 读取。 */
export type TutorLoader = (path: string) => Promise<string>
let loader: TutorLoader = async path => {
  const response = await fetch(import.meta.env.BASE_URL + path)
  if (!response.ok) throw Error(`tutor HTTP ${response.status}: ${path}`)
  return response.text()
}
export function setTutorLoader(next: TutorLoader) {
  loader = next
  injected = true
  injectedIndex = undefined
  sourceCache.clear()
}

// ---------- 分词 ----------

const STOP = ['为什么', '是什么', '能不能', '怎么', '怎样', '如何', '为何', '什么', '哪些', '哪个', '一下', '请问', '可以', '需要', '应该', '一般', '通常', '的', '了', '吗', '呢', '啊']
const WORD = /\p{Script=Han}+|[\p{Script=Latin}\p{Script=Greek}0-9]+(?:[.\-+/&][\p{Script=Latin}\p{Script=Greek}0-9]+)*/gu

const norm = (s: string) => s.normalize('NFKC').toLowerCase()
function stripStop(s: string) {
  for (const w of STOP) s = s.split(w).join(' ')
  return s
}
/** 中文二字组；英文/数字整词（74ls138、gx1831、2.8 整串保留，带连字符的再拆出子词）。 */
function tokenize(raw: string): string[] {
  const out: string[] = []
  for (const [w] of stripStop(norm(raw)).matchAll(WORD)) {
    if (/^\p{Script=Han}/u.test(w)) {
      for (let i = 1; i < w.length; i++) out.push(w.slice(i - 1, i + 1))
      continue
    }
    out.push(w)
    if (/[.\-+/&]/.test(w) && !/^\d+(?:\.\d+)+$/.test(w))
      for (const part of w.split(/[.\-+/&]/)) if (part.length >= 2) out.push(part)
  }
  return out
}
/** 去停用词、去空白标点后的紧凑串，用于短语加成。 */
const compact = (s: string) => stripStop(norm(s)).replace(/[^\p{Script=Han}\p{Script=Latin}\p{Script=Greek}0-9]/gu, '')
const hanRuns = (s: string) => stripStop(norm(s)).match(/\p{Script=Han}+/gu) ?? []

/** 别名是否出现在查询里：含中文按子串；纯英文/数字按词边界。 */
function aliasHit(query: string, alias: string) {
  const a = norm(alias).trim()
  if (!a) return false
  if (/\p{Script=Han}/u.test(a)) return norm(query).replace(/\s+/g, '').includes(a.replace(/\s+/g, ''))
  const esc = a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '[\\s\\-_]*')
  return new RegExp(`(^|[^\\p{Script=Latin}0-9])${esc}($|[^\\p{Script=Latin}0-9])`, 'u').test(norm(query))
}

// ---------- 索引 ----------

const FIELD = { text: 1.0, section: 2.2, terms: 2.5 }
const EXPAND_WEIGHT = 0.55
const EMPTY_THRESHOLD = 9
const TERMS = termsJson as Term[]
const GROUPS = buildSynonymGroups(TERMS)
const CHAPTERS = blocksJson.flatMap(b => b.chapters.map(c => ({
  id: c.id, num: c.num, title: c.title, question: c.question, keywords: (c.keywords ?? []) as string[], block: b.id,
  titleTokens: new Set(tokenize(c.title)), questionTokens: new Set(tokenize(c.question)),
})))
const CHAPTER_BY_ID = new Map(CHAPTERS.map(c => [c.id, c]))
const ENTITY_RULES = ENTITIES.map(e => ({
  ...e,
  chapters: new Set(CHAPTERS.filter(c => e.aliases.some(a => aliasHit(c.title, a))).map(c => c.id)),
}))

type Indexed = { chunk: Chunk; weights: Map<string, number>; section: string }
type Index = { chunks: Indexed[]; idf: Map<string, number>; n: number }
let injected = false
let injectedIndex: Promise<Index> | undefined
const indexedChunks = new WeakMap<Chunk, Indexed>()
const sourceCache = new Map<string, Promise<ChapterSource | null>>()

// 构建分块时复用同一个分词器，避免全局文档频率与浏览器发生偏差。
export { tokenize }

function buildIndex(chunks: Chunk[], global?: { total: number; df: Map<string, number> }): Index {
    const df = global?.df ?? new Map<string, number>()
    const indexed = chunks.map(chunk => {
      const cached = indexedChunks.get(chunk)
      if (cached) return cached
      const counts = new Map<string, { text: number; section: number; terms: number }>()
      const add = (field: keyof typeof FIELD, s: string) => {
        for (const t of tokenize(s)) {
          const c = counts.get(t) ?? { text: 0, section: 0, terms: 0 }
          c[field]++
          counts.set(t, c)
        }
      }
      add('text', chunk.text)
      add('section', chunk.section)
      add('terms', chunk.terms.join(' '))
      const weights = new Map<string, number>()
      const sat = (n: number) => (n > 0 ? 1 + Math.log(n) : 0)
      for (const [t, c] of counts) {
        if (!global) df.set(t, (df.get(t) ?? 0) + 1)
        weights.set(t, FIELD.text * sat(c.text) + FIELD.section * sat(c.section) + FIELD.terms * sat(c.terms))
      }
      const item = { chunk, weights, section: compact(chunk.section) }
      indexedChunks.set(chunk, item)
      return item
    })
    const n = global?.total ?? indexed.length
    const idf = new Map<string, number>()
    for (const [t, d] of df) idf.set(t, Math.log(1 + n / d))
    return { chunks: indexed, idf, n }
}

async function loadIndex(q: Query, chapter?: string): Promise<Index> {
  // 文件系统注入保留全库基准，浏览器只读清单和分块。
  if (injected) {
    return injectedIndex ??= loader('rag/chunks.jsonl').then(text =>
      buildIndex(text.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)))
    ).catch(error => { injectedIndex = undefined; throw error })
  }
  const { total } = await loadManifest()
  const words = [...q.tokens.keys()]
  // 关键词可能以去掉空白或连字符的形式命中，补齐 meanIdf 所需的词。
  const extra = CHAPTERS.flatMap(c => c.keywords).filter(k => aliasHit(q.raw, k)).flatMap(tokenize)
  const stats = await loadStats([...words, ...extra])
  const chunks = chapter
    ? await loadBlocks(await blocksForChapter(chapter))
    : await loadMatching(words, 'local', stats.routes)
  return buildIndex(chunks, { total, df: stats.df })
}

function loadSource(id: string): Promise<ChapterSource | null> {
  let p = sourceCache.get(id)
  if (!p) {
    p = loader(`tutor/src/${id}.json`).then(t => JSON.parse(t) as ChapterSource)
      .catch(() => { sourceCache.delete(id); return null })
    sourceCache.set(id, p)
  }
  return p
}

// ---------- 检索 ----------

/** tokens：原词权重 1、同义词扩展权重 EXPAND_WEIGHT（组装阶段算重合度用）；
 *  expansions：每个命中的同义词组 → 各别名里原查询没有的 token（检索打分时整组只算一个词）。 */
type Query = { raw: string; tokens: Map<string, number>; groups: string[][]; expansions: { aliases: string[]; tokens: string[][] }[] }

/** 命中的同义词组里有共同别名的合并成一个概念（术语表常与手写组重复，如 Dropout 出现在三组里），检索时每个概念只计一次。 */
function mergeGroups(groups: string[][]): string[][] {
  const merged: { keys: Set<string>; aliases: string[] }[] = []
  for (const g of groups) {
    const keys = new Set(g.map(a => compact(a)))
    const into = merged.filter(m => [...keys].some(k => m.keys.has(k)))
    const target = { keys, aliases: [...g] }
    for (const m of into) {
      for (const k of m.keys) target.keys.add(k)
      target.aliases.push(...m.aliases)
      merged.splice(merged.indexOf(m), 1)
    }
    merged.push(target)
  }
  return merged.map(m => [...new Set(m.aliases)])
}

function parseQuery(raw: string): Query {
  const tokens = new Map<string, number>()
  for (const t of tokenize(raw)) tokens.set(t, 1)
  const groups = GROUPS.filter(g => g.some(a => aliasHit(raw, a)))
  const original = new Set(tokens.keys())
  const expansions = mergeGroups(groups).map(g => ({
    aliases: g,
    tokens: g.map(a => [...new Set(tokenize(a))].filter(t => !original.has(t))).filter(ts => ts.length),
  }))
  for (const g of groups)
    for (const alias of g)
      for (const t of tokenize(alias))
        if (!tokens.has(t)) tokens.set(t, EXPAND_WEIGHT)
  return { raw, tokens, groups, expansions }
}

type Hit = { item: Indexed; score: number }
type ChapterHit = { id: string; score: number; hits: Hit[] }

/** 文本命中的查询词 IDF 之和：原词 token 各计其 IDF；同义词组若在文本里出现、且该组的 token 还没被原词算过，
 *  整组只算一个词，取文本里出现的别名中 token 平均 IDF 最高者。稀有词命中标题/问题比泛泛词命中更有分量。 */
function queryIdf(q: Query, idf: Map<string, number>, text: string, textTokens: Set<string>, skip: Broad) {
  const counted = new Set<string>()
  let s = 0
  for (const [t, w] of q.tokens) if (w === 1 && !skip.tokens.has(t) && textTokens.has(t)) { counted.add(t); s += idf.get(t) ?? 0 }
  for (const g of q.groups) {
    if (skip.group(g) || !g.some(a => aliasHit(text, a))) continue
    if (g.some(a => tokenize(a).some(t => counted.has(t)))) continue
    s += Math.max(0, ...g.filter(a => aliasHit(text, a)).map(a => meanIdf(idf, a)))
    for (const a of g) for (const t of tokenize(a)) counted.add(t)
  }
  // 同义词扩展只在文本里出现了部分 token（如问题里有「换位」、查询经「复测」扩展到「换位复测」）：整组按其中 IDF 最高的 token 计一次，乘扩展权重
  for (const g of q.expansions) {
    if (skip.group(g.aliases) || g.tokens.flat().some(t => counted.has(t))) continue
    const best = Math.max(0, ...g.tokens.flat().filter(t => textTokens.has(t)).map(t => idf.get(t) ?? 0))
    s += EXPAND_WEIGHT * best
  }
  return s
}
/** 一个词（关键词/别名）的 IDF：其 token 的平均 IDF，多字词不因拆成多个二字组而被放大。 */
function meanIdf(idf: Map<string, number>, word: string) {
  const ts = [...new Set(tokenize(word))]
  return ts.length ? ts.reduce((a, t) => a + (idf.get(t) ?? 0), 0) / ts.length : 0
}
/** 命中关键词的 IDF：查询直接写出该词时取其自身 IDF；经同义词组命中时取查询里实际写出的别名的 IDF
 *  （如「良率」命中关键词 Yield：Yield 在资料里几乎不出现，按它算 IDF 会是 0）。 */
function keywordIdf(q: Query, idf: Map<string, number>, keyword: string) {
  if (aliasHit(q.raw, keyword)) return meanIdf(idf, keyword)
  const k = compact(keyword)
  const typed = q.groups.filter(g => g.some(a => compact(a) === k)).flat().filter(a => aliasHit(q.raw, a))
  return Math.max(0, ...typed.map(a => meanIdf(idf, a)))
}
/** 章节关键词是否被查询（原词或同义词扩展）命中。 */
function keywordHit(q: Query, keyword: string, skip: Broad) {
  const k = compact(keyword)
  if (skip.keys.has(k)) return false
  const groups = q.groups.filter(g => g.some(a => compact(a) === k))
  if (groups.some(g => skip.group(g))) return false
  return aliasHit(q.raw, keyword) || groups.length > 0
}
/** 宽实体（LDO、I2C、总线…）在整块里到处出现，对块内选章没有区分度：检索时降权，章节级标题/关键词/问题加成不计。 */
type Broad = { tokens: Set<string>; keys: Set<string>; group: (aliases: string[]) => boolean }
const BROAD_WEIGHT = 0.4

const BONUS = {
  sectionExact: 28, sectionFull: 10, sectionWindow: 6,
  narrowChunk: 7, narrowChapter: 3, broadChapter: 1.5,
  // 章节级加成按命中词的 IDF 之和加权：min(max, rate × ΣIDF)
  titleRate: 3.2, titleMax: 26, keywordRate: 3.0, keywordMax: 14, questionRate: 2.0, questionMax: 8,
  howSection: 8,
  ctx: 1.2,
}
/** 问「怎么测/怎么判」时，小节标题本身讲测法的 chunk 更对题（「压差怎么测」胜过「临界压差怎样随负载变化」）。 */
const HOW_QUERY = /怎么测|如何测|怎样测|怎么判|如何判|怎么做|如何做|怎样做|步骤|流程/
// 「测试」是名词性泛称（「测试对象」「测试方案」），不算讲测法
const HOW_SECTION = /测(?!试)|判|读|步骤|流程/

function rank(idx: Index, q: Query, ctxChapter?: string): { chapters: ChapterHit[]; hits: Hit[] } {
  const full = compact(q.raw)
  const windows = new Set<string>()
  for (const run of hanRuns(q.raw))
    for (let len = 3; len <= run.length; len++)
      for (let i = 0; i + len <= run.length; i++) windows.add(run.slice(i, i + len))
  const entities = ENTITY_RULES.filter(e => e.aliases.some(a => aliasHit(q.raw, a)))
  const narrow = entities.filter(e => e.narrow)
  const narrowBlocks = new Set(narrow.map(e => e.block))
  const narrowChapters = new Set(narrow.flatMap(e => [...e.chapters]))
  const broadBlocks = new Set(entities.filter(e => !e.narrow).map(e => e.block))
  const broadKeys = new Set(entities.filter(e => !e.narrow).flatMap(e => e.aliases.map(compact)))
  const broad: Broad = {
    keys: broadKeys,
    // 只降权查询里实际写出的那个实体词（如 LDO），别名拆出的「压差」等不受影响
    tokens: new Set(entities.filter(e => !e.narrow).flatMap(e => e.aliases.filter(a => aliasHit(q.raw, a)).flatMap(a => tokenize(a)))),
    group: aliases => aliases.some(a => broadKeys.has(compact(a))),
  }
  // 去掉被点名的实体后的查询核心，例如「LDO 压差怎么测」→「压差测」，用于和小节标题做完全一致比较
  let core = full
  for (const e of entities) for (const a of e.aliases) core = core.split(compact(a)).join('')

  const howQuery = HOW_QUERY.test(q.raw)
  // 判断小节是否讲测法时先去掉查询词本身：「复测怎么做」里「换位复测分离波动」的「测」来自查询词「复测」，不说明小节在讲做法
  const asked = hanRuns(q.raw).filter(r => r.length >= 2)
  const howText = (section: string) => asked.reduce((s, r) => s.split(r).join(' '), norm(section))
  const hits: Hit[] = []
  for (const item of idx.chunks) {
    let score = 0
    for (const [t, w] of q.tokens) {
      if (w !== 1) continue
      const fw = item.weights.get(t)
      if (fw) score += (broad.tokens.has(t) ? BROAD_WEIGHT : 1) * (idx.idf.get(t) ?? 0) * fw
      if (fw && (globalThis as any).DBG) (globalThis as any).DBG.push([item.chunk.chapter, 'tok', t, idx.idf.get(t), fw])
    }
    // 同义词组整组只当一个词：取组内得分最高的别名，按其 token 数取平均，避免「线性稳压器」这类长别名拆成多个二字组后重复计分
    for (const group of q.expansions) {
      let best = 0
      for (const ts of group.tokens) {
        let s = 0
        for (const t of ts) s += (idx.idf.get(t) ?? 0) * (item.weights.get(t) ?? 0)
        best = Math.max(best, s / ts.length)
      }
      score += (broad.group(group.aliases) ? BROAD_WEIGHT : 1) * EXPAND_WEIGHT * best
      if (best && (globalThis as any).DBG) (globalThis as any).DBG.push([item.chunk.chapter, 'grp', group.aliases.join('/').slice(0,40), EXPAND_WEIGHT * best])
    }
    if (score <= 0) continue
    if (full.length >= 2 && (item.section === full || (core.length >= 2 && item.section === core))) score += BONUS.sectionExact
    else if (full.length >= 2 && item.section.includes(full)) score += BONUS.sectionFull
    else for (const win of windows) if (item.section.includes(win)) { score += BONUS.sectionWindow; break }
    if (howQuery && HOW_SECTION.test(howText(item.chunk.section))) score += BONUS.howSection
    if (narrowBlocks.has(CHAPTER_BY_ID.get(item.chunk.chapter)?.block ?? '')) score += BONUS.narrowChunk
    hits.push({ item, score })
    if ((globalThis as any).DBG) (globalThis as any).DBG.push([item.chunk.chapter, item.chunk.section, Math.round(score*10)/10])
  }
  hits.sort((a, b) => b.score - a.score)

  const byChapter = new Map<string, Hit[]>()
  for (const h of hits) {
    const list = byChapter.get(h.item.chunk.chapter) ?? []
    list.push(h)
    byChapter.set(h.item.chunk.chapter, list)
  }
  const chapters: ChapterHit[] = []
  for (const [id, list] of byChapter) {
    let score = list[0].score + 0.35 * (list[1]?.score ?? 0)
    const ch = CHAPTER_BY_ID.get(id)
    if (narrowChapters.has(id)) score += BONUS.narrowChapter
    if (ch) {
      if (broadBlocks.has(ch.block)) score += BONUS.broadChapter
      // 章节级加成：只加一次，不随 chunk 数累加
      const idf = idx.idf
      score += Math.min(BONUS.titleMax, BONUS.titleRate * queryIdf(q, idf, ch.title, ch.titleTokens, broad))
      const kwIdf = ch.keywords.filter(k => keywordHit(q, k, broad)).reduce((a, k) => a + keywordIdf(q, idf, k), 0)
      score += Math.min(BONUS.keywordMax, BONUS.keywordRate * kwIdf)
      score += Math.min(BONUS.questionMax, BONUS.questionRate * queryIdf(q, idf, ch.question, ch.questionTokens, broad))
    }
    if (ctxChapter && id === ctxChapter) score += BONUS.ctx
    if ((globalThis as any).DBG) (globalThis as any).DBG.push(['CH', id, Math.round(score*10)/10, list[0].score, list[1]?.score])
    chapters.push({ id, score, hits: list })
  }
  chapters.sort((a, b) => b.score - a.score)
  return { chapters: chapters.slice(0, 3), hits }
}

// ---------- 组装 ----------

const DEFINE = /是什么|什么意思|定义|指什么|啥是|含义/
const HOW = /怎么测|如何测|怎样测|步骤|流程|顺序|测哪些|要测|判据|怎么做|如何做|怎样做|怎么判/
const ASK_NUMBER = /参数|规格|多少|典型值|数值|范围|限值|最大|最小/
const ASK_CODE = /代码|函数|怎么写|程序|例程|api/i
const SEQUENCE = /先|再|然后|接着/

function overlap(q: Query, idf: Map<string, number>, text: string) {
  let s = 0
  for (const t of new Set(tokenize(text))) {
    const w = q.tokens.get(t)
    if (w) s += w * (idf.get(t) ?? 1)
  }
  return s
}
/** 超过 max 字时在句末标点处截断（仍是原文前缀）。 */
function clip(s: string, max: number) {
  if ([...s].length <= max) return s
  const head = [...s].slice(0, max).join('')
  for (const re of [/^[\s\S]*[。！？；]/u, /^[\s\S]*[，、]/u]) {
    const m = head.match(re)
    if (m && m[0].length >= max * 0.4) return m[0].replace(/[，、；]$/u, '')
  }
  return head
}
const same = (a: string, b: string) => compact(a) === compact(b) || compact(a).includes(compact(b)) || compact(b).includes(compact(a))

type Table = ChapterSource['tables'][number]

/** 与查询最相关的表；分数相同优先「施加/读/判」测试流程表。 */
function pickTable(src: ChapterSource, q: Query, idf: Map<string, number>): Table | undefined {
  if (!src.tables.length) return undefined
  const scored = src.tables.map((t, i) => ({
    t, i,
    score: overlap(q, idf, t.caption + ' ' + t.columns.join(' ')) + 0.3 * overlap(q, idf, t.rows.flat().join(' ')),
    sbp: isProcedure(t) ? 1 : 0,
  }))
  scored.sort((a, b) => b.score - a.score || b.sbp - a.sbp || a.i - b.i)
  return scored[0].t
}
/** 测试流程表：列名同时含「施加」「读」「判」。 */
const isProcedure = (t: Table) => ['施加', '读', '判'].every(k => t.columns.some(c => c.includes(k)))

type ProcRow = { name?: string; ident?: string; apply: string; read: string; judge: string; effect: string; i: number; text: string }
/** 「判什么」里的单位与十六进制常量（V、mA、AAA0h…），不当作参数名。 */
const UNIT = /^(?:[munpkM]?(?:V|A|W|Hz|s|Ω)|UA|dB|ppm|[0-9A-F]+h)$/
/** 「判什么」单元格里第一个标识符（OS、VOUT、Iq…）；跳过单字母、单位和数字的一部分（0xA9、80h）。 */
function judgeIdent(cell: string): string | undefined {
  for (const [w] of cell.matchAll(/(?<![A-Za-z0-9_.])[A-Za-z][A-Za-z0-9_]*/g))
    if (w.length >= 2 && !UNIT.test(w)) return w
  return undefined
}
const trimCell = (s: string | undefined) => (s ?? '').trim().replace(/[。；;，,\s]+$/u, '')
/** 测试流程表逐行拆成「短名 + 施加/读/判/后果」。首格「OS：VCC 接地…」→ 短名 OS，施加 VCC 接地…；首格无冒号时 step 标签取「判什么」里第一个标识符。 */
function procRows(t: Table): ProcRow[] {
  const col = (re: RegExp) => t.columns.findIndex(c => re.test(c))
  const [ca, cr, cj, ce] = [col(/施加/), col(/读/), col(/判/), col(/后果/)]
  return t.rows.map((r, i) => {
    let apply = trimCell(r[ca])
    let name: string | undefined
    const m = apply.match(/^([^：:，,。；\s][^：:，,。；]{0,15}?)\s*[：:]\s*(.+)$/u)
    if (m) { name = m[1].trim(); apply = m[2].trim() }
    const judge = trimCell(r[cj])
    return { name, ident: name ?? judgeIdent(judge), apply, read: trimCell(r[cr]), judge, effect: ce >= 0 ? trimCell(r[ce]) : '', i, text: r.join(' ') }
  })
}

const STEP_MAX = 10
const STEP_DETAIL_MAX = 90
function rowDetail(r: ProcRow) {
  const parts = [r.apply && `施加：${r.apply}`, r.read && `读：${r.read}`, r.judge && `判：${r.judge}`].filter(Boolean) as string[]
  const base = parts.join(' · ')
  // 后果接在判据后面，仍是三个分句；放不下就不附
  const withEffect = r.effect ? `${base}；否则 → ${r.effect}` : base
  return [...withEffect].length <= STEP_DETAIL_MAX ? withEffect : base
}
/** 一行一个 step；超过 STEP_MAX 行取与查询重合度最高的 STEP_MAX 行，保持原表顺序。 */
function procSteps(rows: ProcRow[], q: Query, idf: Map<string, number>): TutorStep[] {
  const pick = rows.length <= STEP_MAX ? rows
    : rows.map(r => ({ r, s: overlap(q, idf, r.text) })).sort((a, b) => b.s - a.s || a.r.i - b.r.i)
      .slice(0, STEP_MAX).map(x => x.r).sort((a, b) => a.i - b.i)
  return pick.map(r => ({ label: r.ident ?? `第 ${r.i + 1} 项`, detail: rowDetail(r) })).filter(s => s.detail)
}

/** 查询里的「概念」：去掉被点名的实体（LDO、74LS138…）后的原词 token 与同义词组。 */
function concepts(q: Query) {
  const entityKeys = new Set(ENTITY_RULES.flatMap(e => e.aliases.some(a => aliasHit(q.raw, a)) ? e.aliases.map(compact) : []))
  const entityTokens = new Set([...entityKeys].flatMap(k => tokenize(k)))
  const groups = q.groups.filter(g => !g.some(a => entityKeys.has(compact(a))))
  const tokens = [...q.tokens].filter(([t, w]) => w === 1 && !entityTokens.has(t)).map(([t]) => t)
  return { groups, tokens }
}
/** 测试流程表里单元格命中查询概念的那一行（命中概念最多者，同分取靠前行）。 */
function focusRow(rows: ProcRow[], q: Query): { row: ProcRow; name: string } | undefined {
  const { groups, tokens } = concepts(q)
  if (!groups.length && !tokens.length) return undefined
  let best: { row: ProcRow; s: number; typed: string } | undefined
  for (const row of rows) {
    const cells = [row.name ?? '', row.apply, row.read, row.judge].join(' ')
    const cellTokens = new Set(tokenize(cells))
    let s = 0
    let typed = ''
    for (const g of groups) if (g.some(a => aliasHit(cells, a))) {
      s++
      const t = g.filter(a => aliasHit(q.raw, a)).sort((a, b) => b.length - a.length)[0]
      if (t && t.length > typed.length) typed = t
    }
    for (const t of tokens) if (cellTokens.has(t) && !groups.some(g => g.some(a => tokenize(a).includes(t)))) {
      s++
      const run = hanRuns(q.raw).find(r => r.includes(t)) ?? t
      if (run.length > typed.length) typed = run
    }
    if (s > 0 && (!best || s > best.s)) best = { row, s, typed }
  }
  if (!best) return undefined
  return { row: best.row, name: best.row.name ?? (best.typed || '做法') }
}
function rowConclusion(f: { row: ProcRow; name: string }) {
  const { row } = f
  const parts = [row.apply && `施加 ${row.apply}`, row.read && `读 ${row.read}`, row.judge && `判 ${row.judge}`].filter(Boolean)
  return `${f.name}：${parts.join('，')}。`
}

/** 非测试流程表的旧拆法：步骤列表按行，其余按列。 */
function otherTableSteps(table: Table, q: Query, idf: Map<string, number>): TutorStep[] {
  const rowScores = table.rows.map((r, i) => ({ r, i, s: overlap(q, idf, r.join(' ')) }))
  const relevant = rowScores.filter(x => x.s > 0)
  const best = relevant.length ? Math.max(...relevant.map(x => x.s)) : 0
  const rows = (relevant.length ? relevant.filter(x => x.s >= best * 0.5) : rowScores).slice(0, 4).sort((a, b) => a.i - b.i).map(x => x.r)
  const cols = table.columns
  if (/^(步骤|动作|阶段|层)$/.test(cols[0] ?? '') && cols.length > 1)
    return rows.map(r => ({ label: r[0], detail: r[1] })).filter(s => s.label && s.detail)
  return cols.slice(1, 5).map((c, k) => ({
    label: c,
    detail: rows.map(r => r[k + 1] ? `${r[0]}：${r[k + 1]}` : '').filter(Boolean).join('；'),
  })).filter(s => s.detail)
}

/** how-to 要点：排除定义/组成句，优先讲条件与做法的事实，再按查询重合度。 */
const DEFINITION = /构成|由.{0,16}组成|衡量|由.{0,16}决定/
const ACTION = /施加|加|拉|灌|扫|读|设|置|按|带载|空载|分别|逐|先|再|条件|窗口|连接/
function howPoints(src: ChapterSource, q: Query, idf: Map<string, number>, conclusion: string, focus?: ProcRow): string[] {
  const focusTokens = new Set(focus ? tokenize(focus.text) : [])
  return src.facts.map((f, i) => {
    const t = f.text
    const action = ACTION.test(t.replace(/^[^，。]*?是/u, '')) ? 1 : 0
    // 「X 是…的电流」这类下定义的句子即使带「拉低」等条件词也不算做法
    const define = DEFINITION.test(t) || (/^[^，。]*?是/u.test(t) && (!action || /的[^，。的]{1,6}。?$/u.test(t)))
    return { t, i, action, define, s: overlap(q, idf, t), r: tokenize(t).filter(x => focusTokens.has(x)).length }
  })
    .filter(f => !f.define && !same(f.t, conclusion))
    .sort((a, b) => b.action - a.action || b.s - a.s || b.r - a.r || a.i - b.i)
    .slice(0, 3).map(f => clip(f.t, 70))
}

function matchTerms(q: Query): TutorTerm[] {
  const names = (t: Term) => [t.term, t.en, t.zh, ...(t.aliases ?? [])].filter((s): s is string => !!s)
  const direct = TERMS.map(t => ({ t, len: Math.max(0, ...names(t).filter(n => aliasHit(q.raw, n)).map(n => n.length)) }))
    .filter(x => x.len > 0).sort((a, b) => b.len - a.len).map(x => x.t)
  const expanded = TERMS.filter(t => !direct.includes(t) && names(t).some(n => q.groups.some(g => g.some(a => norm(a) === norm(n)))))
  const seen = new Set<string>()
  const out: TutorTerm[] = []
  for (const t of [...direct, ...expanded]) {
    if (seen.has(t.def) || out.length >= 2) continue
    seen.add(t.def)
    out.push({ term: t.term, ...(t.en && t.en !== t.term ? { en: t.en } : {}), def: t.def, chapter: t.chapter })
  }
  return out
}

const SUGGESTIONS = ['LDO 压差怎么测？', '为什么 I2C 必须开漏？', '74LS138 要测哪些参数？', 'Cpk 怎么算？']

function empty(ctxChapter?: string): LocalAnswer {
  const c = ctxChapter ? CHAPTER_BY_ID.get(ctxChapter) : undefined
  const suggestions = c ? [c.question, ...SUGGESTIONS.slice(0, 3)] : SUGGESTIONS
  return {
    kind: 'empty', conclusion: '本地资料库里暂未直接找到这一问。', points: [], steps: [], numbers: [], pitfalls: [],
    terms: [], sources: [], excerpts: [], related: [], suggestions,
  }
}

export async function answerLocal(query: string, ctx?: { chapter?: string }): Promise<LocalAnswer> {
  const raw = (query ?? '').trim()
  if (compact(raw).length < 2) return empty(ctx?.chapter)
  const q = parseQuery(raw)
  const idx = await loadIndex(q, ctx?.chapter)
  const { chapters, hits } = rank(idx, q, ctx?.chapter)
  const top = chapters[0]
  if (!top || top.score < EMPTY_THRESHOLD) return empty(ctx?.chapter)
  const others = chapters.slice(1).filter(c => c.score >= Math.max(EMPTY_THRESHOLD, top.score * 0.4))
  const src = await loadSource(top.id)
  const idf = idx.idf

  let conclusion = src?.oneLine ?? ''
  if (src && DEFINE.test(raw)) {
    const cores = [...q.tokens].filter(([, w]) => w === 1).map(([t]) => t)
    const best = src.facts.map(f => ({ f, s: overlap(q, idf, f.text), core: tokenize(f.text).some(t => cores.includes(t)) }))
      .filter(x => x.core).sort((a, b) => b.s - a.s)[0]
    if (best) conclusion = best.f.text
  }
  // how-to：选中测试流程表时，一行一个 step；有命中查询概念的行就用它作结论
  const how = HOW.test(raw)
  const table = src && how ? pickTable(src, q, idf) : undefined
  const rows = table && isProcedure(table) ? procRows(table) : undefined
  const focus = rows ? focusRow(rows, q) : undefined
  if (focus) conclusion = rowConclusion(focus)
  if (!conclusion) conclusion = top.hits[0].item.chunk.text.split(/(?<=。)/)[0]

  let points: string[] = []
  let steps: TutorStep[] = []
  let numbers: LocalAnswer['numbers'] = []
  let pitfalls: string[] = []
  let code: LocalAnswer['code']
  if (src) {
    const facts = src.facts.map((f, i) => ({ text: f.text, i, s: overlap(q, idf, f.text) })).filter(f => !same(f.text, conclusion))
    const ranked = facts.some(f => f.s > 0)
      ? [...facts.filter(f => f.s > 0).sort((a, b) => b.s - a.s).slice(0, 4), ...facts.filter(f => f.s <= 0)].slice(0, Math.max(3, Math.min(4, facts.filter(f => f.s > 0).length)))
      : facts.slice(0, 3)
    points = ranked.map(f => clip(f.text, 70))

    if (how) {
      const hp = howPoints(src, q, idf, conclusion, focus?.row)
      if (hp.length) points = hp
      if (rows) steps = procSteps(rows, q, idf)
      else {
        steps = table ? otherTableSteps(table, q, idf) : []
        if (!steps.length)
          steps = src.facts.filter(f => SEQUENCE.test(f.text)).map((f, i) => ({ label: `第 ${i + 1} 步`, detail: f.text }))
        steps = steps.slice(0, 5)
      }
    }

    const nums = src.numbers.map((n, i) => ({ n, i, s: overlap(q, idf, n.label) }))
    const hitNums = nums.filter(x => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, 3)
    const pickNums = hitNums.length ? hitNums : ASK_NUMBER.test(raw) ? nums.slice(0, 2) : []
    numbers = pickNums.map(({ n }) => ({ label: n.label, value: n.value, ...(n.note ? { note: n.note } : {}) }))

    const pit = src.pitfalls.map(p => ({ p, s: overlap(q, idf, p) })).sort((a, b) => b.s - a.s)[0]
    if (pit && pit.s > 0) pitfalls = [pit.p]

    if (ASK_CODE.test(raw) && src.code.length) {
      const c = src.code[0]
      code = { lang: c.lang, caption: c.caption, text: c.text.length > 1200 ? c.text.slice(0, 1200) : c.text }
    }
  }

  const toSource = (c: ChapterHit): TutorSource => {
    const ch = CHAPTER_BY_ID.get(c.id)
    return { id: c.id, num: ch?.num ?? c.id, title: ch?.title ?? c.id, section: c.hits[0].item.chunk.section, score: Math.round(c.score * 10) / 10 }
  }
  return {
    kind: 'answer',
    conclusion,
    points,
    steps,
    numbers,
    pitfalls,
    ...(code ? { code } : {}),
    terms: matchTerms(q),
    sources: [toSource(top), ...others.map(toSource)],
    excerpts: hits.slice(0, 2).map(h => ({ section: h.item.chunk.section, text: clip(h.item.chunk.text, 320), chapter: h.item.chunk.chapter })),
    related: others.slice(0, 2).map(c => ({ id: c.id, num: CHAPTER_BY_ID.get(c.id)?.num ?? c.id, title: CHAPTER_BY_ID.get(c.id)?.title ?? c.id })),
    suggestions: [],
  }
}

/** 调试 / 测试用：返回排名前 3 的章节与聚合分。 */
export async function rankLocal(query: string, ctx?: { chapter?: string }) {
  const q = parseQuery(query)
  const idx = await loadIndex(q, ctx?.chapter)
  return rank(idx, q, ctx?.chapter).chapters.map(c => ({ id: c.id, score: Math.round(c.score * 10) / 10, section: c.hits[0].item.chunk.section }))
}

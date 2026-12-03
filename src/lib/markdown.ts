import { Marked, type Token, type Tokens } from 'marked'

export type ChapterMeta = {
  id: string
  title: string
  question: string
  minutes: number
  keywords: string[]
  lab: string | null
}

export type ChapterDoc = {
  meta: ChapterMeta
  html: string
  toc: { id: string; text: string }[]
}

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

/* ---------- 代码高亮（C / C++，轻量词法） ---------- */

const KEYWORDS = new Set(('if else for while do return break continue switch case default const static struct class new delete '
  + 'sizeof typedef enum namespace using public private protected virtual template typename true false nullptr NULL '
  + 'extern inline goto volatile register operator this').split(' '))
const TYPES = new Set(('void int float double char bool long short unsigned signed auto size_t sfloat string std '
  + 'uint8_t uint16_t uint32_t uint64_t int8_t int16_t int32_t int64_t BOOL BYTE WORD DWORD').split(' '))

const CODE_TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(^[ \t]*#[ \t]*\w+)|(\b0[xX][0-9a-fA-F]+\b|\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?[fFuUlL]*\b)|([A-Za-z_]\w*)(?=\s*\()|([A-Za-z_]\w*)/gm

function highlight(code: string): string {
  let out = ''
  let last = 0
  for (const m of code.matchAll(CODE_TOKEN)) {
    const at = m.index ?? 0
    out += escapeHtml(code.slice(last, at))
    last = at + m[0].length
    const text = escapeHtml(m[0])
    if (m[1]) out += '<span class="tok-c">' + text + '</span>'
    else if (m[2]) out += '<span class="tok-s">' + text + '</span>'
    else if (m[3]) out += '<span class="tok-k">' + text + '</span>'
    else if (m[4]) out += '<span class="tok-n">' + text + '</span>'
    else if (m[5]) {
      if (KEYWORDS.has(m[5])) out += '<span class="tok-k">' + text + '</span>'
      else if (TYPES.has(m[5])) out += '<span class="tok-t">' + text + '</span>'
      else out += '<span class="tok-f">' + text + '</span>'
    } else if (m[6] && KEYWORDS.has(m[6])) out += '<span class="tok-k">' + text + '</span>'
    else if (m[6] && (TYPES.has(m[6]) || /_t$/.test(m[6]))) out += '<span class="tok-t">' + text + '</span>'
    else out += text
  }
  return out + escapeHtml(code.slice(last))
}

const LANG_LABEL: Record<string, string> = { cpp: 'C++', 'c++': 'C++', cc: 'C++', cxx: 'C++', c: 'C', h: 'C', text: 'TEXT', txt: 'TEXT' }
const COPY_BUTTON = '<button type="button" class="copy-btn" data-copy>复制</button>'

/* ---------- 四段式参数卡 ---------- */

const PARAM_HEAD = ['施加什么', '读什么', '判什么', '不合格的后果']
const LONG_CALL = 24
/** 普通表格里超过这个长度的行内 code 才允许断行（规格 4.5 A）。 */
const TABLE_WRAP_CODE = 28

const plain = (md: string) => md.replace(/`([^`]*)`/g, '$1').replace(/\*\*?|__?/g, '').trim()

/** 在反引号外找第一个中文逗号。 */
function firstClauseBreak(md: string): number {
  let inCode = false
  for (let i = 0; i < md.length; i++) {
    if (md[i] === '`') inCode = !inCode
    else if (!inCode && md[i] === '，') return i
  }
  return -1
}

/** 把 ≥ 24 字符的函数调用 code 从字段文本里拿出来，返回剩余短说明与调用列表。 */
function extractCalls(md: string) {
  const calls: string[] = []
  const rest = md.replace(/`([^`]+)`/g, (whole, code: string) => {
    if (code.length >= LONG_CALL && code.includes('(')) {
      calls.push(code)
      return ''
    }
    return whole
  })
  const text = rest.replace(/[ \t]{2,}/g, ' ').replace(/^[\s。，；、：]+/, '').replace(/[\s，；、：]+$/, '').trim()
  return { text, calls }
}

/* ---------- 渲染 ---------- */

export function renderChapter(raw: string): ChapterDoc {
  const source = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const header = /^---[ \t]*\n([\s\S]*?)^---[ \t]*(?:\n|$)/m.exec(source)
  const fields = new Map<string, string>()
  let body = source
  if (header?.index === 0) {
    for (const line of header[1].split('\n')) {
      const colon = line.indexOf(':')
      if (colon > 0) fields.set(line.slice(0, colon).trim(), line.slice(colon + 1).trim())
    }
    body = source.slice(header[0].length)
  }

  const lab = fields.get('lab')
  const meta: ChapterMeta = {
    id: fields.get('id') ?? '',
    title: fields.get('title') ?? '',
    question: fields.get('question') ?? '',
    minutes: Number(fields.get('minutes') || 0),
    keywords: (fields.get('keywords') ?? '').replace(/^\[|\]$/g, '')
      .split(',').map(word => word.trim()).filter(Boolean),
    lab: lab && lab !== 'null' ? lab : null,
  }

  const toc: ChapterDoc['toc'] = []
  const pushHeading = (inlineHtml: string, text: string) => {
    const id = 'sec-' + (toc.length + 1)
    const cls = toc.length === 0 ? ' class="h2-first"' : ''
    toc.push({ id, text })
    return '<h2 id="' + id + '"' + cls + '>' + inlineHtml + '</h2>\n'
  }
  let inTable = false

  const md: Marked = new Marked({
    gfm: true,
    breaks: false,
    renderer: {
      heading(token) {
        if (token.depth !== 2) return false
        return pushHeading(this.parser.parseInline(token.tokens), this.parser.parseInline(token.tokens, this.parser.textRenderer))
      },
      codespan(token) {
        // token.text 已由 marked 转义；行内 code 一律单行，不做任何下标处理
        const long = inTable && token.text.length > TABLE_WRAP_CODE
        return '<code class="ic' + (long ? ' ic-wrap' : '') + '">' + token.text + '</code>'
      },
      code(token) {
        const lang = (token.lang ?? '').trim().split(/\s+/)[0].toLowerCase()
        const label = LANG_LABEL[lang] ?? (lang ? lang.toUpperCase() : 'TEXT')
        const text = token.text.replace(/\t/g, '  ')
        const body = lang === 'c' || lang === 'cpp' || lang === 'c++' || lang === 'h' ? highlight(text) : escapeHtml(text)
        const lines = text.replace(/\n$/, '').split('\n').length
        const gutter = Array.from({ length: lines }, (_, n) => n + 1).join('\n')
        return '<figure class="code-card"><div class="code-head"><span class="code-lang">' + escapeHtml(label)
          + '</span>' + COPY_BUTTON.replace('copy-btn', 'copy-btn code-copy') + '</div><div class="code-body">'
          + '<div class="code-ln" aria-hidden="true">' + gutter + '</div><pre><code>' + body + '</code></pre></div></figure>\n'
      },
      table(token) {
        const head = token.header.map(cell => plain(cell.text))
        if (head.length === 4 && head.every((h, i) => h === PARAM_HEAD[i])) return renderParamCards(token, head)
        // 3 列普通表：长函数调用拆到表格下方的代码条，窄表里不再硬塞横向滚动
        if (head.length === 3) return renderTableWithCalls(token, head)
        inTable = true
        const align = (a: string | null) => (a ? ' style="text-align:' + a + '"' : '')
        let html = '<thead><tr>' + token.header.map(cell =>
          '<th' + align(cell.align) + '>' + this.parser.parseInline(cell.tokens) + '</th>').join('') + '</tr></thead>'
        if (token.rows.length) {
          html += '<tbody>' + token.rows.map(row => '<tr>' + row.map((cell, i) =>
            '<td data-label="' + escapeHtml(head[i] ?? '') + '"' + align(cell.align) + '>'
            + this.parser.parseInline(cell.tokens) + '</td>').join('') + '</tr>').join('') + '</tbody>'
        }
        inTable = false
        return '<div class="table-wrap"><table class="data-table">' + html + '</table></div>\n'
      },
      blockquote(token) {
        return '<blockquote>' + this.parser.parse(token.tokens) + '</blockquote>\n'
      },
    },
    extensions: [{
      name: 'chapterDirective',
      level: 'block',
      start(src) { return src.search(/^:::(?:lab|note)[ \t]+/m) },
      tokenizer(src) {
        const match = /^:::(lab|note)[ \t]+([^\n]+)(?:\n|$)/.exec(src)
        if (match) return { type: 'chapterDirective', raw: match[0], kind: match[1], value: match[2].trim() }
      },
      renderer(token) {
        const value = escapeHtml(token.value)
        if (token.kind === 'lab') return '<div class="lab-embed" data-lab="' + value + '"></div>\n'
        const [title, ...description] = value.split('|')
        return '<aside class="note"><b>' + title.trim() + '</b><p>' + description.join('|').trim() + '</p></aside>\n'
      },
    }],
  })

  const inline = (text: string) => md.parseInline(text, { async: false }) as string

  /** 3 列表：单元格里的长函数调用 → 单元格留「代码 n」标记，正文下方按行排成代码条。 */
  function renderTableWithCalls(token: Tokens.Table, head: string[]) {
    const calls: { code: string; where: string }[] = []
    const align = (a: string | null) => (a ? ' style="text-align:' + a + '"' : '')
    const cells = token.rows.map(row => {
      const labels = row.map(cell => plain(cell.text))
      return row.map((cell, i) => {
        let html = inline(cell.text)
        html = html.replace(/<code class="ic[^"]*">([^<]+)<\/code>/g, (whole: string, code: string) => {
          if (code.length < LONG_CALL || !code.includes('(')) return whole
          calls.push({ code, where: labels[0] || labels[1] || '第 ' + (calls.length + 1) + ' 行' })
          return '<span class="tc-ref">代码 ' + calls.length + '</span>'
        })
        return '<td data-label="' + escapeHtml(head[i] ?? '') + '"' + align(cell.align) + '>' + html + '</td>'
      })
    })

    let html = '<thead><tr>' + token.header.map(cell =>
      '<th' + align(cell.align) + '>' + inline(cell.text) + '</th>').join('') + '</tr></thead>'
    html += '<tbody>' + cells.map(row => '<tr>' + row.join('') + '</tr>').join('') + '</tbody>'
    let out = '<div class="table-wrap"><table class="data-table">' + html + '</table></div>\n'
    if (calls.length) {
      out += '<div class="table-code">'
      calls.forEach((call, i) => {
        out += '<div class="table-code-item"><span class="tc-idx">' + (i + 1) + '</span>'
          + '<span class="tc-where">' + escapeHtml(call.where) + '</span>'
          + '<code>' + call.code + '</code>' + COPY_BUTTON + '</div>'
      })
      out += '</div>\n'
    }
    return out
  }

  function renderParamCards(token: Tokens.Table, head: string[]) {
    let out = '<div class="param-cards">\n'
    for (const row of token.rows) {
      const cells = row.map(cell => cell.text.trim())
      let title = ''
      const cut = firstClauseBreak(cells[0])
      if (cut > 0 && plain(cells[0].slice(0, cut)).length <= 16) {
        title = cells[0].slice(0, cut).trim()
        cells[0] = cells[0].slice(cut + 1).trim()
      }
      const calls: string[] = []
      const values = cells.map((cell, i) => {
        if (i > 1) return cell
        const { text, calls: found } = extractCalls(cell)
        calls.push(...found)
        return text
      })
      out += '<article class="param-card">'
      if (title) out += '<p class="param-title">' + inline(title) + '</p>'
      const field = (i: number, cls: string) => {
        const value = values[i] ? inline(values[i]) : '<span class="param-empty">—</span>'
        return '<div class="param-field ' + cls + '"><dt>' + escapeHtml(head[i]) + '</dt><dd>' + value + '</dd></div>'
      }
      if (values[3]) {
        out += '<div class="param-risk"><span class="param-risk-label">' + escapeHtml(head[3]) + '</span>'
          + '<div class="param-risk-body">' + inline(values[3]) + '</div></div>'
      }
      out += '<dl class="param-grid">' + field(0, 'is-wide') + field(1, '') + field(2, '')
      out += '</dl>'
      if (calls.length) {
        out += '<div class="param-calls">'
        for (const call of calls) out += '<div class="param-call"><code>' + escapeHtml(call) + '</code>' + COPY_BUTTON + '</div>'
        out += '</div>'
      }
      out += '</article>\n'
    }
    return out + '</div>\n'
  }

  const tokens = md.lexer(body)
  let html = ''
  let quoted = false
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (token.type === 'blockquote' && !quoted) {
      quoted = true
      html += '<aside class="conclusion"><span class="conclusion-label">核心结论</span><div class="conclusion-body">'
        + md.parser((token as Tokens.Blockquote).tokens) + '</div></aside>\n'
      continue
    }
    if (token.type === 'heading' && token.depth === 2 && plain(token.text) === '记住这三件事') {
      let j = i + 1
      while (j < tokens.length && tokens[j].type === 'space') j++
      const list = tokens[j]
      if (list?.type === 'list') {
        const heading = pushHeading(inline(token.text), plain(token.text))
        const items = (list as Tokens.List).items.map((item, n) =>
          '<li><span class="summary-n">' + String(n + 1).padStart(2, '0') + '</span><div>' + inline(item.text.trim()) + '</div></li>').join('')
        html += '<section class="summary">' + heading + '<ol>' + items + '</ol></section>\n'
        i = j
        continue
      }
    }
    html += md.parser([token] as Token[])
  }
  html = html.replaceAll('【待确认】', '<span class="pending">待确认</span>')
  return { meta, html, toc }
}

const PREFIX = '../data/chapters/'
const chapterLoaders = import.meta.glob<string>('../data/chapters/*.md', { query: '?raw', import: 'default' })
const cache = new Map<string, Promise<ChapterDoc | null>>()

/** 按需加载并渲染一章；结果按 id 缓存，找不到时 resolve null。 */
export function loadChapter(id: string): Promise<ChapterDoc | null> {
  const hit = cache.get(id)
  if (hit) return hit
  const loader = chapterLoaders[PREFIX + id + '.md']
  const task = loader ? loader().then(renderChapter) : Promise.resolve(null)
  cache.set(id, task)
  // 加载失败（如网络中断）不缓存，下次可重试
  task.catch(() => { if (cache.get(id) === task) cache.delete(id) })
  return task
}

/** hover 预取：提前拉取并渲染章节，不关心结果。 */
export function preloadChapter(id: string): void {
  loadChapter(id).catch(() => {})
}

export function chapterIds(): string[] {
  return Object.keys(chapterLoaders).map(path => path.slice(PREFIX.length, -3))
}

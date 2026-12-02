import { Marked, Renderer } from 'marked'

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
  const parser = new Marked({
    gfm: true,
    breaks: false,
    renderer: {
      heading(token) {
        if (token.depth !== 2) return false
        const id = 'sec-' + (toc.length + 1)
        const content = this.parser.parseInline(token.tokens)
        toc.push({ id, text: this.parser.parseInline(token.tokens, this.parser.textRenderer) })
        return '<h2 id="' + id + '">' + content + '</h2>\n'
      },
      table(token) {
        return '<div class="table-wrap">' + Renderer.prototype.table.call(this, token) + '</div>\n'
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
  return { meta, html: parser.parse(body, { async: false }), toc }
}

const chapters = import.meta.glob<string>('../data/chapters/*.md', { query: '?raw', import: 'default', eager: true })

export function loadChapter(id: string): ChapterDoc | null {
  const raw = chapters['../data/chapters/' + id + '.md']
  return raw === undefined ? null : renderChapter(raw)
}

export function chapterIds(): string[] {
  return Object.keys(chapters).map(path => path.slice('../data/chapters/'.length, -3))
}

import { marked } from 'marked'
import { useMemo } from 'react'

const allowed = new Set('p br hr a b i s u strong em del small sup sub span img blockquote pre code ul ol li h1 h2 h3 h4 h5 h6 table thead tbody tr th td'.split(' '))
// 这几类元素的子内容是代码或模板而不是正文，解包后会把源码当文字露出来，直接丢弃。
const dropped = new Set(['script', 'style', 'template'])
const XHTML = 'http://www.w3.org/1999/xhtml'

// 只放行 http/https 与无协议的相对路径；javascript:、data: 等一律拒绝。
function safeImageSrc(src: string | null) {
  const value = src?.trim()
  if (!value) return null
  if (!/^[a-z][a-z\d+.-]*:/i.test(value)) return value
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch { return null }
}

function render(source: string) {
  const template = document.createElement('template')
  template.innerHTML = marked.parse(source, { async: false })
  for (const node of template.content.querySelectorAll('*')) {
    const tag = node.localName
    if (dropped.has(tag)) { node.remove(); continue }
    // 不在白名单的元素解包：去掉标签本身，保留子内容（子元素会在后续迭代里继续过滤）。
    if (!allowed.has(tag) || node.namespaceURI !== XHTML) { node.replaceWith(...node.childNodes); continue }
    const href = node.getAttribute('href')
    const src = node.getAttribute('src')
    const alt = node.getAttribute('alt')
    for (const attr of Array.from(node.attributes)) node.removeAttribute(attr.name)
    if (tag === 'a' && href) {
      try {
        const url = new URL(href, document.baseURI)
        if (['http:', 'https:', 'mailto:'].includes(url.protocol)) node.setAttribute('href', url.href)
        if (/^https?:/i.test(href.trim())) {
          node.setAttribute('target', '_blank')
          node.setAttribute('rel', 'noopener noreferrer')
        }
      } catch { /* 无效链接保留文字。 */ }
    }
    if (tag === 'img') {
      const safe = safeImageSrc(src)
      if (!safe) { node.replaceWith(alt ?? ''); continue }
      node.setAttribute('src', safe)
      if (alt) node.setAttribute('alt', alt)
    }
    if (tag === 'table') {
      const wrap = document.createElement('div')
      wrap.className = 'table-scroll'
      node.replaceWith(wrap)
      wrap.append(node)
    }
  }
  return template.innerHTML
}
export default function Markdown({ children, className = '' }: { children: string; className?: string }) {
  const html = useMemo(() => render(children), [children])
  return <div className={'markdown ' + className} dangerouslySetInnerHTML={{ __html: html }} />
}

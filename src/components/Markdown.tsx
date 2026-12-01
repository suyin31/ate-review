import { marked } from 'marked'
import { useMemo } from 'react'

const allowed = new Set('p br hr a b i strong em del blockquote pre code ul ol li h1 h2 h3 h4 h5 h6 table thead tbody tr th td'.split(' '))
function render(source: string) {
  const template = document.createElement('template')
  template.innerHTML = marked.parse(source, { async: false })
  for (const node of template.content.querySelectorAll('*')) {
    const tag = node.localName
    if (!allowed.has(tag) || node.namespaceURI !== 'http://www.w3.org/1999/xhtml') { node.remove(); continue }
    const href = node.getAttribute('href')
    for (const attr of Array.from(node.attributes)) node.removeAttribute(attr.name)
    if (tag === 'a' && href) {
      try {
        const url = new URL(href, document.baseURI)
        if (['http:', 'https:', 'mailto:'].includes(url.protocol)) node.setAttribute('href', url.href)
      } catch { /* 无效链接保留文字。 */ }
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

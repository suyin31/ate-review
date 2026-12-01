import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises'
import { parse } from 'yaml'

const source = new URL('../content/v2/modules/', import.meta.url)
const output = new URL('../public/data/v2/', import.meta.url)
const terms = new Map()
for (const file of (await readdir(source)).filter(name => name.endsWith('.md')).sort()) {
  const markdown = await readFile(new URL(file, source), 'utf8')
  const header = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(markdown)
  const moduleId = header ? parse(header[1]).id : file.slice(0, -3)
  let fence = ''
  for (const line of markdown.slice(header?.[0].length ?? 0).split(/\r?\n/)) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1]
    if (marker) {
      if (!fence) fence = marker
      else if (marker.startsWith(fence)) fence = ''
      continue
    }
    if (fence) continue
    for (const match of line.matchAll(/`([^`]+)`/g)) {
      const term = match[1].trim()
      const context = line.trim().replace(/^\|\s*|\s*\|$/g, '').replace(/\s*\|\s*/g, ' · ').replace(/^[-#>]+\s+/, '')
      if (term && !terms.has(term)) terms.set(term, { term, context, moduleId })
    }
  }
}
await mkdir(output, { recursive: true })
await writeFile(new URL('terms.json', output), JSON.stringify([...terms.values()], null, 2) + '\n')

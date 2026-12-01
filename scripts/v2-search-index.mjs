import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises'
import { basename, extname } from 'node:path/posix'
import { readModules } from './v2-validate.mjs'

const shardSize = 320
const tokenBuckets = 4
const output = new URL('../public/data/search/', import.meta.url)
const legacyTypes = new Set(['distill', 'kb', 'testItem', 'code', 'conflict'])

function cleanSourceIds(chunks) {
  const sources = new Set(chunks.map(chunk => chunk.sourceId))
  const used = new Set()
  const labels = new Map()
  for (const sourceId of sources) {
    if (!sourceId.includes('/') && !sourceId.endsWith('.md')) used.add(sourceId)
  }
  for (const sourceId of sources) {
    if (used.has(sourceId)) continue
    const name = basename(sourceId, extname(sourceId))
    let label = name
    for (let suffix = 1; used.has(label); suffix++) label = name + '-' + suffix
    used.add(label)
    labels.set(sourceId, label)
  }

  let cleanedChunks = 0
  for (const chunk of chunks) {
    const { sourceId } = chunk
    if (!labels.has(sourceId)) continue
    chunk.sourceId = labels.get(sourceId)
    if (chunk.id.startsWith(sourceId + '-')) {
      chunk.id = chunk.sourceId + chunk.id.slice(sourceId.length)
    }
    cleanedChunks++
  }
  return { cleanedChunks, cleanedSources: labels.size }
}

function searchKeywords(text) {
  const keywords = new Set()
  const runs = text.replace(/https?:\/\/\S+/g, '').match(/[a-z0-9]+|\p{Script=Han}+/giu) ?? []
  for (const run of runs) {
    if (/^[a-z0-9]/i.test(run)) {
      keywords.add(run.toLowerCase())
    } else {
      const chars = Array.from(run)
      for (let i = 1; i < chars.length; i++) keywords.add(chars[i - 1] + chars[i])
    }
  }
  return [...keywords]
}

function sectionText(block) {
  switch (block.type) {
    case 'text':
      return block.text
    case 'list':
      return block.items.join('\n')
    case 'table':
      return block.rows.map(({ cells }) =>
        block.columns.map(({ key, label }) => label + ': ' + (cells[key] ?? '')).join('；')
      ).join('\n')
    default:
      throw new Error('不支持的小节类型：' + block.type)
  }
}

const modules = await readModules()
const v2 = modules.flatMap(({ id, title, blockId, blocks }) => {
  // Markdown 正文未声明 blockId。a- 是基础模块，其余模块使用 b2- 至 b5- 前缀。
  const stageCode = blockId ?? (id.startsWith('a-') ? 'b1' : id.split('-')[0])
  if (!/^b[1-5]$/.test(stageCode)) throw new Error('无法确定模块所属分区：' + id)

  return blocks.filter(block => block.caption && ['text', 'list', 'table'].includes(block.type))
    .map((block, index) => {
      const heading = block.caption.replace(/`/g, '')
      const text = sectionText(block).replace(/`/g, '')
      return {
        id: 'V2-' + id + '-' + String(index + 1).padStart(2, '0'),
        sourceType: 'v2',
        sourceId: id,
        title,
        heading,
        context: title + ' / ' + heading,
        text,
        priority: 0,
        stageCode,
        keywords: searchKeywords([title, heading, text].join('\n')),
      }
    })
})

const input = new URL('../src/data/searchIndex.json', import.meta.url)
const { chunks: legacy } = JSON.parse(await readFile(input, 'utf8'))
const chunks = [...v2, ...legacy.filter(chunk => legacyTypes.has(chunk.sourceType))]
const cleaned = cleanSourceIds(chunks)
const shards = []
const sourceShards = Object.create(null)
const tokenShards = Array.from({ length: tokenBuckets }, () => Object.create(null))
const files = new Map()

function addShard(index, key, shard) {
  const list = index[key] ??= []
  if (list.at(-1) !== shard) list.push(shard)
}

for (let from = 0; from < chunks.length; from += shardSize) {
  const shard = shards.length
  const part = chunks.slice(from, from + shardSize)
  const to = from + part.length - 1
  const file = 'shard-' + String(shard).padStart(2, '0') + '.json'
  const sources = {}
  const frequencies = new Map()

  for (const chunk of part) {
    sources[chunk.sourceType] = (sources[chunk.sourceType] ?? 0) + 1
    addShard(sourceShards, chunk.sourceId, shard)
    for (const keyword of new Set(chunk.keywords)) {
      frequencies.set(keyword, (frequencies.get(keyword) ?? 0) + 1)
      if (Array.from(keyword).length < 2) continue
      const bucket = keyword.toLowerCase().codePointAt(0) % tokenBuckets
      addShard(tokenShards[bucket], keyword, shard)
    }
  }

  const keywords = [...frequencies].sort((a, b) => b[1] - a[1]).slice(0, 120).map(([key]) => key)
  const stages = [...new Set(part.map(chunk => chunk.stageCode).filter(Boolean))]
  files.set(file, { from, to, chunks: part })
  shards.push({ file, from, to, count: part.length, keywords, stages, sources })
}

tokenShards.forEach((bucket, n) => files.set('token-shards-' + n + '.json', bucket))
files.set('manifest.json', { chunks: chunks.length, tokenBuckets, sourceShards, shards })

await mkdir(output, { recursive: true })
for (const [file, data] of files) {
  await writeFile(new URL(file, output), JSON.stringify(data))
}
for (const file of await readdir(output)) {
  if (/^(?:shard|token-shards)-\d+\.json$/.test(file) && !files.has(file)) {
    await unlink(new URL(file, output))
  }
}
const discardedStations = legacy.filter(chunk => chunk.sourceType === 'station').length
console.log(JSON.stringify({ chunks: chunks.length, v2: v2.length, modules: modules.length,
  shards: shards.length, tokenBuckets, files: files.size, discardedStations, ...cleaned }))

// 把 src/data/sources/*.json 复制成 public/tutor/src/{id}.json，供本地秒答引擎按章懒加载。
// 用法：node scripts/build-tutor-sources.mjs（npm run build 会先跑它）
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const from = join(root, 'src/data/sources')
const to = join(root, 'public/tutor/src')

rmSync(to, { recursive: true, force: true })
mkdirSync(to, { recursive: true })
let count = 0, bytes = 0
for (const name of readdirSync(from).filter(n => n.endsWith('.json')).sort()) {
  const data = JSON.parse(readFileSync(join(from, name), 'utf8'))
  if (!data.id || `${data.id}.json` !== name) throw new Error(`id 与文件名不一致：${name}`)
  const out = JSON.stringify(data)
  writeFileSync(join(to, name), out)
  count++
  bytes += Buffer.byteLength(out)
}
console.log(`tutor sources: ${count} 章 → public/tutor/src（${(bytes / 1024).toFixed(1)} KB）`)

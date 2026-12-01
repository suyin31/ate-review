// 把 2026-12-01 原厂资料核实定论合并进 conflictsAndClarifications.json + crossIndex.json
// 用法：node scripts/apply-resolutions.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('..', import.meta.url).pathname
const read = (p) => JSON.parse(readFileSync(root + p, 'utf8'))
const write = (p, v) => writeFileSync(root + p, JSON.stringify(v, null, 2) + '\n')

const conflicts = read('src/data/conflictsAndClarifications.json')
const resolutions = read('src/data/conflict-resolutions.json')
const crossIndex = read('src/data/crossIndex.json')

const map = new Map(resolutions.resolutions.map((r) => [r.id, r]))
let closed = 0
let partial = 0
let open = 0

for (const c of conflicts.conflicts) {
  const r = map.get(c.id)
  if (!r) continue
  if (r.state === 'closed') closed += 1
  else if (r.state === 'partial') partial += 1
  else open += 1

  c.resolution = {
    state: r.state,
    date: resolutions.meta.generatedAt,
    source: resolutions.meta.source,
    conclusion: r.conclusion,
    evidence: r.evidence ?? [],
    stillOpen: r.stillOpen ?? '',
  }
  if (r.title) c.title = r.title
  c.final = {
    ...c.final,
    conclusion: r.conclusion,
    status: r.state === 'closed' ? 'verified' : r.state === 'partial' ? 'verified-partial' : 'needs-teacher',
    resolved: r.state === 'closed',
    howToConfirm: r.stillOpen || '无需再确认，按原厂资料执行即可。',
  }
}

conflicts.meta = {
  ...conflicts.meta,
  count: conflicts.conflicts.length,
  verified: closed,
  partial,
  open,
  resolutionDate: resolutions.meta.generatedAt,
  resolutionSource: resolutions.meta.source,
  states: resolutions.meta.states,
}
// 旧字段保持可用（页面可能还在读），按新口径重算
conflicts.meta.consensus = conflicts.conflicts.filter((c) => c.final.status === 'consensus').length
conflicts.meta.needsHandsOn = conflicts.conflicts.filter((c) => c.final.status === 'needs-hands-on').length
conflicts.meta.needsTeacher = conflicts.conflicts.filter((c) => c.final.status === 'needs-teacher').length

crossIndex.conflictSummary = {
  ...crossIndex.conflictSummary,
  count: conflicts.conflicts.length,
  verified: closed,
  partial,
  open,
  resolutionDate: resolutions.meta.generatedAt,
}

write('src/data/conflictsAndClarifications.json', conflicts)
write('src/data/crossIndex.json', crossIndex)

const rows = conflicts.conflicts.map((c) => ({ id: c.id, state: c.resolution?.state, title: c.title }))
const pending = rows.filter((r) => r.state !== 'closed')
const md = [
  '# ATE 复习台 · 仍待确认的问题清单',
  '',
  `> 2026-12-01 已用原厂资料（Datasheet / STS8200 手册 Rev3.55 / 测试方案 / 1SITE 原理图 / V50 原始 Excel）逐条核实 23 条冲突：`,
  `> **完全收口 ${closed} 条**、**有主结论但仍需现场核线或问老师 ${partial} 条**、**原厂资料未覆盖 ${open} 条**。`,
  '> 已收口的条目在网站「冲突与待确认」页标为「已核实定论」并附出处，这里只列还没收口的。',
  '',
  ...pending.flatMap((r) => {
    const c = conflicts.conflicts.find((x) => x.id === r.id)
    const res = c.resolution
    return [
      `## ${r.id} · ${r.title}`,
      '',
      `- 条线：${(c.stationOrders || []).map((o) => `第 ${o} 站`).join('、') || '—'}`,
      `- 状态：${res.state === 'partial' ? '有主结论，仍有一项待现场/老师' : '原厂资料未覆盖'}`,
      `- 主结论：${res.conclusion}`,
      `- 还差什么：${res.stillOpen || '—'}`,
      '',
    ]
  }),
].join('\n')

writeFileSync(root + 'unresolved-questions.md', md)
console.log(JSON.stringify({ closed, partial, open, pending: pending.map((p) => p.id) }))

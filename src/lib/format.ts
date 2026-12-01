import type { Stage } from '../types'
import type { StationState } from './storage'

const dayNumber = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000
export function formatDate(value: string | Date, now = new Date()): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  const days = dayNumber(now) - dayNumber(date)
  if (days === 0) return '今天'
  if (days === 1) return '昨天'
  return days > 1 ? days + ' 天前' : date.toLocaleDateString('zh-CN')
}
export const formatPercent = (ratio: number) => Intl.NumberFormat('zh-CN', { style: 'percent' }).format(ratio)
export const formatNumber = (value: number) => value.toLocaleString('zh-CN')
export const stageLabel = (stage: Pick<Stage, 'name'>) => stage.name
export const stateLabels: Record<StationState, string> = { new: '未开始', learning: '学习中', mastered: '已掌握' }
export const stateLabel = (state: StationState) => stateLabels[state]
// 精讲时长原文写法不一（"77 分钟（4630.65 秒…）" / "1280.27 秒（21.3 分钟）"），统一成"77 分钟"。
export function shortDuration(text: string): string {
  const min = text.match(/([\d.]+)\s*分钟/)
  if (min) return Math.round(Number(min[1])) + ' 分钟'
  const sec = text.match(/([\d.]+)\s*秒/)
  if (!sec) return text
  const s = Number(sec[1])
  return s < 60 ? Math.round(s) + ' 秒' : Math.round(s / 60) + ' 分钟'
}
// 精讲标题自带"2026-10-12 15-32 "前缀，列表里已单独显示日期，去掉避免重复。
export const distillTitle = (title: string) => title.replace(/^\d{4}-\d{2}-\d{2}\s+\d{1,2}-\d{2}\s*/, '') || title

import { createEmptyCard, fsrs, generatorParameters, Rating, State } from 'ts-fsrs'
import type { Card, Grade } from 'ts-fsrs'
import type { DimensionKey, StationSummary } from '../types'
import { stationList } from './data'
import { loadProgress, saveProgress } from './storage'
import type { Progress } from './storage'

const scheduler = fsrs(generatorParameters({ enable_fuzz: true }))
const dimensionLabels = { machine: '机台讲解', chip: '芯片讲解', test: '测试项讲解', caution: '注意事项' }
type DueCard = { key: string; type: 'station' | 'quiz'; ref: string; due: string }
export type PlanItem = Omit<DueCard, 'due'> & { reason: 'due' | 'weak' | 'new'; due?: string }

function dueCards(progress: Progress, now: Date): DueCard[] {
  return Object.entries(progress.cards)
    .filter(([key, card]) => !key.startsWith('module:') && Date.parse(card.due) <= now.getTime())
    .sort(([, a], [, b]) => Date.parse(a.due) - Date.parse(b.due))
    .map(([key, card]) => ({ key, type: key.startsWith('st:') ? 'station' : 'quiz',
      ref: key.slice(key.indexOf(':') + 1), due: card.due }))
}
export const getDueCards = (now = new Date()) => dueCards(loadProgress(), now)

export function ratingPatch(p: Progress, key: string, rating: Grade, now: Date): Pick<Progress, 'cards' | 'events'> {
  if (!/^(st:S\d+|q:S\d+:\d+|module:[a-z0-9-]+)$/.test(key) || ![Rating.Again, Rating.Hard, Rating.Good, Rating.Easy].includes(rating))
    throw new Error('卡片编号或评分无效')
  const old = p.cards[key]
  const card: Card = old ? { ...old, due: new Date(old.due), last_review: old.last_review ? new Date(old.last_review) : undefined } : createEmptyCard(now)
  const next = scheduler.next(card, now, rating).card
  return { cards: { [key]: { ...next, due: next.due.toISOString(), last_review: next.last_review?.toISOString() } },
    events: [...p.events, { type: 'rate', at: now.toISOString(), ref: key }] }
}
export function rateCard(key: string, rating: Grade) {
  saveProgress(p => ratingPatch(p, key, rating, new Date()))
}

function dimensions(p: Progress, now: Date) {
  const stations = stationList()
  const scores = new Map(stations.map(s => {
    const attempts = Object.entries(p.quiz).filter(([key]) => key.startsWith(s.id + ':')).flatMap(([, q]) => q.attempts)
    const accuracy = attempts.length ? attempts.filter(a => a.correct).length / attempts.length : 0
    const station = p.stations[s.id]
    const mastery = { new: 0, learning: 0.5, mastered: 1 }[station?.state ?? 'new']
    const card = p.cards['st:' + s.id]
    // 新鲜度按 FSRS 预计回忆概率计分；从未复习为 0。
    const freshness = card && card.state !== State.New && card.last_review
      ? scheduler.get_retrievability(card, now, false) : 0
    // 站分 = 正确率 × 0.5 + 掌握状态 × 0.3 + 新鲜度 × 0.2；各维度取所属站均分，升序即薄弱优先。
    return [s.order, accuracy * 0.5 + mastery * 0.3 + freshness * 0.2]
  }))
  return (Object.keys(dimensionLabels) as DimensionKey[]).map(key => {
    const stationOrders = stations.filter(s => s.dimensions.includes(key)).map(s => s.order)
    const total = stationOrders.reduce((sum, order) => sum + (scores.get(order) ?? 0), 0)
    return { key, label: dimensionLabels[key], stationOrders, score: stationOrders.length ? total / stationOrders.length : 0 }
  }).sort((a, b) => a.score - b.score)
}
export const weakDimensions = () => dimensions(loadProgress(), new Date())

export function getTodayPlan(limit = 6): PlanItem[] {
  const p = loadProgress()
  const now = new Date()
  const items = new Map<string, PlanItem>(dueCards(p, now).map(c => [c.key, { ...c, reason: 'due' }]))
  const stations = stationList()
  function add(s: StationSummary, reason: 'weak' | 'new') {
    const key = 'st:' + s.id
    if (!items.has(key)) items.set(key, { key, type: 'station', ref: s.id, reason })
  }
  const ranked = dimensions(p, now)
  // 有学习记录后，优先补均分最低的维度（包含并列项）；冷启动按站序。
  if (Object.keys(p.quiz).length || Object.keys(p.cards).length || Object.keys(p.stations).length) {
    for (const s of stations) {
      if (p.stations[s.id]?.state !== 'mastered' && ranked.some(d => d.score === ranked[0].score && d.stationOrders.includes(s.order))) add(s, 'weak')
    }
  }
  for (const s of stations) if ((p.stations[s.id]?.state ?? 'new') === 'new') add(s, 'new')
  return [...items.values()].slice(0, Math.max(0, limit))
}

export function nextStation(): StationSummary | null {
  const p = loadProgress()
  return stationList().find(s => p.stations[s.id]?.state !== 'mastered') ?? null
}

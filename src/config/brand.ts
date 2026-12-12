import { useSyncExternalStore } from 'react'

export type Brand = {
  institution: string
  course: string
  cohort: string
  contact: string
  primary?: string
  filing?: string
  description: string
}

export const brand: Brand = {
  institution: '顶策科技 ATE 培训',
  course: '芯片测试与 ATE 复习',
  cohort: '2026 秋季班',
  contact: '',
  filing: '',
  description: '7 模块 59 章的芯片测试与 ATE 机台复习站：芯片原理 → 通用测试方案 → 各机台实现，含交互电路、自测与闪卡。',
}

const limits: Required<Record<keyof Brand, number>> = {
  institution: 80, course: 100, cohort: 60, contact: 160, primary: 7, filing: 100, description: 300,
}

export async function loadBrand(): Promise<Brand> {
  try {
    const res = await fetch(import.meta.env.BASE_URL + 'brand.json')
    if (!res.ok) return brand
    const data = await res.json()
    if (!data || typeof data !== 'object' || Array.isArray(data)) return brand
    const result = { ...brand }
    for (const key of Object.keys(limits) as (keyof Brand)[]) {
      const value = typeof data[key] === 'string' ? data[key].trim() : ''
      if (!value || value.length > limits[key]) continue
      if (key === 'primary' && !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value)) continue
      result[key] = value
    }
    return result
  } catch { return brand }
}

// 保留默认值，异步覆盖到达时只通知订阅品牌的组件。
let current = brand
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useBrand() {
  return useSyncExternalStore(subscribe, () => current)
}

export function applyBrand(b: Brand) {
  const { style } = document.documentElement
  if (b.primary) style.setProperty('--accent-blue', b.primary)
  else style.removeProperty('--accent-blue')
  document.title = `${b.institution} · ${b.course}`
  document.querySelector('meta[name="description"]')?.setAttribute('content', b.description)
  current = b
  listeners.forEach(listener => listener())
}

import { lazy, type ComponentType } from 'react'

const LabFrame = lazy(() => import('./LabFrame.tsx'))
const TesterLab = lazy(() => import('./TesterLab.tsx'))
const CbitLab = lazy(() => import('./agy/CbitLab.tsx'))
const I2cLab = lazy(() => import('./agy/I2cLab.tsx'))
const KelvinLab = lazy(() => import('./agy/KelvinLab.tsx'))
const LdoDropoutLab = lazy(() => import('./agy/LdoDropoutLab.tsx'))
const OneWireLab = lazy(() => import('./agy/OneWireLab.tsx'))
const ViQuadrantLab = lazy(() => import('./agy/ViQuadrantLab.tsx'))

/**
 * 章节数据里的 lab 字段 → 组件（按需加载，调用处须包 <Suspense fallback={<LabFallback />}>）。
 * kelvin 与其余 7 张统一走 AGY 原版纸色画布（agy/ 目录），
 * pushpull 是本地 AGY 原版单文件 HTML。
 */
export const labs: Record<string, ComponentType> = {
  kelvin: KelvinLab,
  pushpull: LabFrame,
  n1: TesterLab,
  vi: ViQuadrantLab,
  ldo: LdoDropoutLab,
  cbit: CbitLab,
  i2c: I2cLab,
  onewire: OneWireLab,
}

/** 实验组件加载中的占位：淡灰卡片 + 一行小字。 */
export function LabFallback() {
  return (
    <div role="status" style={{
      height: 'clamp(220px, 40vw, 420px)', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'var(--bg-sunken)', borderRadius: 'var(--r-lg)',
      color: 'var(--text-muted)', fontSize: 'var(--fs-label)',
    }}>实验加载中…</div>
  )
}

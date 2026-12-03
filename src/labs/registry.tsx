import type { ComponentType } from 'react'
import LabFrame from './LabFrame.tsx'
import TesterLab from './TesterLab.tsx'
import CbitLab from './agy/CbitLab.tsx'
import I2cLab from './agy/I2cLab.tsx'
import KelvinLab from './agy/KelvinLab.tsx'
import LdoDropoutLab from './agy/LdoDropoutLab.tsx'
import OneWireLab from './agy/OneWireLab.tsx'
import ViQuadrantLab from './agy/ViQuadrantLab.tsx'

/**
 * 章节数据里的 lab 字段 → 组件。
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

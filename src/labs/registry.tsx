import type { ComponentType } from 'react'
import KelvinLab from './KelvinLab.tsx'
import LabFrame from './LabFrame.tsx'

export const labs: Record<string, ComponentType> = { kelvin: KelvinLab, pushpull: LabFrame }

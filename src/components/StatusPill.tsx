import { stateLabel } from '../lib/format'
import type { StationState } from '../lib/storage'
export default function StatusPill({ state }: { state: StationState }) {
  return <span className="status-pill" data-state={state}>{stateLabel(state)}</span>
}

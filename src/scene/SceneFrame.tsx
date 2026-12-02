import BookStage from './BookStage.tsx'
import type { BookStageProps } from './BookStage.tsx'
import './scene.css'

export function SceneFrame(props: BookStageProps) {
  const { stage } = props
  return (
    <div className="desk">
      <div className={'desk__canvas' + (stage === 'open' ? ' is-hidden' : '')}>
        <BookStage {...props} />
      </div>
      <div className="desk__vignette" aria-hidden="true" />
      <div className="desk__grain" aria-hidden="true" />
      <p className="desk__mark">ATE 复习台 · 2026</p>
      {stage === 'closed' && <p className="desk__hint">点击书本翻开</p>}
    </div>
  )
}

export default SceneFrame

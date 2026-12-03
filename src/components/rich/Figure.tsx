import type { ReactNode } from 'react'
import type { FigureSpec } from '../../lib/figures'
import Flow from '../../figures/Flow'
import Steps from '../../figures/Steps'
import Block from '../../figures/Block'
import Logic from '../../figures/Logic'
import Dist from '../../figures/Dist'
import Chain from '../../figures/Chain'
import Stack from '../../figures/Stack'
import Matrix from '../../figures/Matrix'
import Grid from '../../figures/Grid'
import Wave from '../../figures/Wave'
import Tree from '../../figures/Tree'

const PREFIX = /^\s*示意图\s*[·・]\s*/

function renderBody(spec: FigureSpec): ReactNode {
  switch (spec.type) {
    case 'flow':
      return <Flow spec={spec} />
    case 'steps':
      return <Steps spec={spec} />
    case 'block':
      return <Block spec={spec} />
    case 'logic':
      return <Logic spec={spec} />
    case 'dist':
      return <Dist spec={spec} />
    case 'chain':
      return <Chain spec={spec} />
    case 'stack':
      return <Stack spec={spec} />
    case 'matrix':
      return <Matrix spec={spec} />
    case 'grid':
      return <Grid spec={spec} />
    case 'wave':
      return <Wave spec={spec} />
    case 'tree':
      return <Tree spec={spec} />
    default:
      return null
  }
}

/** 图卡外壳：按 spec.type 分发到具体图元，并渲染图注。 */
export default function Figure({ spec }: { spec: FigureSpec }) {
  const body = renderBody(spec)
  if (!body) return null
  const text = spec.caption.replace(PREFIX, '')
  return (
    <figure className="fig-card" aria-label={spec.aria} data-fig={spec.id} data-fig-type={spec.type}>
      {body}
      <figcaption>
        <span className="fig-k">示意图</span>
        <span className="fig-t">{text}</span>
      </figcaption>
    </figure>
  )
}

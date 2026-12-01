import { loadConflicts } from '../../lib/data'
import TextBlock from '../components/TextBlock'
import ShortList from '../components/ShortList'
import { useResource } from '../lib/data'

const labels = { closed: '已核实', partial: '部分核实', open: '待确认' }
export default function Conflicts() {
  const { value, error } = useResource(loadConflicts)
  return <article className="v-reader"><h1>冲突与原厂定论</h1>
    {!value && <p role="status">{error ? '定论读取失败，请刷新重试。' : '正在读取定论…'}</p>}
    {value?.conflicts.map(({ id, title, question, resolution }) =>
      <details className="v-section" key={id}><summary>{title} · {labels[resolution.state]}</summary>
        <TextBlock text={question.replace(/第\s*\d+\s*站/g, '本节资料')} />
        <h3>结论</h3><TextBlock text={resolution.conclusion} />
        <h3>原厂依据</h3><ShortList items={resolution.evidence} ordered={false} />
        {resolution.stillOpen && <><h3>待确认</h3><TextBlock text={resolution.stillOpen} /></>}
      </details>)}</article>
}

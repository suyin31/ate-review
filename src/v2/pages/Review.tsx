import { useCallback, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Rating, type Grade } from 'ts-fsrs'
import { useCatalog } from '../AppShell'
import { detail, isDue, rateModule, useResource, type Entry } from '../lib/data'
import Takeaway from '../components/Takeaway'
import TextBlock from '../components/TextBlock'
import NotFound from './NotFound'

const grades: [Grade, string][] = [[Rating.Again, '重来'], [Rating.Hard, '困难'], [Rating.Good, '记得'], [Rating.Easy, '轻松']]

function Card({ entry, next }: { entry: Entry; next: () => void }) {
  const [shown, setShown] = useState(false)
  const [failed, setFailed] = useState(false)
  const { value, error } = useResource(useCallback(() => detail(entry.id), [entry.id]))
  const answer = value?.blocks.find(block => block.type === 'takeaway')
  return <section className="v-card"><small>{entry.title}</small><h2>{entry.question}</h2>
    {!shown ? <button className="primary-action" onClick={() => setShown(true)}>查看答案</button> :
      <>{answer?.type === 'takeaway' ? <Takeaway text={answer.text} /> : <TextBlock text={value || error ? '请对照模块原文复习。' : '正在读取答案…'} />}
        <Link to={'/modules/' + entry.id}>查看模块原文</Link>
        <div className="actions">{grades.map(([grade, label]) => <button key={grade} className="secondary-action"
          onClick={() => { if (rateModule(entry.id, grade)) next(); else setFailed(true) }}>{label}</button>)}</div>
        {failed && <p role="alert">评分保存失败，请重试。</p>}</>}
  </section>
}

function Session({ entries }: { entries: Entry[] }) {
  const [queue] = useState(entries)
  const [index, setIndex] = useState(0)
  const entry = queue[index]
  return <article className="v-reader"><h1>复习</h1>{entry ? <>
    <p>{index + 1} / {queue.length}</p><Card key={entry.id} entry={entry} next={() => setIndex(i => i + 1)} /></> :
    <><TextBlock text={queue.length ? '本轮复习已完成。' : '目前没有到期卡片。也可以从模块页开始复习。'} /><Link to="/">返回学习首页</Link></>}</article>
}

export default function Review() {
  const { modules } = useCatalog()
  const [params] = useSearchParams()
  const scope = params.get('scope')
  const entries = modules.filter(m => scope === null ? isDue(m.id) : m.id === scope)
  if (scope !== null && !entries.length) return <NotFound />
  return <Session key={scope ?? 'all'} entries={entries} />
}

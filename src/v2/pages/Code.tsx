import { Link, useParams } from 'react-router-dom'
import { loadCodeSnippets } from '../../lib/data'
import TextBlock from '../components/TextBlock'
import { useResource } from '../lib/data'
import NotFound from './NotFound'

export default function Code() {
  const { id } = useParams()
  const { value, error } = useResource(loadCodeSnippets)
  if (!value) return <p role="status">{error ? '代码读取失败，请刷新重试。' : '正在读取代码…'}</p>
  if (!id) return <><h1>代码与函数</h1><div className="v-modules">{value.map(item =>
    <Link className="v-card" key={item.id} to={'/code/' + item.id}><small>{item.lang}</small><h2>{item.title}</h2></Link>)}</div></>
  const item = value.find(row => row.id === id)
  if (!item) return <NotFound />
  return <article className="v-reader"><Link to="/code">返回代码与函数</Link><h1>{item.title}</h1>
    {typeof item.plain === 'string' && <TextBlock text={item.plain} />}
    <pre className="v-card v-source" tabIndex={0} aria-label={item.lang}>{item.code}</pre></article>
}

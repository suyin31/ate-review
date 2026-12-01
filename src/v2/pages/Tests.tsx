import { Link, useParams } from 'react-router-dom'
import { loadTestItems } from '../../lib/data'
import TextBlock from '../components/TextBlock'
import ShortList from '../components/ShortList'
import { useResource } from '../lib/data'
import NotFound from './NotFound'

export default function Tests() {
  const { id } = useParams()
  const { value, error } = useResource(loadTestItems)
  if (!value) return <p role="status">{error ? '测试项读取失败，请刷新重试。' : '正在读取测试项…'}</p>
  if (!id) return <><h1>测试项</h1><div className="v-modules">{value.map(item =>
    <Link className="v-card" key={item.id} to={'/tests/' + item.id}><h2>{item.name}</h2><TextBlock text={item.why} /></Link>)}</div></>
  const item = value.find(row => row.id === id)
  if (!item) return <NotFound />
  return <article className="v-reader"><Link to="/tests">返回测试项</Link><h1>{item.name}</h1>
    <h2>测试目的</h2><TextBlock text={item.why} /><h2>测量方法</h2><TextBlock text={item.how} />
    <h2>判据</h2><TextBlock text={item.criteria} /><h2>易错点</h2><ShortList ordered={false} items={item.pitfalls} /></article>
}

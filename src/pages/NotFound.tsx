import { Link } from 'react-router-dom'
import EmptyState from '../components/EmptyState'
import { useDocumentTitle } from '../components/useDocumentTitle'

export default function NotFound() {
  useDocumentTitle('找不到这一页')
  return <EmptyState title="找不到这一页" description="地址可能有误，请回首页选择项目阶段。"><Link to="/">返回首页</Link></EmptyState>
}

import { Link } from 'react-router-dom'
import TextBlock from '../components/TextBlock'

export default function NotFound() {
  return <article className="v-reader"><h1>404 · 页面未找到</h1>
    <TextBlock text="请检查地址，或返回学习目录。" /><Link to="/">返回首页</Link></article>
}

import { useNavigate } from 'react-router-dom'
import type { HomeState } from '../pages/Home'
/** 左上角「合上 · 回到书桌」：回首页并让 Home 切到书桌模式 */
export default function DeskBack() {
  const navigate = useNavigate()
  return <button type="button" className="v-desk-back" onClick={() => navigate('/', { state: { desk: true } satisfies HomeState })}>← 合上 · 回到书桌</button>
}

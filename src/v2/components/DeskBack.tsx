import { useNavigate } from 'react-router-dom'
import type { HomeState } from '../pages/Home'
const Book = () => <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden><path d="M8 3.5C6.5 2.5 4.5 2.2 2 2.5v10c2.5-.3 4.5 0 6 1 1.5-1 3.5-1.3 6-1v-10c-2.5-.3-4.5 0-6 1Zm0 0v10" strokeLinejoin="round" /></svg>
/** 左上角「合上书本」：回首页并让 Home 切到书桌模式 */
export default function DeskBack({ label = '合上书本', className = 'v-desk-back', icon = true }: { label?: string; className?: string; icon?: boolean }) {
  const navigate = useNavigate()
  return <button type="button" className={className} onClick={() => navigate('/', { state: { desk: true } satisfies HomeState })}>{icon && <Book />}{label}</button>
}

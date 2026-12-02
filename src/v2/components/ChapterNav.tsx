import DeskBack from './DeskBack'
import './apple-reader.css'
const cn = '零一二三四五六七八九十'
export const chapterLabel = (n: number) => '第' + (n <= 10 ? cn[n] : n < 20 ? '十' + cn[n - 10] : String(n)) + '章'
/** 章节页 / 模块页共用的 48px 粘性顶栏 */
export default function ChapterNav({ crumb }: { crumb: string }) {
  return <header className="ap-nav"><DeskBack /><span className="ap-crumb">{crumb}</span><span className="ap-nav-side" aria-hidden /></header>
}

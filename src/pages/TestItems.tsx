import { useEffect } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import type { ShellData } from '../components/AppShell'
import { AskAiButton, excerptOf } from '../components/aiContext'
import { LoadContent } from '../components/StudyContent'
import { useDocumentTitle } from '../components/useDocumentTitle'
import { loadTestItems } from '../lib/data'
import type { TestItem } from '../types'

const BASE = import.meta.env.BASE_URL

export default function TestItems() {
  useDocumentTitle('测试项')
  return <article className="study study-wide">
    <section className="intro-grid"><div>
      <p className="location-label">测试项讲解</p><h1>测试项</h1>
      <p className="station-body">为什么测比怎么测更重要。每张卡先讲这一项测的是芯片的什么物理特性、漏测会放走哪种失效，
        再讲机台上怎么接线和加激励、按什么判据分 bin，最后是同学踩过的坑。判据以老师与 datasheet 为准。</p>
    </div><figure className="hero-image"><img src={BASE + 'assets/card-testitem.png'} width={1672} height={941}
      style={{ aspectRatio: '16/9', objectFit: 'cover' }} alt="测试项卡片示意：从激励、测量到判据" loading="lazy"/></figure></section>
    <LoadContent load={loadTestItems}>{items => <ItemList items={items}/>}</LoadContent>
  </article>
}

function ItemList({ items }: { items: TestItem[] }) {
  const { stations } = useOutletContext<ShellData>()
  const [params] = useSearchParams()
  const target = params.get('id')
  useEffect(() => {
    if (target) document.getElementById('ti-' + target)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [target])
  return <ol className="card-list">{items.map(t => <li key={t.id} id={'ti-' + t.id} className="card" data-current={t.id === target || undefined}>
    <h2 className="card-title"><span className="card-id">{t.id}</span>{t.name}</h2>
    <section><h3>为什么测 · 会漏掉什么失效</h3><p className="station-body">{t.why}</p></section>
    <section><h3>怎么测</h3><p>{t.how}</p></section>
    <section><h3>判据</h3><p>{t.criteria}</p></section>
    {!!t.pitfalls.length && <section><h3>踩坑</h3><ul className="bullet-list">{t.pitfalls.map(p => <li key={p}>{p}</li>)}</ul></section>}
    <div className="study-meta">关联站：{t.relatedStationOrders.length ? t.relatedStationOrders.map(n => {
      const s = stations.find(st => st.order === n)
      return <Link key={n} to={'/station/' + n}>{s ? s.title : '第 ' + n + ' 站'}</Link>
    }) : <span>暂无</span>}
      <AskAiButton context={{ kind: 'testitem', id: t.id, label: t.name, excerpt: excerptOf('为什么测：' + t.why, '怎么测：' + t.how, '判据：' + t.criteria, ...t.pitfalls) }}/></div>
  </li>)}</ol>
}

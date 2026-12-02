import { useEffect } from 'react'
import { useParams } from 'react-router-dom'
import TopBar from '../app/TopBar.tsx'
import { labs } from '../labs/registry.tsx'
import './reader.css'

const meta: Record<string, { title: string; sub: string }> = {
  pushpull: { title: '推挽输出 vs 开漏输出', sub: '切模式、拖上拉电阻，看总线和波形怎么变' },
  kelvin: { title: '二线 vs 四线 Kelvin', sub: '拖引线电阻与负载电流，看表读数差多少' },
}

export default function LabPage() {
  const { labId = '' } = useParams()
  const Lab = labs[labId]
  const info = meta[labId]

  useEffect(() => {
    document.title = (info ? info.title + ' · ' : '') + 'ATE 复习台'
  }, [info])

  return (
    <div className="lab-page">
      <TopBar title="交互电路演示" />
      <div style={{ maxWidth: 900, margin: '0 auto', padding: '24px 20px 100px' }}>
        {Lab && info ? (
          <>
            <h1 style={{ margin: 0, fontSize: 30, fontWeight: 600, lineHeight: 1.3 }}>{info.title}</h1>
            <p style={{ margin: '8px 0 28px', fontSize: 15, color: 'var(--ink-3)' }}>{info.sub}</p>
            <div className="lab-card" style={{ border: '1px solid var(--line)', borderRadius: 18, overflow: 'hidden', background: '#fff' }}>
              <Lab />
            </div>
            <p style={{ marginTop: 20, fontSize: 13, color: 'var(--ink-3)' }}>
              这是样板里的两张交互电路，正式版每章正文内直接嵌入
            </p>
          </>
        ) : (
          <p style={{ fontSize: 15, color: 'var(--ink-3)' }}>没有找到这个演示</p>
        )}
      </div>
    </div>
  )
}

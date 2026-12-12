import { pad2 } from '../../lib/catalog.ts'

const steps = [
  { name: '芯片', icon: 'M-10-10H10V10H-10Z M-5-5H5V5H-5Z M-5-14V-10 M0-14V-10 M5-14V-10 M-5 10V14 M0 10V14 M5 10V14 M-14-5H-10 M-14 0H-10 M-14 5H-10 M10-5H14 M10 0H14 M10 5H14' },
  { name: '探针/工位', icon: 'M-14-12H14V-8H-14Z M-9-8V-2L-5 5 M0-8V5 M9-8V-2L5 5 M-10 7H10V11H-10Z M-15 11H15' },
  { name: '测试项', icon: 'M-14-11H14V11H-14Z M-14 1H-7V-5H0V5H7V1H14 M0 11V15 M-6 15H6' },
  { name: '数据判定', icon: 'M-13-12V12H14 M-9 8V2H-5V8Z M-2 8V-2H2V8Z M5 8V-5H9V8Z M2-10L6-6L14-14' },
]

export default function LearningLoop() {
  return (
    <svg className="learning-loop" viewBox="0 0 400 120" role="img"
      aria-label="学习循环：芯片、探针与工位、测试项、数据判定">
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path d="M58 60H142 M158 60H242 M258 60H342" opacity=".55" />
        {steps.map(({ name, icon }, i) => (
          <g key={name} transform={`translate(${50 + i * 100} 60)`}>
            <path d={icon} transform="translate(0 -31)" />
            <g fill="currentColor" stroke="none" textAnchor="middle">
              <circle r="3.5" style={{ animationDelay: `${i * 2}s` }} />
              <text y="22" className="num" fontSize="11">{pad2(i + 1)}</text>
              <text y="42" fontSize="14">{name}</text>
            </g>
          </g>
        ))}
      </g>
    </svg>
  )
}

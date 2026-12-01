import { useState } from 'react'
export default function Code({ code, language }: { code: string; language?: string }) {
  const [feedback, setFeedback] = useState('')
  async function copy() {
    try { await navigator.clipboard.writeText(code); setFeedback('已复制') }
    catch { setFeedback('请选中代码手动复制') }
  }
  return <div className="code-panel"><header><span>{language ?? '代码'}</span><span role="status">{feedback}</span><button onClick={copy}>复制</button></header>
    <pre tabIndex={0}><code>{code.split('\n').map((line, i) => <span className="code-line" key={i}><span className="line-no" aria-hidden="true">{i+1}</span>{line}{'\n'}</span>)}</code></pre>
  </div>
}

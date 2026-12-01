import { useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import type { ChangeEvent } from 'react'
import { AiError, chatStream, presets } from '../lib/ai'
import { exportProgress, importProgress, loadAiSettings, loadProgress, PROGRESS_KEY, saveAiSettings } from '../lib/storage'
import type { AiSettings } from '../lib/storage'
import type { ShellData } from '../components/AppShell'
import { useDocumentTitle } from '../components/useDocumentTitle'

const presetNames: Record<AiSettings['preset'], string> = {
  openai: 'OpenAI', deepseek: 'DeepSeek', anthropic: 'Anthropic', custom: '自定义中转（OpenAI 兼容）',
}
const presetKeys = Object.keys(presetNames) as AiSettings['preset'][]
const isPreset = (v: string): v is AiSettings['preset'] => (presetKeys as string[]).includes(v)
const same = (a: AiSettings, b: AiSettings) => JSON.stringify(a) === JSON.stringify(b)

export default function Settings() {
  useDocumentTitle('设置')
  return <article className="study"><p className="location-label">设置</p><h1>设置</h1>
    <AiCard/>
    <DataCard/>
    <AboutCard/>
  </article>
}

export function AiCard() {
  const [saved, setSaved] = useState(loadAiSettings)
  const [form, setForm] = useState(saved)
  const [showKey, setShowKey] = useState(false)
  const [message, setMessage] = useState('')
  const [test, setTest] = useState<{ state: 'idle' | 'running' | 'ok' | 'fail'; text: string }>({ state: 'idle', text: '' })
  const abort = useRef<AbortController | null>(null)
  const dirty = !same(form, saved)
  const set = (patch: Partial<AiSettings>) => { setForm(f => ({ ...f, ...patch })); setMessage('') }

  function pickPreset(e: ChangeEvent<HTMLSelectElement>) {
    const preset = e.target.value
    if (!isPreset(preset)) return
    // 换预设只换地址和模型；已填的 Key 保留。自定义中转没有默认值，沿用当前填写。
    const d = presets[preset]
    set({ preset, baseUrl: d.baseUrl || form.baseUrl, model: d.model || form.model })
  }
  function urlProblem(url: string) {
    if (!url.trim()) return ''
    try {
      const u = new URL(url.trim())
      return ['http:', 'https:'].includes(u.protocol) ? '' : 'Base URL 要以 http:// 或 https:// 开头'
    } catch { return 'Base URL 格式不对，例：https://api.deepseek.com/v1' }
  }
  function save() {
    const problem = urlProblem(form.baseUrl)
    if (problem) { setMessage(problem); return }
    const next = { ...form, baseUrl: form.baseUrl.trim(), model: form.model.trim(), apiKey: form.apiKey.trim() }
    saveAiSettings(next)
    setSaved(next)
    setForm(next)
    setMessage('已保存，AI 助教下次提问就用这套设置。')
  }
  function clearKey() {
    const next = { ...saved, apiKey: '' }
    saveAiSettings(next)
    setSaved(next)
    setForm(f => ({ ...f, apiKey: '' }))
    setTest({ state: 'idle', text: '' })
    setMessage('Key 已从这个浏览器里删除。')
  }
  async function runTest() {
    const problem = urlProblem(form.baseUrl)
    if (problem) { setTest({ state: 'fail', text: problem }); return }
    if (!form.model.trim()) { setTest({ state: 'fail', text: '先填模型名' }); return }
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    const timer = setTimeout(() => controller.abort(), 20_000)
    setTest({ state: 'running', text: '' })
    const start = performance.now()
    let reply = ''
    try {
      // 用表单里当前的值测试，不必先保存。
      await chatStream({ messages: [{ role: 'user', content: 'ping' }], signal: controller.signal,
        settings: { ...form, baseUrl: form.baseUrl.trim(), model: form.model.trim(), apiKey: form.apiKey.trim() },
        onDelta: d => { reply += d } })
      const ms = Math.round(performance.now() - start)
      const head = reply.trim().slice(0, 40)
      setTest({ state: 'ok', text: '连通，耗时 ' + ms + ' ms · 返回：' + (head ? head + (reply.trim().length > 40 ? '…' : '') : '（空回复）') })
    } catch (e) {
      const text = e instanceof AiError && e.kind === 'aborted' ? '20 秒没有响应，检查地址或网络' : e instanceof Error ? e.message : '连接失败'
      setTest({ state: 'fail', text })
    } finally {
      clearTimeout(timer)
      if (abort.current === controller) abort.current = null
    }
  }

  return <section className="card settings-card" aria-labelledby="ai-card-title">
    <h2 id="ai-card-title" className="card-title">AI 助教</h2>
    <p className="muted">Key 只存在你自己浏览器的 localStorage，不上传任何服务器；请求由浏览器直连你填的地址。</p>
    <div className="form-grid">
      <label className="field"><span>服务商预设</span>
        <select className="text-input" value={form.preset} onChange={pickPreset}>
          {presetKeys.map(k => <option key={k} value={k}>{presetNames[k]}</option>)}
        </select></label>
      <label className="field"><span>Base URL</span>
        <input className="text-input" type="url" inputMode="url" autoComplete="off" spellCheck={false} value={form.baseUrl}
          placeholder="https://api.example.com/v1" onChange={e => set({ baseUrl: e.target.value })}/></label>
      <label className="field"><span>模型名</span>
        <input className="text-input" autoComplete="off" spellCheck={false} value={form.model}
          placeholder="例如 deepseek-chat" onChange={e => set({ model: e.target.value })}/></label>
      <div className="field"><label htmlFor="ai-key">API Key</label>
        <div className="key-row">
          <input id="ai-key" className="text-input" type={showKey ? 'text' : 'password'} autoComplete="off" spellCheck={false}
            value={form.apiKey} placeholder="sk-…" onChange={e => set({ apiKey: e.target.value })}/>
          <button type="button" className="secondary-action" aria-pressed={showKey} onClick={() => setShowKey(!showKey)}>{showKey ? '隐藏' : '显示'}</button>
        </div></div>
      <label className="field"><span>温度 <output className="mono">{form.temperature.toFixed(2)}</output></span>
        <input type="range" min={0} max={1} step={0.05} value={form.temperature}
          onChange={e => set({ temperature: Number(e.target.value) })}/>
        <small className="muted">越低越稳，复习问答建议 0.2–0.5。</small></label>
    </div>
    <div className="actions">
      <button type="button" className="primary-action" onClick={save} disabled={!dirty}>保存</button>
      <button type="button" className="secondary-action" onClick={runTest} disabled={test.state === 'running' || !form.apiKey.trim() || !form.baseUrl.trim()}>
        {test.state === 'running' ? '正在测试…' : '测试连接'}</button>
      <button type="button" className="text-button danger" onClick={clearKey} disabled={!saved.apiKey && !form.apiKey}>清除 Key</button>
    </div>
    <p role="status" className="muted">{message}{dirty && !message && '有改动还没保存。'}</p>
    {test.state !== 'idle' && test.state !== 'running' &&
      <p role="status" className={'test-result' + (test.state === 'fail' ? ' danger' : '')}>{test.state === 'fail' ? '连接失败：' : ''}{test.text}</p>}
    {!saved.apiKey && <p className="muted">还没接模型。填上你自己的 API，问题只在你浏览器里发出去。</p>}
  </section>
}

function DataCard() {
  const file = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const [confirming, setConfirming] = useState(false)
  function download() {
    const blob = exportProgress()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = blob.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMessage('已导出 ' + blob.name)
  }
  async function upload(f: File | undefined) {
    if (!f) return
    try {
      await importProgress(f)
      setMessage('已恢复 ' + Object.keys(loadProgress().stations).length + ' 站进度')
    } catch (e) { setMessage(e instanceof Error ? e.message : '导入失败') }
    finally { if (file.current) file.current.value = '' }
  }
  function clear() {
    localStorage.removeItem(PROGRESS_KEY)
    location.reload()
  }
  return <section className="card settings-card data-tools" aria-labelledby="data-card-title">
    <h2 id="data-card-title" className="card-title">学习数据</h2>
    <p className="muted">站点状态、复习卡片、错题和重点标记只存在这个浏览器里。换电脑前先导出，到新电脑上导入。</p>
    <div className="actions">
      <button type="button" className="secondary-action" onClick={download}>导出进度</button>
      <button type="button" className="secondary-action" onClick={() => file.current?.click()}>导入进度</button>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={e => upload(e.target.files?.[0])}/>
      {!confirming && <button type="button" className="text-button danger" onClick={() => setConfirming(true)}>清空进度</button>}
    </div>
    {confirming && <div className="confirm-row" role="alertdialog" aria-label="确认清空">
      <p>清空后站点状态、复习卡片、错题和重点标记都会删除，无法撤销。建议先导出备份。</p>
      <div className="actions"><button type="button" className="secondary-action danger" onClick={clear}>确认清空</button>
        <button type="button" className="text-button" onClick={() => setConfirming(false)}>取消</button></div>
    </div>}
    <p role="status" className="muted">{message}</p>
  </section>
}

function AboutCard() {
  const { cross, stations } = useOutletContext<ShellData>()
  return <section className="card settings-card" aria-labelledby="about-card-title">
    <h2 id="about-card-title" className="card-title">关于</h2>
    <ul className="bullet-list">
      <li>站点笔记：顶策 50 期集训课堂笔记，按 {cross.stages.length} 个项目阶段整理成 {stations.length} 站。</li>
      <li>课堂精讲：Drive 课堂录像逐段蒸馏，带时间戳。</li>
      <li>AI 助教检索：ATE 知识库原始笔记，与站点、精讲一起切片。</li>
    </ul>
    <p>资料仅供复习，判据以老师与 datasheet 为准。</p>
    <p className="muted mono">v1.0</p>
  </section>
}

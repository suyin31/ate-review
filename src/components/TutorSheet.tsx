import { useEffect, useRef, useState } from 'react'
import { search as retrieve } from '../lib/retrieval.ts'
import type { FormEvent } from 'react'
import Sheet from './Sheet.tsx'

type Props = { open: boolean, onClose: () => void }
type Config = { endpoint: string, model: string, key: string }
type Msg = { role: 'user' | 'assistant', content: string, error?: boolean }

const STORE = 'ate.v3.tutor'
const DEFAULTS: Config = { endpoint: 'https://api.openai.com/v1', model: 'gpt-4o-mini', key: '' }
const SYSTEM = '你是一位耐心的芯片测试（ATE）助教，面向初学者。用简体中文回答，先给结论，再用通俗的话解释，必要时举例或列步骤。优先依据下面提供的「当前章节正文」和「资料片段」作答；资料里没有的内容要明确说明是你的补充。不确定时直接说不确定，不要编造数据或型号参数。'

function loadConfig(): Config | null {
  try {
    const raw = localStorage.getItem(STORE)
    if (!raw) return null
    const c = { ...DEFAULTS, ...JSON.parse(raw) } as Config
    return c.key ? c : null
  } catch { return null }
}

function humanError(status: number, detail: string) {
  if (status === 401 || status === 403) return 'API Key 不对或没有权限，点「设置」检查一下。'
  if (status === 404) return '找不到这个接口或模型，检查接口地址和模型名。'
  if (status === 429) return '请求太频繁或额度用完了，稍等一会再试。'
  if (status === 400) return '请求被拒绝了' + (detail ? `：${detail}` : '，可能是模型名不对。')
  if (status >= 500) return 'AI 服务暂时不可用，过一会再试。'
  return `请求失败（${status}）` + (detail ? `：${detail}` : '')
}

export default function TutorSheet({ open, onClose }: Props) {
  const [config, setConfig] = useState<Config | null>(loadConfig)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<Config>(() => loadConfig() ?? DEFAULTS)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [msgs, busy])

  useEffect(() => () => abortRef.current?.abort(), [])

  const showForm = !config || editing

  const save = (e: FormEvent) => {
    e.preventDefault()
    const c: Config = {
      endpoint: (form.endpoint.trim() || DEFAULTS.endpoint).replace(/\/+$/, ''),
      model: form.model.trim() || DEFAULTS.model,
      key: form.key.trim(),
    }
    if (!c.key) return
    try { localStorage.setItem(STORE, JSON.stringify(c)) } catch { /* Storage unavailable */ }
    setConfig(c); setForm(c); setEditing(false)
  }

  const send = async () => {
    const q = input.trim()
    if (!q || busy || !config) return
    setInput('')
    setMsgs(m => [...m, { role: 'user', content: q }])
    setBusy(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    try {
      const article = document.querySelector('article')?.textContent?.slice(0, 3000) ?? ''
      let snippets = ''
      try {
        const chunks = await retrieve(q, 4)
        snippets = chunks.map((c, i) => `[${i + 1}] ${c.chapter} ${c.section}\n${c.text}`).join('\n\n')
      } catch { /* 检索失败时只用正文 */ }
      const system = [SYSTEM,
        article && `\n\n【当前章节正文】\n${article}`,
        snippets && `\n\n【资料片段】\n${snippets}`].filter(Boolean).join('')
      let res: Response
      try {
        res = await fetch(config.endpoint + '/chat/completions', {
          method: 'POST',
          signal: ctrl.signal,
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.key },
          body: JSON.stringify({
            model: config.model,
            messages: [{ role: 'system', content: system }, { role: 'user', content: q }],
            stream: false,
          }),
        })
      } catch (err) {
        if ((err as Error).name === 'AbortError') return
        throw new Error('连不上 AI 服务。检查网络和接口地址；有些接口不允许从浏览器直接访问（跨域限制）。')
      }
      if (!res.ok) {
        let detail = ''
        try { detail = (await res.json())?.error?.message ?? '' } catch { /* not json */ }
        throw new Error(humanError(res.status, String(detail).slice(0, 120)))
      }
      let data: { choices?: { message?: { content?: string } }[] }
      try { data = await res.json() } catch { throw new Error('返回的内容看不懂，检查接口地址是否兼容 OpenAI 格式。') }
      const text = data.choices?.[0]?.message?.content?.trim()
      if (!text) throw new Error('AI 没有给出回答，换个问法再试试。')
      setMsgs(m => [...m, { role: 'assistant', content: text }])
    } catch (err) {
      setMsgs(m => [...m, { role: 'assistant', content: (err as Error).message || '出错了，再试一次。', error: true }])
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null
      setBusy(false)
    }
  }

  const clear = () => { abortRef.current?.abort(); setMsgs([]); setBusy(false) }

  return (
    <Sheet open={open} onClose={onClose} title="AI 助教"
      aside={config && !showForm && (
        <span className="tutor-actions">
          <button type="button" onClick={() => { setForm(config); setEditing(true) }}>设置</button>
          <button type="button" onClick={clear} disabled={!msgs.length}>清空</button>
        </span>
      )}
      footer={!showForm && (
        <div className="tutor-compose">
          <textarea value={input} rows={3} placeholder="问点什么，比如：这一章的 Kelvin 连接为什么要四根线？"
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send() }
            }} />
          <button type="button" className="tutor-send" onClick={() => void send()} disabled={busy || !input.trim()} aria-label="发送">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M7 12V2M2.5 6.5L7 2l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      )}>
      {showForm ? (
        <form className="tutor-form" onSubmit={save}>
          <label><span>接口地址</span>
            <input value={form.endpoint} onChange={e => setForm({ ...form, endpoint: e.target.value })} placeholder={DEFAULTS.endpoint} spellCheck={false} />
          </label>
          <label><span>模型</span>
            <input value={form.model} onChange={e => setForm({ ...form, model: e.target.value })} placeholder={DEFAULTS.model} spellCheck={false} />
          </label>
          <label><span>API Key</span>
            <input type="password" value={form.key} onChange={e => setForm({ ...form, key: e.target.value })} placeholder="sk-..." autoComplete="off" />
          </label>
          <div className="tutor-form-actions">
            {config && <button type="button" className="tutor-cancel" onClick={() => setEditing(false)}>取消</button>}
            <button type="submit" className="tutor-save" disabled={!form.key.trim()}>保存</button>
          </div>
          <p className="tutor-note">Key 只存在这台设备的浏览器里，不上传任何服务器</p>
        </form>
      ) : (
        <div className="tutor-list" ref={listRef}>
          {msgs.length === 0 && <p className="tutor-empty">会结合你正在看的这一章回答问题。</p>}
          {msgs.map((m, i) => (
            <div key={i} className={'tutor-msg tutor-' + m.role + (m.error ? ' is-error' : '')}>{m.content}</div>
          ))}
          {busy && <div className="tutor-msg tutor-assistant tutor-typing" aria-label="正在回答"><i /><i /><i /></div>}
        </div>
      )}
    </Sheet>
  )
}

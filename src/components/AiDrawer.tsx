import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AiError, buildPrompt, chatStream } from '../lib/ai'
import type { Message } from '../lib/ai'
import { retrieve } from '../lib/rag'
import type { RetrievalContext, RetrievedChunk } from '../lib/rag'
import { loadAiSettings } from '../lib/storage'
import { contextKey, kindLabels } from './aiContext'
import type { AiPageContext } from './aiContext'
import Markdown from './Markdown'

type Status = 'retrieving' | 'streaming' | 'done' | 'stopped' | 'error' | 'config'
interface ChatMessage { id: number; role: 'user' | 'assistant'; content: string; refs?: RetrievedChunk[]; status?: Status; error?: string; question?: string }

const suggestions = ['开尔文四线连接为什么能消掉线阻误差？', 'LDO 的压差测试要注意什么？', '开短路测试一般怎么判 bin？']

// 检索块的 sourceId 决定能跳到哪一页；知识库原文没有页面，只展示摘要。
function refLink(c: RetrievedChunk): string | null {
  const id = c.sourceId
  let m: RegExpMatchArray | null
  if ((m = id.match(/^S(\d+)$/))) return '/station/' + Number(m[1])
  if (/^D\d+$/.test(id)) return '/distill/' + id
  if (/^C\d+$/.test(id)) return '/conflicts?id=' + id
  if (/^TI\d+$/.test(id)) return '/test-items?id=' + id
  if (/^K\d+$/.test(id)) return '/code?id=' + id
  return null
}

function retrievalContext(contexts: AiPageContext[]): RetrievalContext {
  const out: RetrievalContext = {}
  for (const c of contexts) {
    if (c.kind === 'station') out.stationOrder = Number(c.id.replace(/^S/, ''))
    else if (c.kind === 'testitem') out.testItemId = c.id
    else out.codeId = c.id
  }
  return out
}
const describe = (contexts: AiPageContext[]) => contexts.map(c =>
  kindLabels[c.kind] + ' ' + c.id + ' · ' + c.label + (c.excerpt ? '\n' + c.excerpt : '')).join('\n\n') || undefined

// 只带最近 4 轮完整问答，保证 user/assistant 交替，Anthropic 也能接受。
function history(messages: ChatMessage[]): Message[] {
  const pairs: Message[][] = []
  for (let i = 0; i < messages.length - 1; i++) {
    const q = messages[i], a = messages[i + 1]
    if (q.role === 'user' && a.role === 'assistant' && a.status === 'done' && a.content.trim())
      pairs.push([{ role: 'user', content: q.content }, { role: 'assistant', content: a.content }])
  }
  return pairs.slice(-4).flat()
}

export default function AiDrawer({ open, onClose, contexts, onDismiss }: {
  open: boolean; onClose: () => void; contexts: AiPageContext[]; onDismiss: (key: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const abort = useRef<AbortController | null>(null)
  const nextId = useRef(1)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [configured, setConfigured] = useState(true)
  const navigate = useNavigate()

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      const s = loadAiSettings()
      setConfigured(!!s.apiKey.trim() && !!s.baseUrl.trim())
      requestAnimationFrame(() => input.current?.focus())
    } else if (!open && d.open) d.close()
  }, [open])
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }) }, [messages])
  useEffect(() => () => abort.current?.abort(), [])

  async function send(text = draft) {
    const question = text.trim()
    if (!question || busy) return
    const uid = nextId.current++, aid = nextId.current++
    const past = history(messages)
    setDraft('')
    setBusy(true)
    setMessages(ms => [...ms, { id: uid, role: 'user', content: question },
      { id: aid, role: 'assistant', content: '', status: 'retrieving', question }])
    const update = (patch: Partial<ChatMessage> | ((m: ChatMessage) => Partial<ChatMessage>)) =>
      setMessages(ms => ms.map(m => m.id === aid ? { ...m, ...(typeof patch === 'function' ? patch(m) : patch) } : m))
    const controller = new AbortController()
    abort.current = controller
    try {
      let refs: RetrievedChunk[]
      try { refs = await retrieve(question, { k: 5, context: retrievalContext(contexts) }) }
      catch { throw new Error('检索资料没加载出来，检查网络后再发一次') }
      if (controller.signal.aborted) throw new AiError('aborted', '已停止回答')
      update({ refs })
      const settings = loadAiSettings()
      if (!settings.apiKey.trim() || !settings.baseUrl.trim()) {
        setConfigured(false)
        update({ status: 'config' })
        return
      }
      update({ status: 'streaming' })
      const [system, user] = buildPrompt(question, refs, describe(contexts))
      await chatStream({ messages: [system, ...past, user], settings, signal: controller.signal,
        onDelta: delta => update(m => ({ content: m.content + delta })) })
      update({ status: 'done' })
    } catch (e) {
      if (e instanceof AiError && e.kind === 'aborted') update({ status: 'stopped' })
      else if (e instanceof AiError && e.kind === 'config') update({ status: 'config' })
      else update({ status: 'error', error: e instanceof Error ? e.message : '出错了，再发一次试试' })
    } finally {
      if (abort.current === controller) abort.current = null
      setBusy(false)
    }
  }

  function clear() {
    abort.current?.abort()
    setMessages([])
    input.current?.focus()
  }
  function keyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    }
  }
  function backdrop(e: MouseEvent<HTMLDialogElement>) {
    const d = dialog.current
    if (!d || e.target !== d) return
    const r = d.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose()
  }
  const openSettings = () => { onClose(); navigate('/settings') }

  return <dialog ref={dialog} className="ai-drawer" aria-labelledby="ai-drawer-title" onClose={onClose} onClick={backdrop}>
    <header className="ai-head">
      <div className="ai-title"><h2 id="ai-drawer-title">AI 助教</h2>
        <button type="button" className="text-button" onClick={clear} disabled={!messages.length}>清空</button>
        <button type="button" className="icon-button" onClick={onClose} aria-label="关闭 AI 助教">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>
        </button>
      </div>
      {contexts.length ? <ul className="ai-chips" aria-label="当前上下文">{contexts.map(c => <li key={contextKey(c)} className="ai-chip">
        <span>{kindLabels[c.kind]} · {c.label}</span>
        <button type="button" onClick={() => onDismiss(contextKey(c))} aria-label={'不带上「' + c.label + '」'}>
          <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>
        </button>
      </li>)}</ul> : <p className="ai-hint">没有带入页面。在站点、测试项、代码页点「问 AI」可以就那一页提问。</p>}
    </header>

    <div className="ai-log" ref={log} aria-live="polite">
      {messages.length ? messages.map(m => m.role === 'user'
        ? <div key={m.id} className="ai-msg" data-role="user"><p>{m.content}</p></div>
        : <div key={m.id} className="ai-msg" data-role="assistant">
          {m.status === 'retrieving' && <p role="status" className="muted">正在翻资料…</p>}
          {m.status === 'streaming' && !m.content && <p role="status" className="muted">资料找到了，正在组织回答…</p>}
          {m.content && <Markdown>{m.content}</Markdown>}
          {m.status === 'stopped' && <p className="muted">（已停止）</p>}
          {m.status === 'error' && <div className="ai-error"><p className="danger">{m.error}</p>
            <button type="button" className="text-button" onClick={() => { setDraft(m.question ?? ''); input.current?.focus() }}>把问题放回输入框</button></div>}
          {m.status === 'config' && <div className="ai-error"><p>先去设置里填 API Base 与 Key。Key 只存在你自己的浏览器里。</p>
            {!!m.refs?.length && <p className="muted">检索到的资料先列在下面，可以点开看。</p>}
            <button type="button" className="secondary-action" onClick={openSettings}>打开设置</button></div>}
          {!!m.refs?.length && <Refs refs={m.refs} onNavigate={onClose}/>}
          {m.status === 'done' && m.refs?.length === 0 && <p className="muted ai-note">这次没检索到相关资料，回答仅供参考，判据以老师与 datasheet 为准。</p>}
        </div>) : <div className="ai-empty">
          <p>问题会先在 29 站笔记、25 篇课堂精讲和知识库里检索，再把最相关的 5 段交给模型回答，回答里的 [1][2] 对应下方引用。</p>
          {!configured && <p className="muted">还没接模型。填上你自己的 API，问题只在你浏览器里发出去。<button type="button" className="text-button" onClick={openSettings}>打开设置</button></p>}
          <ul className="ai-suggest">{suggestions.map(s => <li key={s}><button type="button" className="text-button" onClick={() => send(s)}>{s}</button></li>)}</ul>
        </div>}
    </div>

    <form className="ai-input" onSubmit={e => { e.preventDefault(); send() }}>
      <textarea ref={input} value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={keyDown} rows={3}
        placeholder="问点什么，Enter 发送，Shift + Enter 换行" aria-label="向 AI 助教提问"/>
      <div className="actions">
        <small className="muted">资料仅供复习，判据以老师与 datasheet 为准。</small>
        {busy ? <button type="button" className="secondary-action" onClick={() => abort.current?.abort()}>停止</button>
          : <button type="submit" className="primary-action" disabled={!draft.trim()}>发送</button>}
      </div>
    </form>
  </dialog>
}

function Refs({ refs, onNavigate }: { refs: RetrievedChunk[]; onNavigate: () => void }) {
  const [shown, setShown] = useState<number | null>(null)
  const current = shown === null ? undefined : refs[shown]
  const link = current && refLink(current)
  return <div className="ai-refs">
    <ul className="ai-chips" aria-label="引用资料">{refs.map((r, i) => <li key={r.id}>
      <button type="button" className="ai-ref" aria-pressed={shown === i} aria-expanded={shown === i} onClick={() => setShown(shown === i ? null : i)}>
        <span className="card-id">[{i + 1}]</span>{r.sourceType} · {r.title}
      </button>
    </li>)}</ul>
    {current && <div className="ai-ref-text">
      <p className="study-meta"><span>{current.sourceType}</span><span>{current.title}{current.heading && ' › ' + current.heading}</span></p>
      <p>{current.text.length > 360 ? current.text.slice(0, 360) + '…' : current.text}</p>
      {link ? <Link to={link} onClick={onNavigate}>打开原文</Link> : <p className="muted">这段来自知识库原始笔记，站内没有单独页面。</p>}
    </div>}
  </div>
}

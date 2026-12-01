import { useEffect, useRef, useState } from 'react'
import { AiCard } from '../../pages/Settings'
import { retrieve, moduleWording, type RetrievedChunk } from '../../lib/rag'
import { buildPrompt, chatStream } from '../../lib/ai'
import { loadAiSettings } from '../../lib/storage'
import TextBlock from '../components/TextBlock'

export default function Tutor() {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [sources, setSources] = useState<RetrievedChunk[]>([])
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  async function ask() {
    const query = question.trim()
    if (!query || active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setAnswer('')
    setSources([])
    setStatus('正在检索课程资料…')
    try {
      const refs = await retrieve(query)
      if (controller.signal.aborted) return
      setSources(refs)
      if (!refs.length) { setStatus('没有找到相关资料，请换一个关键词。'); return }
      const settings = loadAiSettings()
      if (!settings.apiKey.trim()) { setStatus('已找到相关资料。填写模型设置后可生成回答。'); return }
      setStatus('正在生成回答…')
      await chatStream({ settings, messages: buildPrompt(query, refs), signal: controller.signal,
        onDelta: delta => setAnswer(previous => previous + delta) })
      setStatus('')
    } catch (error) {
      if (!controller.signal.aborted) setStatus(error instanceof Error ? moduleWording(error.message) : '读取失败，请重试。')
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <article className="v-reader"><h1>AI 助教</h1>
    <form className="v-card" onSubmit={event => { event.preventDefault(); void ask() }}>
      <label className="field">课程问题<textarea className="text-input" rows={3} value={question}
        onChange={event => setQuestion(event.target.value)} placeholder="开尔文四线连接如何减小线阻误差？" /></label>
      <button className="primary-action" disabled={busy || !question.trim()}>提问</button>
    </form><p role="status">{status}</p>
    {answer && <section><h2>回答</h2>{moduleWording(answer).split(/\n+/).map((line, i) => <p key={i}>{line}</p>)}</section>}
    {sources.length > 0 && <section><h2>参考资料</h2>{sources.map((source, i) =>
      <details className="v-section" key={source.id}><summary>[{i + 1}] {moduleWording(source.title)}</summary>
        <TextBlock text={moduleWording(source.text)} /></details>)}</section>}
    <details className="v-section"><summary>模型设置</summary><AiCard /></details></article>
}

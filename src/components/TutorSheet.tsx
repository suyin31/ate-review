import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { matchPath, useLocation, useNavigate } from 'react-router-dom'
import { blocks, findChapter, totalChapters } from '../lib/catalog.ts'
import {
  cancelEngineLoad, chatStream, getModelSource, getError, getProgress, getStatus, hasWebGpu, loadEngine, offProgress, unloadEngine,
  type ChatMessage, type LoadProgress, type WebStatus,
} from '../lib/browserTutor.ts'
import { answerLocal, type LocalAnswer } from '../lib/localTutor.ts'
import { search as retrieve } from '../lib/retrieval.ts'
import { CloseIcon, useIsMobile } from './Panels.tsx'
import TutorAnswer from './TutorAnswer.tsx'
import './tutor.css'

type Mode = 'local' | 'webllm' | 'api'
type Config = { endpoint: string; model: string; key: string }
type Msg = { role: 'user' | 'assistant'; content: string; error?: boolean; answer?: LocalAnswer; id?: number; streaming?: boolean }
type Threads = Record<Mode, Msg[]>
/** 浏览器 AI 面板状态：checking 检测中 / unsupported 不支持 / idle 未加载 / loading 加载中 / ready 就绪 / error 失败 */
type WebState = 'checking' | 'unsupported' | WebStatus
type Dot = 'off' | 'busy' | 'on'

const STORE = 'ate.v4.tutor'
const DEFAULTS: Config = { endpoint: 'https://api.openai.com/v1', model: 'gpt-4o-mini', key: '' }
const SYSTEM = '你是一位耐心的芯片测试（ATE）助教，面向初学者。用简体中文回答，先给结论，再用通俗的话解释，必要时举例或列步骤。优先依据下面提供的「当前章节正文」和「资料片段」作答；资料里没有的内容要明确说明是你的补充。不确定时直接说不确定，不要编造数据或型号参数。'

const WEB_SYSTEM = '你是芯片测试（ATE）助教，面向初学者，用简体中文回答。\n先给一句结论，再分点解释；能用资料原文就用原文，资料里没有的内容要说明是你的补充；不确定就说不确定，不要编造型号参数。'

/** 快捷提问「实测」卡只用能测的关键词，别的（Site、数组…）退回 LDO 压差。 */
const MEASURABLE = ['压差', 'Iq', '静态电流', '漏电流', 'OS', '门限', '阈值', '迟滞', '限流', '启动', '建立时间', '传播延迟', '真值表', '使能', '地址', '温度', '开漏', '上拉', '良率', 'Cpk', 'GRR', 'Bin', '3σ', '继电器', 'Kelvin', '线性调整率', '负载调整率', 'UVLO', 'OCP', 'PSRR']
function testQuestion(keywords: readonly string[]) {
  for (const k of keywords) {
    const hit = MEASURABLE.find(w => w.toLowerCase() === k.trim().toLowerCase())
    if (hit) return `「${hit}」怎么测？`
  }
  return 'LDO 压差怎么测？'
}

/** 把 web-llm 的英文进度文案压成一句中文状态。 */
function progressLabel(p: LoadProgress) {
  const pct = Math.round(p.progress * 100)
  const t = p.text
  if (!t) return '正在准备'
  if (/finish/i.test(t)) return '加载完成，正在启动'
  if (/from cache/i.test(t)) return `正在从浏览器缓存读取 ${pct}%`
  if (/fetch|download/i.test(t)) return `正在下载模型文件 ${pct}%`
  if (/shader|compil|gpu|init/i.test(t)) return '正在初始化'
  return `正在准备 ${pct}%`
}

/** 拼浏览器 AI 的 system prompt；tight 时缩短正文和片段，给 0.5B 模型 4K 上下文留余量。 */
async function webSystemPrompt(q: string, tight = false) {
  const page = document.querySelector('.reader-main')?.textContent?.replace(/\s+/g, ' ').trim().slice(0, tight ? 1200 : 3000) ?? ''
  let snippets = ''
  try {
    const chunks = (await retrieve(q, 4)).slice(0, tight ? 2 : 4)
    snippets = chunks.map((c, i) => `[${i + 1}] ${c.chapter} ${c.section}\n${c.text.slice(0, tight ? 250 : 400)}`).join('\n\n')
  } catch { /* 检索失败时只用当前正文 */ }
  return [WEB_SYSTEM,
    page && `\n【当前章节正文】\n${page}`,
    snippets && `\n【资料片段】\n${snippets}`].filter(Boolean).join('\n')
}

const MODES: { id: Mode; label: string }[] = [
  { id: 'local', label: '本地秒答' },
  { id: 'webllm', label: '浏览器 AI' },
  { id: 'api', label: '外部 API' },
]

const PLACEHOLDER: Record<Mode, string> = {
  local: '问一个 ATE 问题，比如：LDO 压差怎么测？',
  webllm: '先加载模型，再提问',
  api: '问点什么，比如：这一章的 Kelvin 连接为什么要四根线？',
}

type Tag = 'why' | 'test' | 'debug' | 'diff'
const TAG_LABEL: Record<Tag, string> = { why: '原理', test: '实测', debug: '排障', diff: '对比' }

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

let msgSeq = 0

type Props = { onClose: () => void; quote?: string }

export default function TutorSheet({ onClose, quote = '' }: Props) {
  const mobile = useIsMobile()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const chapterId = matchPath('/c/:chapterId', pathname)?.params.chapterId
  const chapter = findChapter(chapterId)

  const [mode, setMode] = useState<Mode>('local')
  const [config, setConfig] = useState<Config | null>(loadConfig)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<Config>(() => loadConfig() ?? DEFAULTS)
  const [threads, setThreads] = useState<Threads>({ local: [], webllm: [], api: [] })
  const [busy, setBusy] = useState<Record<Mode, boolean>>({ local: false, webllm: false, api: false })
  const [input, setInput] = useState(quote)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const prompts = [
    { label: '本章要点', question: chapter ? `${chapter.title}这一章有哪些要点？` : '学习芯片测试要先掌握哪些要点？' },
    { label: '术语速查', question: chapter?.keywords.length ? `${chapter.keywords.join('、')}分别是什么意思？` : 'ATE 是什么意思？' },
    { label: '我没看懂这段', question: '能用一个例子解释这段话吗？' },
  ]
  const fillPrompt = (question: string) => {
    setInput(quote + question)
    inputRef.current?.focus()
  }
  const [gpu, setGpu] = useState<boolean | null>(null)
  const [webStatus, setWebStatus] = useState<WebStatus>(getStatus)
  const [webProgress, setWebProgress] = useState<LoadProgress>(getProgress)
  const [webNotice, setWebNotice] = useState('')
  const [webAnnounce, setWebAnnounce] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const webAbortRef = useRef<AbortController | null>(null)
  const waitRef = useRef(0)
  const tabRefs = useRef<Record<Mode, HTMLButtonElement | null>>({ local: null, webllm: null, api: null })

  const msgs = threads[mode]
  const isBusy = busy[mode]
  const webState: WebState = mobile || gpu === false ? 'unsupported' : gpu === null ? 'checking' : webStatus

  const push = (m: Mode, msg: Msg) => setThreads(t => ({ ...t, [m]: [...t[m], msg] }))
  const setModeBusy = (m: Mode, v: boolean) => setBusy(b => ({ ...b, [m]: v }))

  useEffect(() => {
    const list = listRef.current
    if (!list) return
    if (!msgs.length) { list.scrollTop = 0; return }
    // 本地秒答的新回答卡片可能比视口长：滚到这条回答的顶部，保证「结论」可见；其余（含流式）贴底
    const last = msgs[msgs.length - 1]
    if (mode === 'local' && last?.answer && !isBusy) {
      const cards = list.querySelectorAll<HTMLElement>(':scope > .ta-card')
      const card = cards[cards.length - 1]
      if (card) {
        // 等价于 card.scrollIntoView({ block: 'start' }) 且留 8px 余量，但只滚列表本身，不牵动外层页面
        const top = card.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop - 8
        list.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
        return
      }
    }
    list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' })
  }, [msgs, isBusy, mode])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => () => abortRef.current?.abort(), [])

  // ---------- 浏览器 AI ----------

  const onProgress = useRef((p: LoadProgress) => setWebProgress(p)).current

  const startLoad = () => {
    const id = ++waitRef.current
    setWebNotice('')
    setWebAnnounce('')
    setWebStatus('loading')
    setWebProgress(getProgress())
    loadEngine(onProgress).then(
      () => { if (waitRef.current === id) setWebStatus('ready') },
      () => {
        if (waitRef.current !== id) return
        setWebStatus('error')
        setMode(current => current === 'webllm' ? 'local' : current)
      },
    )
  }

  /** 取消本轮探测和后续切源，不触发失败重试。 */
  const cancelLoad = () => {
    waitRef.current++
    cancelEngineLoad()
    setWebStatus('idle')
    setWebNotice('已取消加载，已发出的下载请求可能仍在后台完成。')
  }

  const unload = async () => {
    webAbortRef.current?.abort()
    waitRef.current++
    await unloadEngine().catch(() => { /* 卸载失败也当作已释放引用 */ })
    setWebStatus('idle')
    setWebProgress(getProgress())
    setWebNotice('')
  }

  useEffect(() => {
    let alive = true
    if (!mobile) void hasWebGpu().then(ok => { if (alive) setGpu(ok) })
    // 上次关面板时还在下载：重新挂上进度
    if (getStatus() === 'loading') startLoad()
    return () => {
      alive = false
      waitRef.current++
      offProgress(onProgress)
      webAbortRef.current?.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const patchMsg = (id: number, f: (m: Msg) => Msg) =>
    setThreads(t => ({ ...t, webllm: t.webllm.map(m => m.id === id ? f(m) : m) }))

  const askWeb = async (q: string) => {
    const id = ++msgSeq
    push('webllm', { role: 'user', content: q })
    push('webllm', { role: 'assistant', content: '', id, streaming: true })
    setModeBusy('webllm', true)
    setWebAnnounce('')
    const ctrl = new AbortController()
    webAbortRef.current = ctrl
    const onToken = (t: string) => patchMsg(id, m => ({ ...m, content: m.content + t }))
    const run = async (tight: boolean) => {
      const messages: ChatMessage[] = [{ role: 'system', content: await webSystemPrompt(q, tight) }, { role: 'user', content: q }]
      return chatStream(messages, onToken, ctrl.signal)
    }
    try {
      let text: string
      try { text = await run(false) } catch (err) {
        // 0.5B 模型只有 4K 上下文，资料太长就缩短后再试一次
        if ((err as Error)?.name !== 'ContextWindowSizeExceededError' || ctrl.signal.aborted) throw err
        text = await run(true)
      }
      if (ctrl.signal.aborted) return
      if (!text.trim()) patchMsg(id, m => ({ ...m, content: '模型没有给出回答，换个问法再试试。', error: true }))
      setWebAnnounce('回答完成')
    } catch (err) {
      if (ctrl.signal.aborted) return
      const detail = (err as Error)?.message?.slice(0, 120)
      patchMsg(id, m => ({ ...m, content: (m.content ? m.content + '\n\n' : '') + '生成出错了' + (detail ? `：${detail}` : '，再试一次。'), error: true }))
      setWebAnnounce('回答出错')
    } finally {
      patchMsg(id, m => ({ ...m, streaming: false }))
      if (webAbortRef.current === ctrl) {
        webAbortRef.current = null
        setModeBusy('webllm', false)
      }
    }
  }

  const stopWeb = () => {
    webAbortRef.current?.abort()
    setWebAnnounce('已停止生成')
  }

  // ---------- 本地秒答 ----------

  const askLocal = async (q: string) => {
    push('local', { role: 'user', content: q })
    setModeBusy('local', true)
    try {
      const answer = await answerLocal(q, chapterId ? { chapter: chapterId } : undefined)
      push('local', { role: 'assistant', content: answer.conclusion, answer })
    } catch {
      push('local', { role: 'assistant', content: '本地资料没加载出来，刷新页面再试一次。', error: true })
    } finally {
      setModeBusy('local', false)
    }
  }

  // ---------- 外部 API ----------

  const save = (e: FormEvent) => {
    e.preventDefault()
    const c: Config = {
      endpoint: (form.endpoint.trim() || DEFAULTS.endpoint).replace(/\/+$/, ''),
      model: form.model.trim() || DEFAULTS.model,
      key: form.key.trim(),
    }
    if (!c.key) return
    try { localStorage.setItem(STORE, JSON.stringify(c)) } catch { /* 存不了就只在本次会话里用 */ }
    setConfig(c); setForm(c); setEditing(false)
  }

  const askApi = async (q: string) => {
    if (!config) return
    push('api', { role: 'user', content: q })
    setModeBusy('api', true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    try {
      const page = document.querySelector('.reader-main')?.textContent?.slice(0, 3000) ?? ''
      let snippets = ''
      try {
        const chunks = await retrieve(q, 4)
        snippets = chunks.map((c, i) => `[${i + 1}] ${c.chapter} ${c.section}\n${c.text}`).join('\n\n')
      } catch { /* 检索失败时只用当前正文 */ }
      const system = [SYSTEM,
        page && `\n\n【当前章节正文】\n${page}`,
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
        try { detail = (await res.json())?.error?.message ?? '' } catch { /* 不是 JSON 就算了 */ }
        throw new Error(humanError(res.status, String(detail).slice(0, 120)))
      }
      let data: { choices?: { message?: { content?: string } }[] }
      try { data = await res.json() } catch { throw new Error('返回的内容看不懂，检查接口地址是否兼容 OpenAI 格式。') }
      const text = data.choices?.[0]?.message?.content?.trim()
      if (!text) throw new Error('AI 没有给出回答，换个问法再试试。')
      push('api', { role: 'assistant', content: text })
    } catch (err) {
      push('api', { role: 'assistant', content: (err as Error).message || '出错了，再试一次。', error: true })
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null
      setModeBusy('api', false)
    }
  }

  // ---------- 通用 ----------

  const showForm = mode === 'api' && (!config || editing)
  const canCompose = mode === 'local' || (mode === 'api' && !showForm) || (mode === 'webllm' && webState === 'ready')

  const ask = (raw: string) => {
    const q = raw.trim()
    if (!q || busy[mode]) return
    if (mode === 'local') { setInput(''); void askLocal(q) }
    else if (mode === 'api' && config) { setInput(''); void askApi(q) }
    else if (mode === 'webllm' && webState === 'ready') { setInput(''); void askWeb(q) }
  }

  const clear = () => {
    if (mode === 'api') { abortRef.current?.abort(); setModeBusy('api', false) }
    if (mode === 'webllm') { webAbortRef.current?.abort(); setModeBusy('webllm', false); setWebAnnounce('') }
    setThreads(t => ({ ...t, [mode]: [] }))
  }

  const goChapter = (id: string) => { navigate('/c/' + id); onClose() }

  const pickMode = (m: Mode, focus = false) => {
    setMode(m)
    if (focus) tabRefs.current[m]?.focus()
  }
  const onTabKey = (e: ReactKeyboardEvent) => {
    const i = MODES.findIndex(m => m.id === mode)
    let next = -1
    if (e.key === 'ArrowRight') next = (i + 1) % MODES.length
    else if (e.key === 'ArrowLeft') next = (i - 1 + MODES.length) % MODES.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = MODES.length - 1
    if (next < 0) return
    e.preventDefault()
    pickMode(MODES[next].id, true)
  }

  const dot: Record<Mode, Dot> = {
    local: 'on',
    webllm: webState === 'ready' ? 'on' : webState === 'loading' ? 'busy' : 'off',
    api: config ? 'on' : 'off',
  }
  const desc: Record<Mode, string> = {
    local: '不联网，直接在站内资料里找答案',
    webllm: webState === 'ready' ? '已就绪，回答在你的电脑上本地生成' : '电脑端可用，第一次要下载约 400MB 小模型',
    api: config ? `已连接 ${config.model}` : '填一个兼容 OpenAI 的接口就能用',
  }

  const quick: { tag: Tag; q: string }[] = chapter
    ? [
        { tag: 'why', q: chapter.question },
        { tag: 'test', q: testQuestion(chapter.keywords) },
        { tag: 'diff', q: '8200 和 T861 有什么区别？' },
        { tag: 'debug', q: '读数不对先查什么？' },
      ]
    : [
        { tag: 'why', q: 'LDO 是什么、为什么要它？' },
        { tag: 'test', q: 'LDO 压差怎么测？' },
        { tag: 'diff', q: '8200 和 T861 有什么区别？' },
        { tag: 'debug', q: '读数不对先查什么？' },
      ]

  const thread = (
    <>
      {msgs.map((m, i) => m.answer
        ? <TutorAnswer key={i} answer={m.answer} onNavigate={goChapter} onAsk={ask} />
        : m.streaming && !m.content
          ? <div key={i} className="tutor-msg tutor-assistant tutor-typing" aria-label="正在生成"><i /><i /><i /></div>
          : <div key={i} className={'tutor-msg tutor-' + m.role + (m.error ? ' is-error' : '')} aria-live={m.streaming ? 'off' : undefined}>{m.content}</div>)}
      {isBusy && mode !== 'webllm' && <div className="tutor-msg tutor-assistant tutor-typing" aria-label="正在回答"><i /><i /><i /></div>}
    </>
  )

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <aside className={`sheet tutor-sheet ${mobile ? 'sheet-bottom' : 'sheet-right'}`} role="dialog" aria-modal="true" aria-label="AI 助教">
        <div className="sheet-head tutor-head">
          <h2>AI 助教</h2>
          <div className="tutor-head-actions">
            {mode === 'api' && config && !showForm && (
              <button type="button" className="tutor-head-btn" onClick={() => { setForm(config); setEditing(true) }}>设置</button>
            )}
            <button type="button" className="tutor-head-btn" onClick={clear} disabled={!msgs.length}>清空</button>
            <button className="sheet-close" onClick={onClose} aria-label="关闭"><CloseIcon /></button>
          </div>
        </div>

        {mode === 'local' && <p className="tutor-source">答案只取自本站 {totalChapters} 章资料，不联网、不编造</p>}
        <div className="tutor-modes">
          <div className="tutor-seg" role="tablist" aria-label="回答方式" onKeyDown={onTabKey}>
            {MODES.map(m => (
              <button key={m.id} ref={el => { tabRefs.current[m.id] = el }} type="button" role="tab"
                id={`tutor-tab-${m.id}`} aria-controls="tutor-panel" aria-selected={mode === m.id}
                tabIndex={mode === m.id ? 0 : -1} className="tutor-seg-btn" onClick={() => pickMode(m.id)}>
                <i className={`tutor-dot is-${dot[m.id]}`} aria-hidden="true" />
                {m.label}
              </button>
            ))}
          </div>
          {mode !== 'local' && <p className="tutor-mode-desc" aria-live="polite">{MODES.find(m => m.id === mode)!.label} · {desc[mode]}</p>}
        </div>

        {mode === 'local' && webStatus === 'error' && (
          <div className="tutor-model-row" role="status" style={{ padding: '0 16px', fontSize: 'var(--fs-label)' }}>
            浏览器 AI 加载失败，已切回本地秒答
            <button type="button" className="btn-text" onClick={() => { setMode('webllm'); startLoad() }}>重试</button>
          </div>
        )}
        <div className="tutor-panel" role="tabpanel" id="tutor-panel" aria-labelledby={`tutor-tab-${mode}`}>
          {mode === 'local' && (
            <div className="tutor-list" ref={listRef}>
              {msgs.length === 0 ? (
                <div className="tutor-welcome">
                  <div className="tutor-context">
                    {chapter
                      ? <><span className="tutor-context-k">正在读</span> · {chapter.num} {chapter.title}</>
                      : <>全库 {totalChapters} 章 · {blocks.length} 个模块</>}
                  </div>
                  <div className="tutor-prompts" role="group" aria-label="快捷提问">
                    {prompts.map(({ label, question }) => (
                      <button key={label} type="button" onClick={() => fillPrompt(question)}>{label}</button>
                    ))}
                  </div>
                  <div className="tutor-quick">
                    {quick.map(({ tag, q }) => (
                      <button key={tag} type="button" className="tutor-quick-card" onClick={() => ask(q)}>
                        <span className={`tutor-tag tag-${tag}`}>{TAG_LABEL[tag]}</span>
                        <span className="tutor-quick-q">{q}</span>
                      </button>
                    ))}
                  </div>
                  <section className="tutor-preview" aria-label="回答格式示意">
                    <p>回答会是这样</p>
                    <dl>
                      <div><dt>结论</dt><dd>用一两句话回答你的问题。</dd></div>
                      <div><dt>怎么做</dt><dd>分步说明测试条件、读数和判定方法。</dd></div>
                      <div><dt>出处</dt><dd>列出章节与小节，点开可查看原文片段。</dd></div>
                    </dl>
                  </section>
                </div>
              ) : thread}
            </div>
          )}

          {mode === 'webllm' && (
            <div className="tutor-list tutor-web" ref={listRef} aria-live="off">
              <div className={'tutor-model' + (webState === 'ready' ? ' is-ready' : '')}>
                <div className="tutor-model-head">
                  <i className={`tutor-dot is-${dot.webllm}`} aria-hidden="true" />
                  {webState === 'ready'
                    ? <><b>已就绪</b><span> · Qwen2.5 0.5B</span></>
                    : <><b>Qwen2.5 0.5B</b><span> · 内置小模型</span></>}
                  {webState === 'ready' && (
                    <button type="button" className="tutor-head-btn tutor-model-unload" onClick={() => void unload()}>卸载</button>
                  )}
                </div>
                {webState === 'unsupported' && (
                  <>
                    <p className="tutor-model-warn">当前设备不支持 WebGPU 或内存受限，建议在电脑端 Chrome / Edge 使用；手机端推荐用「本地秒答」。</p>
                    <div className="tutor-model-row">
                      <button type="button" className="btn btn-secondary tutor-btn-sm" onClick={() => pickMode('local')}>改用本地秒答</button>
                      <button type="button" className="btn btn-primary tutor-btn-sm" disabled>加载内置小模型</button>
                    </div>
                  </>
                )}
                {(webState === 'checking' || webState === 'idle' || webState === 'loading') && (() => {
                  const pct = webState === 'loading' ? Math.round(webProgress.progress * 100) : 0
                  return (
                    <>
                      <div className="tutor-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="模型下载进度">
                        <span style={{ width: pct + '%' }} />
                      </div>
                      <div className="tutor-model-row">
                        <span className="tutor-model-pct">{webState === 'loading' ? progressLabel(webProgress) : webState === 'checking' ? '正在检测 WebGPU…' : '0%'}</span>
                        {webState === 'loading'
                          ? <button type="button" className="btn btn-secondary tutor-btn-sm" onClick={cancelLoad}>取消</button>
                          : <button type="button" className="btn btn-primary tutor-btn-sm" onClick={startLoad} disabled={webState === 'checking'}>加载内置小模型</button>}
                      </div>
                      <p className="tutor-model-notice">
                        {webNotice || '优先从 Hugging Face 下载，失败后尝试 hf-mirror.com。需要约 1GB 显存。'}
                      </p>
                    </>
                  )
                })()}
                {webState === 'error' && (
                  <>
                    <p className="tutor-model-warn" role="alert">模型加载失败，可能是网络或显存不足。</p>
                    {getError() && <p className="tutor-model-err">{getError().slice(0, 160)}</p>}
                    <div className="tutor-model-row">
                      <button type="button" className="btn btn-secondary tutor-btn-sm" onClick={() => pickMode('local')}>改用本地秒答</button>
                      <button type="button" className="btn btn-primary tutor-btn-sm" onClick={startLoad}>重试</button>
                    </div>
                  </>
                )}
                {webState !== 'error' && (
                  <p className="tutor-model-meta" role="status" style={{ fontSize: 'var(--fs-micro)' }}>
                    {webState === 'ready' ? `已就绪（来源：${getModelSource()}）`
                      : webState === 'loading' ? `加载中 ${Math.round(webProgress.progress * 100)}%`
                      : '约 400 MB，仅首次需要下载'}
                  </p>
                )}
              </div>
              {webState === 'ready' && msgs.length === 0 && (
                <div className="tutor-empty">
                  <p>会结合你正在看的这一章和站内资料回答。</p>
                  <p className="tutor-empty-hint">小模型偶尔会说错，关键数值请以原文为准。</p>
                </div>
              )}
              {thread}
              <p className="sr-only" role="status">{webAnnounce}</p>
            </div>
          )}

          {mode === 'api' && (showForm ? (
            <form className="tutor-form" onSubmit={save}>
              <p className="tutor-intro">接自己的模型：填一个兼容 OpenAI 的接口地址、模型名和 API Key，就能结合当前章节回答问题。</p>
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
                {config && <button type="button" className="btn btn-secondary tutor-btn-sm" onClick={() => setEditing(false)}>取消</button>}
                <button type="submit" className="btn btn-primary tutor-btn-sm" disabled={!form.key.trim()}>保存</button>
              </div>
              <p className="tutor-note">Key 只存在这台设备的浏览器里，不上传任何服务器。</p>
            </form>
          ) : (
            <div className="tutor-list" ref={listRef}>
              {msgs.length === 0 && (
                <div className="tutor-empty">
                  <p>会结合你正在看的这一章回答问题。</p>
                  <p className="tutor-empty-hint">例如：这一章的 Kelvin 连接为什么要四根线？</p>
                </div>
              )}
              {thread}
            </div>
          ))}

          {!showForm && (
            <div className="tutor-compose">
              <p className="tutor-keys">Enter 发送 · Esc 关闭</p>
              <textarea ref={inputRef} autoFocus={!!quote} value={input} rows={2} placeholder={PLACEHOLDER[mode]} disabled={!canCompose}
                aria-label="输入问题"
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(input) }
                }} />
              {mode === 'webllm' && isBusy ? (
                <button type="button" className="tutor-send tutor-stop" onClick={stopWeb} aria-label="停止生成">
                  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="1" y="1" width="10" height="10" rx="2" fill="currentColor" /></svg>
                </button>
              ) : (
              <button type="button" className="tutor-send" onClick={() => ask(input)} disabled={!canCompose || isBusy || !input.trim()} aria-label="发送">
                <svg width="15" height="15" viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M7 12V2M2.5 6.5L7 2l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}

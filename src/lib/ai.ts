import type { AiSettings } from './storage'
import type { RetrievedChunk } from './rag'

export const presets = {
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  anthropic: { baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-5' },
  custom: { baseUrl: '', model: '' },
} satisfies Record<AiSettings['preset'], Pick<AiSettings, 'baseUrl' | 'model'>>

export interface Message { role: 'system' | 'user' | 'assistant'; content: string }
// 去掉 [1][2] 这类引用标记：它们只对当轮资料有效，带进下一轮会和新编号混淆。
// 代码块/行内代码里的 a[1] 与 Markdown 链接 [1](url)、[1]: 定义不动。
function stripCitations(text: string): string {
  return text.split(/(```[\s\S]*?```|`[^`\n]*`)/).map((part, i) => i % 2 ? part
    : part.replace(/[ \t]*(?:\[\d{1,2}\])+(?![(:])/g, '')).join('')
}

export function buildPrompt(question: string, contexts: RetrievedChunk[], currentRef?: string, history: Message[] = []): Message[] {
  let system = '你是 ATE 芯片测试教学助教，只依据【资料】回答；每条结论后用 [1][2] 标出处；资料不足就说资料没写、建议问老师或上机确认；不要编造电压/时序数值。'
  if (history.length) system += '编号只对本次提供的资料有效，之前对话里的出处不要沿用。'
  const blocks = contexts.map((c, i) => `[${i + 1}] ${c.sourceType} · ${c.title} › ${c.heading}\n${c.text}`)
  const past = history.map(m => m.role === 'assistant' ? { ...m, content: stripCitations(m.content) } : m)
  return [{ role: 'system', content: system }, ...past, { role: 'user', content: [
    currentRef && '当前页面：' + currentRef, '【资料】', ...blocks, '【问题】', question,
  ].filter(Boolean).join('\n\n') }]
}

type ErrorKind = 'config' | 'auth' | 'rate_limit' | 'billing' | 'busy' | 'network' | 'interrupted' | 'http' | 'response' | 'aborted'
export class AiError extends Error {
  readonly kind: ErrorKind
  constructor(kind: ErrorKind, message: string) {
    super(message)
    this.name = 'AiError'
    this.kind = kind
  }
}

interface Packet {
  type?: string
  error?: { message?: string; type?: string }
  choices?: { delta?: { content?: string }; message?: { content?: string } }[]
  delta?: { text?: string }
  content?: { type: string; text?: string }[]
}
function tryParse(text: string): Packet | undefined {
  try {
    const value: unknown = JSON.parse(text)
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Packet
  } catch { /* 交给调用方决定跳过还是报错。 */ }
  return undefined
}
function parsePacket(text: string): Packet {
  const p = tryParse(text)
  if (!p) throw new AiError('response', '模型返回的数据格式有误')
  return p
}
function checkPacket(p: Packet) {
  if (p.error || p.type === 'error') {
    if (p.error?.type === 'rate_limit_error') throw new AiError('rate_limit', '额度/频率超限')
    if (p.error?.type === 'authentication_error') throw new AiError('auth', 'API Key 不对或没权限')
    if (p.error?.type === 'overloaded_error') throw new AiError('busy', '服务繁忙，稍后再试')
    throw new AiError('response', '模型返回错误：' + clip(p.error?.message || '未知错误'))
  }
}
// 错误正文可能是整页 HTML，压掉空白后截到 200 字以内。
function clip(text: string, max = 200): string {
  const s = text.replace(/\s+/g, ' ').trim()
  return s.length > max ? s.slice(0, max - 1) + '…' : s
}

// 按 SSE 规范解析：同一事件的多条 data: 行用 \n 拼接，空行派发事件；
// 坏包只跳过，不中断整条回答。
async function readStream(body: ReadableStream<Uint8Array>, anthropic: boolean, emit: (s: string) => void) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  let data: string[] = []
  // 返回 true 表示流已结束（[DONE] 或 message_stop）。
  function handle(text: string): boolean {
    if (text.trim() === '[DONE]') return true
    const p = tryParse(text)
    if (!p) return false
    checkPacket(p)
    if (anthropic && p.type === 'message_stop') return true
    const content = anthropic ? (p.type === 'content_block_delta' ? p.delta?.text : undefined) : p.choices?.[0]?.delta?.content
    if (typeof content === 'string' && content) emit(content)
    return false
  }
  function dispatch(): boolean {
    const lines = data
    data = []
    if (!lines.length) return false
    const joined = lines.join('\n')
    if (joined.trim() === '[DONE]' || tryParse(joined)) return handle(joined)
    // 拼起来解析不了：兼容不发空行分隔、每行一个 JSON 的中转，逐行解析，坏行跳过。
    if (lines.length > 1) return lines.some(handle)
    return false
  }
  function line(raw: string): boolean {
    if (raw === '') return dispatch()
    if (raw.startsWith(':')) return false
    const colon = raw.indexOf(':')
    const field = colon < 0 ? raw : raw.slice(0, colon)
    if (field !== 'data') return false
    let value = colon < 0 ? '' : raw.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    data.push(value)
    return false
  }
  try {
    for (;;) {
      const { done, value } = await reader.read()
      let text = pending + (done ? decoder.decode() : decoder.decode(value, { stream: true }))
      // \r\n 可能被拆在两个 chunk 里，末尾的 \r 留到下一轮再切。
      let tail = ''
      if (!done && text.endsWith('\r')) { tail = '\r'; text = text.slice(0, -1) }
      const lines = text.split(/\r\n|\r|\n/)
      pending = (done ? '' : lines.pop() ?? '') + tail
      if (lines.some(line)) break
      if (done) {
        dispatch()
        break
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

interface ChatOptions {
  messages: Message[]
  settings: AiSettings
  onDelta: (text: string) => void
  signal?: AbortSignal
}
export async function chatStream({ messages, settings, onDelta, signal }: ChatOptions): Promise<void> {
  const base = settings.baseUrl.trim().replace(/\/+$/, '')
  const key = settings.apiKey.trim()
  if (!key || !base) throw new AiError('config', '先去设置里填 API Base 与 Key')
  const anthropic = settings.preset === 'anthropic'
  const headers = new Headers({ 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json' })
  if (anthropic) {
    headers.set('x-api-key', key)
    headers.set('anthropic-version', '2023-06-01')
    headers.set('anthropic-dangerous-direct-browser-access', 'true')
  } else headers.set('Authorization', 'Bearer ' + key)
  const body = {
    model: settings.model, temperature: settings.temperature, stream: true,
    messages: anthropic ? messages.filter(m => m.role !== 'system') : messages,
    ...(anthropic && { max_tokens: 2048, system: messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n') }),
  }
  let reading = false
  let received = false
  const emit = (s: string) => { received = true; onDelta(s) }
  try {
    const response = await fetch(base + (anthropic ? '/messages' : '/chat/completions'), {
      method: 'POST', headers, body: JSON.stringify(body), signal,
    })
    const status = response.status
    if (status === 401 || status === 403) throw new AiError('auth', 'API Key 不对或没权限')
    if (status === 402) throw new AiError('billing', '余额不足')
    if (status === 429) throw new AiError('rate_limit', '额度/频率超限')
    if (status === 529 || status >= 500) throw new AiError('busy', '服务繁忙，稍后再试')
    if (!response.ok) {
      const detail = clip(await response.text().catch(() => '')) || response.statusText
      throw new AiError('http', `请求失败（${status}）` + (detail ? '：' + detail : ''))
    }
    reading = true
    if (response.headers.get('content-type')?.includes('json')) {
      const packet = parsePacket(await response.text())
      checkPacket(packet)
      const text = anthropic ? packet.content?.filter(c => c.type === 'text').map(c => c.text).join('') : packet.choices?.[0]?.message?.content
      if (typeof text !== 'string') throw new AiError('response', '模型响应缺少回答内容')
      emit(text)
    } else {
      if (!response.body) throw new AiError('response', '模型返回了空响应')
      await readStream(response.body, anthropic, emit)
    }
  } catch (e) {
    if (e instanceof AiError) throw e
    if (signal?.aborted || (e instanceof Error && e.name === 'AbortError')) throw new AiError('aborted', '已停止回答')
    if (reading) throw new AiError('interrupted', received ? '连接中断，已收到部分回答' : '连接中断，请重试')
    throw new AiError('network', '浏览器直连被拦（中转域名需允许跨域）')
  }
}

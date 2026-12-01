import type { AiSettings } from './storage'
import type { RetrievedChunk } from './rag'

export const presets = {
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  anthropic: { baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-5' },
  custom: { baseUrl: '', model: '' },
} satisfies Record<AiSettings['preset'], Pick<AiSettings, 'baseUrl' | 'model'>>

export interface Message { role: 'system' | 'user' | 'assistant'; content: string }
export function buildPrompt(question: string, contexts: RetrievedChunk[], currentRef?: string): Message[] {
  const system = '你是顶策 ATE 培训助教，只依据【资料】回答；每条结论后用 [1][2] 标出处；资料不足就说资料没写、建议问老师或上机确认；不要编造电压/时序数值。'
  const blocks = contexts.map((c, i) => `[${i + 1}] ${c.sourceType} · ${c.title} › ${c.heading}\n${c.text}`)
  return [{ role: 'system', content: system }, { role: 'user', content: [
    currentRef && '当前页面：' + currentRef, '【资料】', ...blocks, '【问题】', question,
  ].filter(Boolean).join('\n\n') }]
}

type ErrorKind = 'config' | 'auth' | 'rate_limit' | 'network' | 'http' | 'response' | 'aborted'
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
function parsePacket(text: string): Packet {
  try {
    const value: unknown = JSON.parse(text)
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Packet
  } catch { /* 统一处理无效响应。 */ }
  throw new AiError('response', '模型返回的数据格式有误')
}
function checkPacket(p: Packet) {
  if (p.error || p.type === 'error') {
    if (p.error?.type === 'rate_limit_error') throw new AiError('rate_limit', '额度/频率超限')
    if (p.error?.type === 'authentication_error') throw new AiError('auth', 'API Key 不对或没权限')
    throw new AiError('response', '模型返回错误：' + (p.error?.message || '未知错误'))
  }
}

async function readStream(body: ReadableStream<Uint8Array>, anthropic: boolean, emit: (s: string) => void) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  function line(raw: string) {
    if (!raw.startsWith('data:')) return false
    const data = raw.slice(5).trim()
    if (!data) return false
    if (data === '[DONE]') return true
    const p = parsePacket(data)
    checkPacket(p)
    if (anthropic && p.type === 'message_stop') return true
    const content = anthropic ? (p.type === 'content_block_delta' ? p.delta?.text : undefined) : p.choices?.[0]?.delta?.content
    if (typeof content === 'string' && content) emit(content)
    return false
  }
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        line(pending + decoder.decode())
        break
      }
      const lines = (pending + decoder.decode(value, { stream: true })).split('\n')
      pending = lines.pop() ?? ''
      if (lines.some(line)) break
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
  try {
    const response = await fetch(base + (anthropic ? '/messages' : '/chat/completions'), {
      method: 'POST', headers, body: JSON.stringify(body), signal,
    })
    if (response.status === 401 || response.status === 403) throw new AiError('auth', 'API Key 不对或没权限')
    if (response.status === 429) throw new AiError('rate_limit', '额度/频率超限')
    if (!response.ok) throw new AiError('http', `请求失败（${response.status}）：${(await response.text()) || response.statusText}`)
    if (response.headers.get('content-type')?.includes('json')) {
      const packet = parsePacket(await response.text())
      checkPacket(packet)
      const text = anthropic ? packet.content?.filter(c => c.type === 'text').map(c => c.text).join('') : packet.choices?.[0]?.message?.content
      if (typeof text !== 'string') throw new AiError('response', '模型响应缺少回答内容')
      onDelta(text)
    } else {
      if (!response.body) throw new AiError('response', '模型返回了空响应')
      await readStream(response.body, anthropic, onDelta)
    }
  } catch (e) {
    if (e instanceof AiError) throw e
    if (signal?.aborted || (e instanceof Error && e.name === 'AbortError')) throw new AiError('aborted', '已停止回答')
    throw new AiError('network', '浏览器直连被拦（中转域名需允许跨域）')
  }
}

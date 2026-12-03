/**
 * 浏览器 AI：用 WebGPU 在本机跑 Qwen2.5 0.5B（@mlc-ai/web-llm）。
 * web-llm 只在 loadEngine() 里动态导入，Vite 会把它拆成独立 chunk，不进入口包。
 * 引擎缓存在模块级，关掉助教面板再打开不会重新下载、重新初始化。
 */
import type { MLCEngine } from '@mlc-ai/web-llm'

export const MODEL_ID = 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC'
export type LoadProgress = { progress: number; text: string } // progress 0–1
export type WebStatus = 'idle' | 'loading' | 'ready' | 'error'
export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }

let status: WebStatus = 'idle'
let engine: MLCEngine | null = null
let pending: Promise<void> | null = null
let lastError = ''
let lastProgress: LoadProgress = { progress: 0, text: '' }
const listeners = new Set<(p: LoadProgress) => void>()

let gpuCheck: Promise<boolean> | null = null

function setStatus(s: WebStatus) { status = s }

/**
 * 有 navigator.gpu 还不够（无显卡的桌面也可能暴露这个对象），要真能拿到 adapter 才算支持。
 * SwiftShader 之类的软件回退 adapter 跑不动模型；q4f16 权重还需要 shader-f16。
 */
export function hasWebGpu(): Promise<boolean> {
  return gpuCheck ??= (async () => {
    type Adapter = { features?: { has(f: string): boolean }; isFallbackAdapter?: boolean; info?: { isFallbackAdapter?: boolean } }
    const gpu = (globalThis.navigator as { gpu?: { requestAdapter(): Promise<Adapter | null> } } | undefined)?.gpu
    if (!gpu) return false
    try {
      const a = await gpu.requestAdapter()
      if (!a || a.isFallbackAdapter || a.info?.isFallbackAdapter) return false
      return a.features?.has('shader-f16') ?? false
    } catch { return false }
  })()
}

export function getStatus(): WebStatus { return status }
export function getEngine(): unknown | null { return engine }
/** 最近一次加载失败的原始错误文案（排查用）。 */
export function getError(): string { return lastError }
/** 最近一次进度，面板重新打开时用来恢复进度条。 */
export function getProgress(): LoadProgress { return lastProgress }
/** 面板「取消等待」或卸载时调用：不再接收进度，但不会中断后台下载。 */
export function offProgress(fn: (p: LoadProgress) => void) { listeners.delete(fn) }

/** 首次调用才动态 import('@mlc-ai/web-llm') 并 CreateMLCEngine；重复调用复用同一个 Promise。 */
export function loadEngine(onProgress: (p: LoadProgress) => void): Promise<void> {
  listeners.add(onProgress)
  if (engine) { setStatus('ready'); return Promise.resolve() }
  if (pending) return pending
  setStatus('loading')
  lastError = ''
  lastProgress = { progress: 0, text: '' }
  pending = (async () => {
    try {
      const { CreateMLCEngine } = await import('@mlc-ai/web-llm')
      engine = await CreateMLCEngine(MODEL_ID, {
        initProgressCallback: report => {
          lastProgress = { progress: Math.max(0, Math.min(1, report.progress)), text: report.text }
          for (const fn of listeners) fn(lastProgress)
        },
      })
      setStatus('ready')
    } catch (err) {
      engine = null
      lastError = (err as Error)?.message || String(err)
      setStatus('error')
      throw err
    } finally {
      pending = null
      listeners.clear()
    }
  })()
  return pending
}

export async function unloadEngine(): Promise<void> {
  const e = engine
  engine = null
  lastProgress = { progress: 0, text: '' }
  setStatus('idle')
  if (e) await e.unload()
}

/** 流式生成；onToken 收到增量文本；signal abort 时调用 engine.interruptGenerate() 并停止。 */
export async function chatStream(
  messages: ChatMessage[],
  onToken: (t: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const e = engine
  if (!e) throw new Error('模型还没加载')
  if (signal?.aborted) return ''
  const onAbort = () => { void e.interruptGenerate() }
  signal?.addEventListener('abort', onAbort, { once: true })
  let full = ''
  try {
    const stream = await e.chat.completions.create({ messages, stream: true, temperature: 0.3, max_tokens: 900 })
    for await (const chunk of stream) {
      if (signal?.aborted) break
      const t = chunk.choices[0]?.delta?.content
      if (t) { full += t; onToken(t) }
    }
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
  return full
}

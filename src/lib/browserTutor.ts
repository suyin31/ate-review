/**
 * 浏览器 AI：用 WebGPU 在本机跑 Qwen2.5 0.5B（@mlc-ai/web-llm）。
 * web-llm 只在 loadEngine() 里动态导入，Vite 会把它拆成独立 chunk，不进入口包。
 * 引擎缓存在模块级，关掉助教面板再打开不会重新下载、重新初始化。
 */
import type { MLCEngine } from '@mlc-ai/web-llm'

export const MODEL_ID = 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC'
const sources = [
  { label: '主源', model: `https://huggingface.co/mlc-ai/${MODEL_ID}` },
  { label: '镜像', model: `https://hf-mirror.com/mlc-ai/${MODEL_ID}` },
] as const
type Source = typeof sources[number]
let activeSource: Source | null = null
let loadController: AbortController | null = null
export function getModelSource() { return activeSource?.label }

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
/** 关闭面板只解除订阅，重新打开时可继续等待。 */
export function offProgress(fn: (p: LoadProgress) => void) { listeners.delete(fn) }

// 超时只终止当前源；用户取消则终止整轮，不再尝试下一个源。
async function probe(model: string, signal: AbortSignal) {
  const controller = new AbortController()
  const stop = () => controller.abort()
  signal.addEventListener('abort', stop, { once: true })
  const timer = setTimeout(stop, 5000)
  try {
    const response = await fetch(model + '/resolve/main/mlc-chat-config.json', { signal: controller.signal })
    if (!response.ok) throw new Error(`模型配置请求失败（HTTP ${response.status}）`)
    await response.json() // 排除返回 HTML 的代理错误页
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
  }
}

async function createEngine(signal: AbortSignal): Promise<MLCEngine> {
  for (const source of sources) {
    signal.throwIfAborted()
    try {
      await probe(source.model, signal)
      signal.throwIfAborted()
      const { CreateMLCEngine, prebuiltAppConfig } = await import('@mlc-ai/web-llm')
      signal.throwIfAborted()
      const record = prebuiltAppConfig.model_list.find(item => item.model_id === MODEL_ID)
      if (!record) throw new Error('未找到模型配置：' + MODEL_ID)
      const loaded = await CreateMLCEngine(MODEL_ID, {
        appConfig: { ...prebuiltAppConfig, model_list: [{ ...record, model: source.model }] },
        initProgressCallback: report => {
          if (signal.aborted) return
          lastProgress = { progress: Math.max(0, Math.min(1, report.progress)), text: report.text }
          for (const fn of listeners) fn(lastProgress)
        },
      })
      // WebLLM 的初始化不接收 AbortSignal，取消后释放迟到的实例。
      if (signal.aborted) {
        await loaded.unload()
        signal.throwIfAborted()
      }
      activeSource = source
      return loaded
    } catch (err) {
      if (signal.aborted || source === sources[1]) throw err
      lastProgress = { progress: 0, text: '切换镜像' }
      for (const fn of listeners) fn(lastProgress)
    }
  }
  throw new Error('没有可用的模型源')
}

export function cancelEngineLoad() {
  if (!loadController) return
  loadController.abort()
  listeners.clear()
  setStatus('idle')
  lastProgress = { progress: 0, text: '' }
}

/** 显式点击才探测；并发请求共享同一次加载。 */
export function loadEngine(onProgress: (p: LoadProgress) => void): Promise<void> {
  if (engine) return Promise.resolve()
  listeners.add(onProgress)
  if (pending && !loadController?.signal.aborted) return pending
  const controller = new AbortController()
  loadController = controller
  setStatus('loading')
  lastError = ''
  lastProgress = { progress: 0, text: '' }
  pending = createEngine(controller.signal).then(loaded => {
    engine = loaded
    setStatus('ready')
  }, err => {
    if (!controller.signal.aborted) {
      lastError = (err as Error)?.message || String(err)
      setStatus('error')
    }
    throw err
  }).finally(() => {
    if (controller === loadController) {
      pending = null
      loadController = null
      listeners.clear()
    }
  })
  return pending
}

export async function unloadEngine(): Promise<void> {
  cancelEngineLoad()
  const e = engine
  activeSource = null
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

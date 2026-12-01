import { createContext, useContext } from 'react'

export type AiContextKind = 'station' | 'testitem' | 'code'
export interface AiPageContext { kind: AiContextKind; id: string; label: string; excerpt?: string }
export const kindLabels: Record<AiContextKind, string> = { station: '站点', testitem: '测试项', code: '代码' }
export const contextKey = (c: Pick<AiPageContext, 'kind' | 'id'>) => c.kind + ':' + c.id

// 页面带入的正文只截前 1200 字，够模型理解当前页又不挤占检索资料。
export const excerptOf = (...parts: (string | undefined)[]) => parts.filter(Boolean).join('\n').slice(0, 1200)

export interface AiControls { ask: (context: AiPageContext) => void; open: () => void }
export const AiContext = createContext<AiControls | null>(null)
export function useAi(): AiControls {
  const value = useContext(AiContext)
  if (!value) throw new Error('useAi 必须在 AppShell 内使用')
  return value
}

export function AskAiButton({ context, label = '问 AI' }: { context: AiPageContext; label?: string }) {
  const { ask } = useAi()
  return <button type="button" className="text-button ask-ai" onClick={() => ask(context)} title={'带着「' + context.label + '」打开 AI 助教'}>
    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true"><path d="M3 4.5h14v9H9l-4 3v-3H3z"/></svg>{label}
  </button>
}

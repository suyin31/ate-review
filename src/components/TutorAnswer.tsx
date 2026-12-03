import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import type { LocalAnswer, TutorSource } from '../lib/localTutor.ts'

/** 把文中的 `x` 渲染成等宽胶囊，不显示反引号。 */
export function InlineCode({ text }: { text: string }): ReactNode {
  const parts = text.split(/`([^`\n]+)`/)
  if (parts.length === 1) return text
  return parts.map((p, i) => (i % 2 ? <code key={i} className="ta-ic">{p}</code> : <Fragment key={i}>{p}</Fragment>))
}

const plain = (s: string) => s.replace(/`([^`\n]+)`/g, '$1')

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // 非安全上下文没有 clipboard API，退回到 execCommand
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none'
    document.body.appendChild(ta)
    ta.select()
    let ok = false
    try { ok = document.execCommand('copy') } catch { /* 复制不了就算了 */ }
    ta.remove()
    return ok
  }
}

/** 点击后短暂显示「已复制」。 */
function useCopied(): [boolean, (text: string) => void] {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const copy = (text: string) => {
    void copyText(text).then(ok => {
      if (!ok) return
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 1200)
    })
  }
  return [copied, copy]
}

function answerText(a: LocalAnswer) {
  const lines = [plain(a.conclusion)]
  if (a.points.length) lines.push('', ...a.points.map(p => '· ' + plain(p)))
  if (a.steps.length) lines.push('', ...a.steps.map((s, i) => `${i + 1}. ${s.label}：${plain(s.detail)}`))
  return lines.join('\n')
}

type Props = {
  answer: LocalAnswer
  /** 跳到章节并收起抽屉 */
  onNavigate: (id: string) => void
  /** 建议问题：点击即发送 */
  onAsk: (q: string) => void
}

export default function TutorAnswer({ answer: a, onNavigate, onAsk }: Props) {
  const [copied, copy] = useCopied()
  const [codeCopied, copyCode] = useCopied()

  if (a.kind === 'empty') {
    return (
      <div className="ta-card ta-empty">
        <p className="ta-empty-title">{a.conclusion || '本地资料库里暂未直接找到这一问。'}</p>
        {a.suggestions.length > 0 && (
          <>
            <p className="ta-label">换个问法试试</p>
            <div className="ta-chips">
              {a.suggestions.map(s => (
                <button key={s} type="button" className="ta-chip" onClick={() => onAsk(s)}>{s}</button>
              ))}
            </div>
          </>
        )}
        <p className="ta-foot-note">也可以切到「浏览器 AI」或「外部 API」自由提问。</p>
      </div>
    )
  }

  // 来源：首条必显示，分数接近首条的也算主来源；其余相关章作为「接着看」
  const top = a.sources[0]
  const primary: TutorSource[] = top ? a.sources.filter((s, i) => i === 0 || s.score >= top.score * 0.8).slice(0, 2) : []
  const shown = new Set(primary.map(s => s.id))
  const related = a.related.filter(r => !shown.has(r.id)).slice(0, 2)

  return (
    <article className="ta-card" aria-label="本地秒答回答">
      <div className="ta-conclusion">
        <span className="ta-label">结论</span>
        <p><InlineCode text={a.conclusion} /></p>
      </div>

      {a.points.length > 0 && (
        <ul className="ta-points">
          {a.points.map((p, i) => <li key={i}><InlineCode text={p} /></li>)}
        </ul>
      )}

      {a.steps.length > 0 && (
        <section className="ta-sec">
          <h4 className="ta-label">怎么做</h4>
          <ol className="ta-steps">
            {a.steps.map((s, i) => (
              <li key={i}>
                <span className="ta-step-no" aria-hidden="true">{i + 1}</span>
                <div>
                  <b className="ta-step-label">{s.label}</b>
                  <p><InlineCode text={s.detail} /></p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {a.numbers.length > 0 && (
        <section className="ta-sec">
          <h4 className="ta-label">参数</h4>
          <dl className="ta-nums">
            {a.numbers.map((n, i) => (
              <div key={i} className="ta-num">
                <dt>{n.label}</dt>
                <dd className="ta-num-value">{n.value}</dd>
                {n.note && <dd className="ta-num-note"><InlineCode text={n.note} /></dd>}
              </div>
            ))}
          </dl>
        </section>
      )}

      {a.pitfalls.map((p, i) => (
        <p key={i} className="ta-pitfall"><span>易错</span><InlineCode text={p} /></p>
      ))}

      {a.code && (
        <details className="ta-fold ta-code">
          <summary>查看代码{a.code.caption ? ` · ${a.code.caption}` : ''}</summary>
          <div className="ta-code-box">
            <button type="button" className="ta-code-copy" onClick={() => copyCode(a.code!.text)}>{codeCopied ? '已复制' : '复制'}</button>
            <pre><code>{a.code.text}</code></pre>
          </div>
        </details>
      )}

      {a.terms.length > 0 && (
        <section className="ta-sec ta-terms">
          {a.terms.slice(0, 2).map(t => (
            <div key={t.term} className="ta-term">
              <p className="ta-term-name">{t.term}{t.en ? ` · ${t.en}` : ''}</p>
              <p><InlineCode text={t.def} /></p>
            </div>
          ))}
        </section>
      )}

      {(primary.length > 0 || related.length > 0) && (
        <div className="ta-sources">
          {primary.map(s => (
            <button key={s.id} type="button" className="ta-src" onClick={() => onNavigate(s.id)}>
              <span aria-hidden="true">↗</span> {s.num} {s.title}{s.section ? ` · ${s.section}` : ''}
            </button>
          ))}
          {related.map(r => (
            <button key={r.id} type="button" className="ta-src ta-src-related" onClick={() => onNavigate(r.id)}>
              接着看 {r.num} {r.title}
            </button>
          ))}
        </div>
      )}

      {a.excerpts.length > 0 && (
        <details className="ta-fold">
          <summary>查看命中原文片段</summary>
          {a.excerpts.slice(0, 2).map((e, i) => (
            <blockquote key={i} className="ta-excerpt">
              <p className="ta-excerpt-sec">{e.chapter} · {e.section}</p>
              <p><InlineCode text={e.text} /></p>
            </blockquote>
          ))}
        </details>
      )}

      <div className="ta-actions">
        <button type="button" className="ta-act" onClick={() => copy(answerText(a))} aria-live="polite">
          {copied ? '已复制' : '复制回答'}
        </button>
      </div>
    </article>
  )
}

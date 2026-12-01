import type { ReactNode } from 'react'

export default function PaperCard({ children, className = '', tone = 'paper' }: {
  children: ReactNode; className?: string; tone?: 'paper' | 'muted'
}) {
  return <article className={'paper-stack ' + className} data-tone={tone}><div className="paper-sheet">{children}</div></article>
}

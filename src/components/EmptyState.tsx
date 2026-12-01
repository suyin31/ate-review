import type { ReactNode } from 'react'

export default function EmptyState({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return <section className="empty-state"><h2>{title}</h2>{description && <p>{description}</p>}{children}</section>
}

import { useEffect } from 'react'

export function useDocumentTitle(title: string) {
  useEffect(() => { document.title = title + ' · ATE 复习台' }, [title])
}

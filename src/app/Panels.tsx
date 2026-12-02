import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import SearchOverlay from '../components/SearchOverlay.tsx'
import TermsSheet from '../components/TermsSheet.tsx'
import TutorSheet from '../components/TutorSheet.tsx'

type PanelsApi = {
  openSearch: () => void
  openTerms: (term?: string) => void
  openTutor: () => void
}
type Panel = 'search' | 'terms' | 'tutor' | null

const noop = () => {}
const PanelsContext = createContext<PanelsApi>({ openSearch: noop, openTerms: noop, openTutor: noop })

export function usePanels() {
  return useContext(PanelsContext)
}

export function SearchProvider({ children }: { children: ReactNode }) {
  const [panel, setPanel] = useState<Panel>(null)
  const [term, setTerm] = useState<string | undefined>()
  const close = useCallback(() => setPanel(null), [])

  const api = useMemo<PanelsApi>(() => ({
    openSearch: () => setPanel('search'),
    openTerms: (t?: string) => { setTerm(t); setPanel('terms') },
    openTutor: () => setPanel('tutor'),
  }), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPanel('search')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <PanelsContext.Provider value={api}>
      {children}
      <SearchOverlay open={panel === 'search'} onClose={close} />
      <TermsSheet open={panel === 'terms'} onClose={close} initial={term} />
      <TutorSheet open={panel === 'tutor'} onClose={close} />
    </PanelsContext.Provider>
  )
}

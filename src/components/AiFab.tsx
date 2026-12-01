export default function AiFab({ onOpen, hidden }: { onOpen: () => void; hidden?: boolean }) {
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
  return <button type="button" className="ai-fab" hidden={hidden} onClick={onOpen} aria-label="打开 AI 助教"
    title={'AI 助教（' + (mac ? '⌘' : 'Ctrl') + ' + K）'} aria-keyshortcuts="Meta+K Control+K">
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 4.5h14v9H9l-4 3v-3H3z"/><path d="M7 9h.01M10 9h.01M13 9h.01"/>
    </svg>
  </button>
}

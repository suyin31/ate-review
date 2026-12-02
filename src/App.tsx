import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import DeskPage from './pages/DeskPage.tsx'
import BlockPage from './pages/BlockPage.tsx'
import ChapterPage from './pages/ChapterPage.tsx'
import LabPage from './pages/LabPage.tsx'
import { SearchProvider } from './app/Panels.tsx'

export default function App() {
  return (
    <HashRouter>
      <SearchProvider>
      <Routes>
        <Route path="/" element={<DeskPage />} />
        <Route path="/block/:blockId" element={<BlockPage />} />
        <Route path="/c/:chapterId" element={<ChapterPage />} />
        <Route path="/labs/:labId" element={<LabPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </SearchProvider>
    </HashRouter>
  )
}

import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import Nav from './app/Nav.tsx'
import { PanelsProvider } from './components/Panels.tsx'
import Home from './pages/Home.tsx'
import Chapter from './pages/Chapter.tsx'
import Chapters from './pages/Chapters.tsx'
import Block from './pages/Block.tsx'
import Lab from './pages/Lab.tsx'
import LabIndex from './pages/LabIndex.tsx'

export default function App() {
  return (
    <HashRouter>
      <PanelsProvider>
        <Nav />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/chapters" element={<Chapters />} />
          <Route path="/c/:chapterId" element={<Chapter />} />
          <Route path="/block/:blockId" element={<Block />} />
          <Route path="/labs" element={<LabIndex />} />
          <Route path="/labs/:labId" element={<Lab />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </PanelsProvider>
    </HashRouter>
  )
}

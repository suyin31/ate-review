import { lazy, Suspense } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import Nav from './app/Nav.tsx'
import { PanelsProvider } from './components/Panels.tsx'
import Background from './components/rich/Background.tsx'
import Home from './pages/Home.tsx'

const Chapter = lazy(() => import('./pages/Chapter.tsx'))
const Chapters = lazy(() => import('./pages/Chapters.tsx'))
const Block = lazy(() => import('./pages/Block.tsx'))
const Lab = lazy(() => import('./pages/Lab.tsx'))
const LabIndex = lazy(() => import('./pages/LabIndex.tsx'))

/** 页面 chunk 加载中：留一块空白占住高度，不放 spinner。 */
const PageFallback = <div style={{ minHeight: '60vh' }} aria-hidden="true" />

export default function App() {
  return (
    <HashRouter>
      <PanelsProvider>
        <Background />
        <Nav />
        <Suspense fallback={PageFallback}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/chapters" element={<Chapters />} />
          <Route path="/c/:chapterId" element={<Chapter />} />
          <Route path="/block/:blockId" element={<Block />} />
          <Route path="/labs" element={<LabIndex />} />
          <Route path="/labs/:labId" element={<Lab />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </PanelsProvider>
    </HashRouter>
  )
}

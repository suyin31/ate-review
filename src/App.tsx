import { HashRouter, Route, Routes } from 'react-router-dom'
import AppShell from './components/AppShell'
import Home from './pages/Home'
import Stage from './pages/Stage'
import Station from './pages/Station'
import Dimension from './pages/Dimension'
import TestItems from './pages/TestItems'
import CodePage from './pages/CodePage'
import Functions from './pages/Functions'
import Distill from './pages/Distill'
import DistillDetail from './pages/DistillDetail'
import Conflicts from './pages/Conflicts'
import Review from './pages/Review'
import Settings from './pages/Settings'
import NotFound from './pages/NotFound'

export default function App() {
  return <HashRouter><Routes>
    <Route element={<AppShell/>}>
      <Route index element={<Home/>}/>
      <Route path="stage/:code" element={<Stage/>}/>
      <Route path="station/:order" element={<Station/>}/>
      <Route path="dim/:key" element={<Dimension/>}/>
      <Route path="test-items" element={<TestItems/>}/>
      <Route path="code" element={<CodePage/>}/>
      <Route path="functions" element={<Functions/>}/>
      <Route path="distill" element={<Distill/>}/>
      <Route path="distill/:id" element={<DistillDetail/>}/>
      <Route path="conflicts" element={<Conflicts/>}/>
      <Route path="review" element={<Review/>}/>
      <Route path="settings" element={<Settings/>}/>
      <Route path="*" element={<NotFound/>}/>
    </Route>
  </Routes></HashRouter>
}

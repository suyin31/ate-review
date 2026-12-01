import { HashRouter, Route, Routes } from 'react-router-dom'
import AppShell from './AppShell'
import Home from './pages/Home'
import Block from './pages/Block'
import Module from './pages/Module'
import Tests from './pages/Tests'
import Code from './pages/Code'
import Conflicts from './pages/Conflicts'
import Terms from './pages/Terms'
import Review from './pages/Review'
import Tutor from './pages/Tutor'
import NotFound from './pages/NotFound'
import './styles.css'
export default function AppV2() {
  return <HashRouter><Routes><Route element={<AppShell />}>
    <Route index element={<Home />} /><Route path="learn/:blockId" element={<Block />} />
    <Route path="modules/:moduleId" element={<Module />} />
    <Route path="tests/:id?" element={<Tests />} />
    <Route path="code/:id?" element={<Code />} />
    <Route path="conflicts" element={<Conflicts />} />
    <Route path="terms" element={<Terms />} />
    <Route path="review" element={<Review />} />
    <Route path="tutor" element={<Tutor />} />
    <Route path="*" element={<NotFound />} />
  </Route></Routes></HashRouter>
}

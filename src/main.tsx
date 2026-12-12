import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/global.css'
import './styles/background.css'
import './styles/rich.css'
import { applyBrand, brand, loadBrand } from './config/brand.ts'
import App from './App.tsx'

const root = document.getElementById('root')
if (!root) throw new Error('找不到 #root 挂载点')

applyBrand(brand)
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

void loadBrand().then(applyBrand)

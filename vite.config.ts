import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages 走 /ate-review/ 子路径；Vercel 部署在根路径。
// https://vite.dev/config/
export default defineConfig({
  base: process.env.VERCEL ? '/' : '/ate-review/',
  plugins: [react()],
})

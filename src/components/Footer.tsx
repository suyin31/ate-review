import { useBrand } from '../config/brand.ts'

export default function Footer() {
  const brand = useBrand()
  return (
    <footer className="home-foot">
      <p>{[brand.institution, brand.contact, brand.filing].filter(Boolean).join(' · ')}</p>
      <p>学习进度保存在本机浏览器，不上传</p>
      <small>© {new Date().getFullYear()} {brand.institution} · 仅用于教学复习，不构成任何机台操作依据</small>
    </footer>
  )
}

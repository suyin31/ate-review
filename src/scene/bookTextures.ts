import * as THREE from 'three'

const FONT_STACK =
  '"PingFang SC","Hiragino Sans GB","Noto Sans SC","Source Han Sans SC","Microsoft YaHei",system-ui,sans-serif'

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建 2D Canvas 上下文')
  return [canvas, ctx]
}

function toTexture(canvas: HTMLCanvasElement, repeat = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
  }
  tex.needsUpdate = true
  return tex
}

/** 对整张画布逐像素加 ±amp 的灰度噪声 */
function addNoise(ctx: CanvasRenderingContext2D, w: number, h: number, amp: number) {
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 2 * amp
    d[i] = Math.max(0, Math.min(255, d[i] + n))
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n))
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n))
  }
  ctx.putImageData(img, 0, 0)
}

/** 逐字绘制，spacing 为字间额外像素（可为负） */
function drawSpaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  let cx = x
  for (const ch of text) {
    ctx.fillText(ch, cx, y)
    cx += ctx.measureText(ch).width + spacing
  }
}

function spacedWidth(ctx: CanvasRenderingContext2D, text: string, spacing: number): number {
  let w = 0
  const chars = [...text]
  chars.forEach((ch, i) => {
    w += ctx.measureText(ch).width + (i < chars.length - 1 ? spacing : 0)
  })
  return w
}

/** 压印效果：高光 (-1,-1) → 阴影 (1,1) → 实色 */
function drawEmbossed(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  spacing = 0,
) {
  ctx.fillStyle = 'rgba(255,255,255,.55)'
  drawSpaced(ctx, text, x - 1, y - 1, spacing)
  ctx.fillStyle = 'rgba(60,52,40,.35)'
  drawSpaced(ctx, text, x + 1, y + 1, spacing)
  ctx.fillStyle = color
  drawSpaced(ctx, text, x, y, spacing)
}

/** 按字符换行，最多 maxLines 行 */
function wrapChars(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  spacing: number,
  maxLines: number,
): string[] {
  const lines: string[] = []
  let cur = ''
  for (const ch of text) {
    const next = cur + ch
    if (cur && spacedWidth(ctx, next, spacing) > maxWidth) {
      lines.push(cur)
      cur = ch
      if (lines.length === maxLines) return lines
    } else {
      cur = next
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur)
  return lines
}

export function makePaperGrain(size = 256): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size, size)
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, size, size)
  const img = ctx.getImageData(0, 0, size, size)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const alpha = 0.02 + Math.random() * 0.03
    const v = Math.round(255 * (1 - alpha))
    d[i] = v
    d[i + 1] = v
    d[i + 2] = v
  }
  ctx.putImageData(img, 0, 0)
  return toTexture(canvas, true)
}

export function makeCoverTexture(): THREE.CanvasTexture {
  const W = 1024
  const H = 1434
  const [canvas, ctx] = createCanvas(W, H)

  ctx.fillStyle = '#EDE7DB'
  ctx.fillRect(0, 0, W, H)
  addNoise(ctx, W, H, 3)

  ctx.textAlign = 'left'

  // 顶部小标签
  ctx.textBaseline = 'top'
  ctx.font = `400 12px ${FONT_STACK}`
  drawEmbossed(ctx, 'ATE · 芯片测试', 110, 150, '#8A8272', 12 * 0.32)

  // 主标题（两行）
  ctx.textBaseline = 'alphabetic'
  ctx.font = `600 96px ${FONT_STACK}`
  const titleSpacing = 96 * -0.01
  const titleLines = ['把芯片', '测明白']
  const lineHeight = 112
  const firstBaseline = 560 - lineHeight / 2 + 32 // 两行整体垂直居中于 y≈560
  titleLines.forEach((line, i) => {
    drawEmbossed(ctx, line, 104, firstBaseline + i * lineHeight, '#2B2926', titleSpacing)
  })
  const titleBottom = firstBaseline + (titleLines.length - 1) * lineHeight + 12

  // 短线
  const ruleY = Math.round(titleBottom + 40) + 0.5
  ctx.strokeStyle = '#C9C1B2'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(110, ruleY)
  ctx.lineTo(110 + 72, ruleY)
  ctx.stroke()

  // 副标题
  ctx.textBaseline = 'top'
  ctx.font = `400 26px ${FONT_STACK}`
  const subLines = wrapChars(ctx, '从一颗芯片做完，到把它测明白。', W - 110 * 2, 0, 2)
  subLines.forEach((line, i) => {
    drawEmbossed(ctx, line, 110, ruleY + 44 + i * 38, '#6E675B')
  })

  // 底部信息
  ctx.textBaseline = 'alphabetic'
  ctx.font = `400 16px ${FONT_STACK}`
  drawEmbossed(ctx, '5 部分 · 44 章 · 2026', 110, H - 120, '#8A8272', 1)

  const tex = toTexture(canvas)
  tex.anisotropy = 8
  return tex
}

export function makePageEdgeTexture(): THREE.CanvasTexture {
  const W = 64
  const H = 512
  const [canvas, ctx] = createCanvas(W, H)
  ctx.fillStyle = '#F2ECDF'
  ctx.fillRect(0, 0, W, H)

  const count = 90
  const step = H / (count + 1)
  for (let i = 1; i <= count; i++) {
    const y = Math.round(i * step) + 0.5
    ctx.strokeStyle = i % 9 === 0 ? 'rgba(120,110,92,.30)' : 'rgba(120,110,92,.18)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(W, y)
    ctx.stroke()
  }

  const top = ctx.createLinearGradient(0, 0, 0, 6)
  top.addColorStop(0, 'rgba(120,110,92,.35)')
  top.addColorStop(1, 'rgba(120,110,92,0)')
  ctx.fillStyle = top
  ctx.fillRect(0, 0, W, 6)

  const bottom = ctx.createLinearGradient(0, H - 6, 0, H)
  bottom.addColorStop(0, 'rgba(120,110,92,0)')
  bottom.addColorStop(1, 'rgba(120,110,92,.35)')
  ctx.fillStyle = bottom
  ctx.fillRect(0, H - 6, W, 6)

  return toTexture(canvas, true)
}

export function makeSpineTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 1024
  const [canvas, ctx] = createCanvas(W, H)
  ctx.fillStyle = '#E9E2D5'
  ctx.fillRect(0, 0, W, H)
  addNoise(ctx, W, H, 2)

  // 两条极淡压痕线
  for (const x of [W * 0.3, W * 0.7]) {
    const px = Math.round(x) + 0.5
    ctx.strokeStyle = 'rgba(255,255,255,.35)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(px - 1, 0)
    ctx.lineTo(px - 1, H)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(90,80,64,.12)'
    ctx.beginPath()
    ctx.moveTo(px, 0)
    ctx.lineTo(px, H)
    ctx.stroke()
  }

  // 竖排文字：逐字绘制，模拟字距
  ctx.font = `400 18px ${FONT_STACK}`
  ctx.fillStyle = '#7A7364'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const chars = [...'ATE · 把芯片测明白']
  const advance = 18 + 18 * 0.3
  const startY = H / 2 - ((chars.length - 1) * advance) / 2
  chars.forEach((ch, i) => {
    if (ch === ' ') return
    ctx.fillText(ch, W / 2, startY + i * advance)
  })

  return toTexture(canvas)
}

/** 封面斜向高光：透明底上一条白色对角渐变，峰值 alpha 3% */
export function makeCoverSheenTexture(): THREE.CanvasTexture {
  const W = 256
  const H = 360
  const [canvas, ctx] = createCanvas(W, H)
  ctx.clearRect(0, 0, W, H)
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, 'rgba(255,255,255,0)')
  g.addColorStop(0.32, 'rgba(255,255,255,.012)')
  g.addColorStop(0.45, 'rgba(255,255,255,.03)')
  g.addColorStop(0.58, 'rgba(255,255,255,.012)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  return toTexture(canvas)
}

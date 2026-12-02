import * as THREE from 'three'
import blocks from '../data/blocks.json'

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

/** 可复现的伪随机数（mulberry32），保证每次生成的纹理一致 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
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

/** 压凹效果：下侧 1px 高光 + 上侧 1px 阴影 + 实色；对比度较旧版降 30% */
function drawEmbossed(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  spacing = 0,
) {
  ctx.fillStyle = 'rgba(255,252,244,.385)'
  drawSpaced(ctx, text, x, y + 1, spacing)
  ctx.fillStyle = 'rgba(60,52,40,.245)'
  drawSpaced(ctx, text, x, y - 1, spacing)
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

export const COTTON_BASE = '#F3EBD8'

let cottonCanvas: HTMLCanvasElement | null = null

/** 可平铺的值噪声：周期 period 个格点，双三次平滑插值，返回 0..1 */
function tileableValueNoise(rnd: () => number, period: number) {
  const lattice = new Float32Array(period * period)
  for (let i = 0; i < lattice.length; i++) lattice[i] = rnd()
  const at = (x: number, y: number) => lattice[(((y % period) + period) % period) * period + (((x % period) + period) % period)]
  const fade = (t: number) => t * t * (3 - 2 * t)
  return (u: number, v: number) => {
    const x = u * period
    const y = v * period
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const fx = fade(x - x0)
    const fy = fade(y - y0)
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx
    return a + (b - a) * fy
  }
}

/**
 * 冷压棉纸 512²（OJO 参数）：底色 → 4-octave 可平铺值噪声（云斑）→ 220 条长纤维
 * → 380 个微凸点 → ±4 颗粒 → 约 0.4px 模糊。封面色图与 bumpMap 共用同一张源图。
 */
function cottonPaperCanvas(): HTMLCanvasElement {
  if (cottonCanvas) return cottonCanvas
  const S = 512
  const rnd = seededRandom(20260131)
  const [canvas, ctx] = createCanvas(S, S)
  ctx.fillStyle = COTTON_BASE
  ctx.fillRect(0, 0, S, S)

  // 4-octave 噪声 + 颗粒，直接作用到像素：大尺度 ±7 → 细尺度 ±1
  const octaves = [4, 8, 16, 32].map((period) => tileableValueNoise(rnd, period))
  const weights = [7, 4, 2, 1]
  const img = ctx.getImageData(0, 0, S, S)
  const d = img.data
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let n = 0
      for (let o = 0; o < 4; o++) n += (octaves[o](x / S, y / S) - 0.5) * 2 * weights[o]
      n += (rnd() - 0.5) * 8
      const i = (y * S + x) * 4
      d[i] = Math.max(0, Math.min(255, d[i] + n))
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n))
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n * 1.1))
    }
  }
  ctx.putImageData(img, 0, 0)

  // 在 9 宫格位置各画一次，保证跨接缝无断口
  const tiled = (draw: (ox: number, oy: number) => void) => {
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) draw(ox, oy)
  }

  // 220 条长纤维：长 8–40px、宽 0.6–1.2px、随机角度、alpha 0.03–0.08，深浅各半
  ctx.lineCap = 'round'
  for (let i = 0; i < 220; i++) {
    const x = rnd() * S
    const y = rnd() * S
    const len = 8 + rnd() * 32
    const ang = rnd() * Math.PI * 2
    const bend = (rnd() - 0.5) * len * 0.35
    const dx = Math.cos(ang) * len
    const dy = Math.sin(ang) * len
    const lw = 0.6 + rnd() * 0.6
    const a = 0.03 + rnd() * 0.05
    const stroke = i % 2 === 0 ? `rgba(92,80,60,${a.toFixed(3)})` : `rgba(255,253,247,${(a * 1.4).toFixed(3)})`
    tiled((ox, oy) => {
      const x0 = x + ox
      const y0 = y + oy
      if (x0 < -48 || x0 > S + 48 || y0 < -48 || y0 > S + 48) return
      ctx.lineWidth = lw
      ctx.strokeStyle = stroke
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      ctx.quadraticCurveTo(x0 + dx / 2 - Math.sin(ang) * bend, y0 + dy / 2 + Math.cos(ang) * bend, x0 + dx, y0 + dy)
      ctx.stroke()
    })
  }

  // 380 个微凸点：上亮下暗的小圆斑，半径 0.8–2.4px
  for (let i = 0; i < 380; i++) {
    const x = rnd() * S
    const y = rnd() * S
    const r = 0.8 + rnd() * 1.6
    const a = 0.04 + rnd() * 0.05
    tiled((ox, oy) => {
      const x0 = x + ox
      const y0 = y + oy
      if (x0 < -4 || x0 > S + 4 || y0 < -4 || y0 > S + 4) return
      ctx.fillStyle = `rgba(255,253,246,${(a * 1.3).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(x0 - r * 0.3, y0 - r * 0.3, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = `rgba(90,78,58,${a.toFixed(3)})`
      ctx.beginPath()
      ctx.arc(x0 + r * 0.35, y0 + r * 0.35, r * 0.8, 0, Math.PI * 2)
      ctx.fill()
    })
  }

  // 约 0.4px 模糊：缩到 0.5 再放大，两次，与原图 6:4 混合保留颗粒
  const [half, hctx] = createCanvas(S / 2, S / 2)
  hctx.imageSmoothingQuality = 'high'
  for (let pass = 0; pass < 2; pass++) {
    hctx.clearRect(0, 0, S / 2, S / 2)
    hctx.drawImage(canvas, 0, 0, S / 2, S / 2)
    ctx.globalAlpha = 0.4
    ctx.drawImage(half, 0, 0, S, S)
    ctx.globalAlpha = 1
  }

  cottonCanvas = canvas
  return canvas
}

/** 冷压棉纸纹理（用作 bumpMap / 色图），默认 repeat 3×4、anisotropy 8 */
export function makeCottonPaper(repeatX = 3, repeatY = 4): THREE.CanvasTexture {
  const tex = toTexture(cottonPaperCanvas(), true)
  tex.repeat.set(repeatX, repeatY)
  tex.anisotropy = 8
  return tex
}

export function makeCoverTexture(): THREE.CanvasTexture {
  const W = 1024
  const H = 1434
  const [canvas, ctx] = createCanvas(W, H)

  // 底：冷压棉纸，平铺尺寸与封面 bumpMap 的 repeat(3,4) 对齐，色斑与凹凸同位
  ctx.fillStyle = COTTON_BASE
  ctx.fillRect(0, 0, W, H)
  const cotton = cottonPaperCanvas()
  const tw = W / 3
  const th = H / 4
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 3; tx++) ctx.drawImage(cotton, tx * tw, ty * th, tw, th)
  }

  // 压凹文字：本体 #6E675B，字号较旧版收 10%，四边留白加大
  const INK = '#6E675B'
  const INK_SOFT = '#8C8576'
  const LEFT = 124
  ctx.textAlign = 'left'

  // 顶部小标签
  ctx.textBaseline = 'top'
  ctx.font = `400 11px ${FONT_STACK}`
  drawEmbossed(ctx, 'ATE · 芯片测试', LEFT + 4, 170, INK_SOFT, 11 * 0.32)

  // 主标题（两行），整体中心约在 38% 高度：左中偏上
  ctx.textBaseline = 'alphabetic'
  ctx.font = `600 86px ${FONT_STACK}`
  const titleSpacing = 86 * -0.01
  const titleLines = ['把芯片', '测明白']
  const lineHeight = 101
  const firstBaseline = Math.round(H * 0.38) - lineHeight / 2 + 29
  titleLines.forEach((line, i) => {
    drawEmbossed(ctx, line, LEFT, firstBaseline + i * lineHeight, INK, titleSpacing)
  })
  const titleBottom = firstBaseline + (titleLines.length - 1) * lineHeight + 11

  // 短线（压凹：上暗下亮）
  const ruleY = Math.round(titleBottom + 36) + 0.5
  ctx.lineWidth = 1
  ctx.strokeStyle = 'rgba(60,52,40,.18)'
  ctx.beginPath()
  ctx.moveTo(LEFT + 4, ruleY - 1)
  ctx.lineTo(LEFT + 4 + 65, ruleY - 1)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255,252,244,.3)'
  ctx.beginPath()
  ctx.moveTo(LEFT + 4, ruleY)
  ctx.lineTo(LEFT + 4 + 65, ruleY)
  ctx.stroke()

  // 副标题：放到封面下部（参考帧 f_01）
  ctx.textBaseline = 'top'
  ctx.font = `400 23px ${FONT_STACK}`
  const subLines = wrapChars(ctx, '从一颗芯片做完，到把它测明白。', W - LEFT * 2, 0, 2)
  const subTop = Math.round(H * 0.72)
  subLines.forEach((line, i) => {
    drawEmbossed(ctx, line, LEFT + 4, subTop + i * 34, INK)
  })

  // 底部信息
  ctx.textBaseline = 'alphabetic'
  ctx.font = `400 14px ${FONT_STACK}`
  drawEmbossed(ctx, '5 部分 · 44 章 · 2026', LEFT + 4, H - 132, INK_SOFT, 1)

  const tex = toTexture(canvas)
  tex.anisotropy = 8
  return tex
}

export type PageEdgeOptions = {
  /** 逐层交替的两档底色（自下而上：第 0 层用 colors[0]） */
  colors?: [string, string]
  /** 左侧（u=0，书脊方向）渐暗 */
  shadeLeft?: boolean
  /** true：u 方向重复（BookModel 的 uv 按 0.2 m 平铺）；false：ClampToEdge */
  repeatS?: boolean
}

/**
 * 纸口纹理：只有纯水平细线，没有任何竖线 / 斜线。
 * 画布自下而上等分为 layers 条带（与纸叠层数一致），两档底色交替，
 * 层间 0.6px rgba(43,36,28,0.13) 分界线；可选左侧渐暗。
 */
export function makePageEdgeTexture(layers: number, opts: PageEdgeOptions = {}): THREE.CanvasTexture {
  const { colors = ['#D4CBBA', '#CEC5B4'], shadeLeft = true, repeatS = false } = opts
  const W = 256
  const H = 1024
  const [canvas, ctx] = createCanvas(W, H)
  const band = H / layers
  // 画布 y 向下，纹理 v=0 在画布底部：第 k 层（自下而上）占 [H-(k+1)band, H-k·band]
  for (let k = 0; k < layers; k++) {
    ctx.fillStyle = colors[k % 2]
    ctx.fillRect(0, H - (k + 1) * band, W, band)
  }
  ctx.fillStyle = 'rgba(43,36,28,0.13)'
  for (let k = 1; k < layers; k++) ctx.fillRect(0, H - k * band - 0.3, W, 0.6)

  if (shadeLeft) {
    const g = ctx.createLinearGradient(0, 0, W, 0)
    g.addColorStop(0, 'rgba(43,36,28,0.16)')
    g.addColorStop(0.12, 'rgba(43,36,28,0.05)')
    g.addColorStop(0.3, 'rgba(43,36,28,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
  }

  const tex = toTexture(canvas, true)
  tex.wrapS = repeatS ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  tex.anisotropy = 8
  return tex
}

/** 书脊布纹（长 0.826 m）：比封面 #F3EBD8 深约 5%，细斜纹 + 微噪，两端各一道压槽；u 绕书脊弧、v 沿书长 */
export function makeSpineTexture(): THREE.CanvasTexture {
  const W = 128
  const H = 1664
  const rnd = seededRandom(4242)
  const [canvas, ctx] = createCanvas(W, H)
  ctx.fillStyle = '#E7DFCD'
  ctx.fillRect(0, 0, W, H)

  // 斜纹：两组 45° 细线，间距 3px
  ctx.lineWidth = 1
  for (let k = -H; k < W + H; k += 3) {
    ctx.strokeStyle = `rgba(80,70,52,${(0.04 + rnd() * 0.03).toFixed(3)})`
    ctx.beginPath()
    ctx.moveTo(k, 0)
    ctx.lineTo(k + H, H)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255,252,244,.05)'
    ctx.beginPath()
    ctx.moveTo(k + 1, 0)
    ctx.lineTo(k + 1 + H, H)
    ctx.stroke()
  }
  addNoise(ctx, W, H, 4)

  // 两端压槽：距端 6 mm，宽约 2 mm（暗槽 + 下侧高光）
  const pxPerM = H / 0.826
  for (const yc of [0.006 * pxPerM, H - 0.006 * pxPerM]) {
    const w = 0.002 * pxPerM
    ctx.fillStyle = 'rgba(70,60,44,.26)'
    ctx.fillRect(0, yc - w / 2, W, w)
    ctx.fillStyle = 'rgba(255,252,244,.22)'
    ctx.fillRect(0, yc + w / 2, W, 1.5)
  }

  // 竖排文字（压凹）
  ctx.font = `400 34px ${FONT_STACK}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const chars = [...'ATE · 把芯片测明白']
  const advance = 34 * 1.32
  const startY = H / 2 - ((chars.length - 1) * advance) / 2
  chars.forEach((ch, i) => {
    if (ch === ' ') return
    const cy = startY + i * advance
    ctx.fillStyle = 'rgba(255,252,244,.3)'
    ctx.fillText(ch, W / 2, cy + 1)
    ctx.fillStyle = 'rgba(60,52,40,.2)'
    ctx.fillText(ch, W / 2, cy - 1)
    ctx.fillStyle = '#7A7364'
    ctx.fillText(ch, W / 2, cy)
  })

  const tex = toTexture(canvas)
  tex.anisotropy = 8
  return tex
}

/**
 * 封面印刷面专用 bumpMap（uv 0..1 覆盖整张封面，不平铺）：
 * 棉纸源图按 3×4 铺满（与原 coverBump repeat(3,4) 等效），再在 grooveU 处画压槽：
 * 柔边暗带（下凹）+ 右侧 1.5px 淡高光（受光的槽肩）。只作凹凸，不改封面颜色。
 */
export function makeCoverBumpTexture(grooveU: number, grooveWidthU: number): THREE.CanvasTexture {
  const W = 1024
  const H = 1434
  const [canvas, ctx] = createCanvas(W, H)
  const cotton = cottonPaperCanvas()
  const tw = W / 3
  const th = H / 4
  for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 3; tx++) ctx.drawImage(cotton, tx * tw, ty * th, tw, th)

  const cx = grooveU * W
  const hw = Math.max(3, (grooveWidthU * W) / 2)
  const g = ctx.createLinearGradient(cx - hw * 1.6, 0, cx + hw * 1.6, 0)
  g.addColorStop(0, 'rgba(0,0,0,0)')
  g.addColorStop(0.3, 'rgba(0,0,0,0.22)')
  g.addColorStop(0.5, 'rgba(0,0,0,0.34)')
  g.addColorStop(0.7, 'rgba(0,0,0,0.22)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(cx - hw * 1.6, 0, hw * 3.2, H)
  ctx.fillStyle = 'rgba(255,255,255,0.28)'
  ctx.fillRect(cx + hw * 1.6, 0, 1.5, H)

  const tex = toTexture(canvas)
  tex.colorSpace = THREE.NoColorSpace
  tex.anisotropy = 8
  return tex
}

/** 书下「环境吸收」贴图：中心 rgba(0,0,0,.28) → 边缘 0 */
export function makeGroundAOTexture(): THREE.CanvasTexture {
  const S = 256
  const [canvas, ctx] = createCanvas(S, S)
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  g.addColorStop(0, 'rgba(0,0,0,.28)')
  g.addColorStop(0.45, 'rgba(0,0,0,.2)')
  g.addColorStop(0.75, 'rgba(0,0,0,.07)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  return toTexture(canvas)
}

// ---------- 目录页（摊开书的左右印刷页） ----------

type ContentsChapter = { num: string; title: string; minutes: number; ready: boolean }
type ContentsBlock = { num: number; title: string; tagline: string; chapters: ContentsChapter[] }

const CONTENTS_PAPER = '#EDE5D2'
const CONTENTS_INK = '#1F1D1A'
/** 次级文字：45% 灰（实色，不再用半透明油墨，避免在纸底上发虚） */
const CONTENTS_INK_2 = '#77716A'
const CONTENTS_RULE = 'rgba(35,33,30,.2)'
/** 字号整体放大：原 12% 基础上再 +15% */
const FS = 1.12 * 1.15
const px = (n: number) => Math.round(n * FS)

/** 极轻纸面颗粒：±2.5 灰度噪声 + 少量偏暖的细斑，种子固定 */
function paperGrain(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const rnd = seededRandom(seed)
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 5
    d[i] = Math.max(0, Math.min(255, d[i] + n))
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n))
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n * 1.15))
  }
  ctx.putImageData(img, 0, 0)
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(110,92,64,${(0.03 + rnd() * 0.04).toFixed(3)})`
    ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 1.5, 1 + rnd() * 1.5)
  }
}

/** 字号自适应：超宽时逐级缩小，直到 minSize */
function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, minSize: number, maxW: number) {
  let s = size
  ctx.font = `${weight} ${s}px ${FONT_STACK}`
  while (s > minSize && ctx.measureText(text).width > maxW) {
    s -= 1
    ctx.font = `${weight} ${s}px ${FONT_STACK}`
  }
  return s
}

/**
 * 目录印刷页贴图，比例 0.292:0.826（1024×2897）。
 * left：「目录 / CONTENTS」+ 5 个部分；right：第 1 部分标题 + 各章。
 */
const contentsCache: Partial<Record<'left' | 'right', THREE.CanvasTexture>> = {}

/** 同一 kind 只画一次画布，之后都返回同一张纹理（调用方不要 dispose） */
export function makeContentsTexture(kind: 'left' | 'right'): THREE.CanvasTexture {
  return (contentsCache[kind] ??= drawContentsTexture(kind))
}

function drawContentsTexture(kind: 'left' | 'right'): THREE.CanvasTexture {
  const W = 1024
  const H = Math.round((W * 0.826) / 0.292)
  const [canvas, ctx] = createCanvas(W, H)
  const data = blocks as ContentsBlock[]

  ctx.fillStyle = CONTENTS_PAPER
  ctx.fillRect(0, 0, W, H)
  paperGrain(ctx, W, H, kind === 'left' ? 1201 : 1202)

  const MX = Math.round(W * 0.12)
  const MY = Math.round(H * 0.1)
  const R = W - MX
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'

  const rule = (y: number, x0 = MX, x1 = R) => {
    ctx.fillStyle = CONTENTS_RULE
    ctx.fillRect(x0, Math.round(y), x1 - x0, 2)
  }

  if (kind === 'left') {
    // 页眉：目录 / CONTENTS
    let y = MY + px(72)
    ctx.fillStyle = CONTENTS_INK
    ctx.font = `600 ${px(72)}px ${FONT_STACK}`
    drawSpaced(ctx, '目录', MX, y, px(72) * 0.12)
    ctx.fillStyle = CONTENTS_INK_2
    ctx.font = `400 ${px(24)}px ${FONT_STACK}`
    drawSpaced(ctx, 'CONTENTS', MX + 4, y + px(24) * 2.1, px(24) * 0.32)
    y += px(24) * 2.1 + 60
    rule(y)
    y += 40

    // 5 个部分行
    const NUM_W = 96
    const BAR_W = 120
    const TITLE_SIZE = px(42)
    const META_SIZE = px(26)
    data.forEach((b) => {
      const total = b.chapters.length
      const minutes = b.chapters.reduce((s, c) => s + c.minutes, 0)
      const ready = b.chapters.filter((c) => c.ready).length

      y += TITLE_SIZE * 2.1
      ctx.fillStyle = CONTENTS_INK_2
      ctx.font = `600 ${TITLE_SIZE}px ${FONT_STACK}`
      ctx.fillText(String(b.num).padStart(2, '0'), MX, y)
      ctx.fillStyle = CONTENTS_INK
      fitFont(ctx, b.title, 600, TITLE_SIZE, px(30), R - MX - NUM_W)
      ctx.fillText(b.title, MX + NUM_W, y)

      // 『N 章 · 约 M 分钟』+ 右侧细进度条（已就绪章节占比）
      const metaY = y + META_SIZE * 2.0
      ctx.fillStyle = CONTENTS_INK_2
      ctx.font = `400 ${META_SIZE}px ${FONT_STACK}`
      ctx.fillText(`${total} 章 · 约 ${minutes} 分钟`, MX + NUM_W, metaY)
      const barY = Math.round(metaY - META_SIZE * 0.4)
      ctx.fillStyle = 'rgba(35,33,30,.14)'
      ctx.fillRect(R - BAR_W, barY, BAR_W, 5)
      ctx.fillStyle = CONTENTS_INK
      ctx.fillRect(R - BAR_W, barY, Math.round((BAR_W * ready) / Math.max(total, 1)), 5)

      y = metaY + 52
      rule(y, MX + NUM_W)
    })
  } else {
    const b = data[0]
    // 部分标题
    let y = MY + 30
    ctx.fillStyle = CONTENTS_INK_2
    ctx.font = `400 ${px(26)}px ${FONT_STACK}`
    drawSpaced(ctx, `第 ${String(b.num).padStart(2, '0')} 部分`, MX, y, px(26) * 0.2)
    y += px(64) * 1.7
    ctx.fillStyle = CONTENTS_INK
    fitFont(ctx, b.title, 600, px(64), px(44), R - MX)
    ctx.fillText(b.title, MX, y)
    y += px(28) * 2.1
    ctx.fillStyle = CONTENTS_INK_2
    fitFont(ctx, b.tagline, 400, px(28), px(22), R - MX)
    ctx.fillText(b.tagline, MX, y)
    y += 60
    rule(y)
    y += 30

    // 各章行：编号、标题、分钟、右侧小圆点（实心 = 已就绪）
    const NUM_W = 96
    const ROW_SIZE = px(36)
    /** 章行行距：略放大（2.2 → 2.4 倍字号，行下留白 34 → 38） */
    const ROW_LEAD = 2.4
    const DOT_R = px(7)
    const MIN_RIGHT = R - DOT_R * 2 - 28
    b.chapters.forEach((c) => {
      y += ROW_SIZE * ROW_LEAD
      ctx.fillStyle = CONTENTS_INK_2
      ctx.font = `400 ${px(30)}px ${FONT_STACK}`
      ctx.fillText(c.num, MX, y)

      ctx.textAlign = 'right'
      ctx.font = `400 ${px(26)}px ${FONT_STACK}`
      const minText = `${c.minutes} 分钟`
      const minW = ctx.measureText(minText).width
      ctx.fillText(minText, MIN_RIGHT, y)
      ctx.textAlign = 'left'

      ctx.fillStyle = CONTENTS_INK
      fitFont(ctx, c.title, 400, ROW_SIZE, px(26), MIN_RIGHT - minW - 32 - (MX + NUM_W))
      ctx.fillText(c.title, MX + NUM_W, y)

      const cx = R - DOT_R
      const cy = y - ROW_SIZE * 0.36
      ctx.beginPath()
      ctx.arc(cx, cy, DOT_R, 0, Math.PI * 2)
      if (c.ready) {
        ctx.fillStyle = CONTENTS_INK
        ctx.fill()
      } else {
        ctx.lineWidth = 2
        ctx.strokeStyle = CONTENTS_INK_2
        ctx.stroke()
      }

      y += 38
      rule(y, MX + NUM_W)
    })
  }

  // 底部页码（外侧）
  ctx.fillStyle = CONTENTS_INK_2
  ctx.font = `400 ${px(26)}px ${FONT_STACK}`
  ctx.textAlign = kind === 'left' ? 'left' : 'right'
  ctx.fillText(kind === 'left' ? 'iv' : 'v', kind === 'left' ? MX : R, H - MY * 0.55)
  ctx.textAlign = 'left'

  const tex = toTexture(canvas)
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.anisotropy = 8
  return tex
}

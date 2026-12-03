import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { makeContentsTexture, makeFlipGrainTexture, makePageEdgeTexture, seededRandom } from './bookTextures.ts'
import { CLOSED_BOOK_BOUNDS, ClosedBook, SPINE_X as CLOSED_SPINE_X } from './BookModel.tsx'
import { fitClosedPose } from './fit.ts'

export type CameraPose = { pos: [number, number, number]; look: [number, number, number]; fov: number }

/** 合上书在世界中的偏移与 yaw（与 BookStage 的 ParallaxBook 一致），视差 ±0.03 取最坏情况 */
export const CLOSED_BASE_YAW = -0.06
export const CLOSED_OFFSET: [number, number, number] = [0, 0, 0.03]
/** 桌面摊开态书心 x（m）：把画幅中实测偏右的 80px 拉回中线；手机端见 fitMobileOpen */
const OPEN_CENTER_X = -0.048
const PARALLAX_YAW = 0.03

/**
 * 合上态取景：由 fitDistance + 角点投影求距离，fovY 30。
 * 竖屏 pitch 52°，横屏 pitch 46°；左右各留 ≥ 8% 视口宽度（验收线 7%）。
 */
export function closedPose(aspect: number): CameraPose {
  const portrait = aspect < 1
  return fitClosedPose(
    {
      ...CLOSED_BOOK_BOUNDS,
      offset: CLOSED_OFFSET,
      yaws: [CLOSED_BASE_YAW - PARALLAX_YAW, CLOSED_BASE_YAW, CLOSED_BASE_YAW + PARALLAX_YAW],
    },
    aspect,
    30,
    portrait ? 52 : 46,
    0.08,
    portrait ? 0.1 : 0.14,
    portrait ? 0 : 0.04,
  )
}

const viewportAspect = () =>
  typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerWidth / window.innerHeight : 16 / 10

// 摊开态取景：双页（含外伸的封面板）半宽 / 半深，用于角点安全校正
const OPEN_HALF_W = 0.31
const OPEN_HALF_D = 0.43
// 低机位长焦：仰角 ≈26°，相机到书心 1.6m（桌面）/ 2.4m（手机）
const OPEN_LOOK: [number, number, number] = [0, 0.06, 0]
const MOBILE_OPEN_POSE: CameraPose = { pos: [0, 1.12, 2.14], look: OPEN_LOOK, fov: 34 }
const DESKTOP_OPEN_POSE: CameraPose = { pos: [0, 0.79, 1.45], look: OPEN_LOOK, fov: 20 }

/** 安全校正验收线：|x| < 0.93、|y| < 0.86（上下各留 ≥7% 画面高度，露出接地阴影） */
const NDC_X_LIMIT = 0.93
const NDC_Y_LIMIT = 0.86
const OPEN_FIT_STEP = 1.03
const OPEN_FIT_MAX_ITER = 8

const _fitCam = new THREE.PerspectiveCamera()
const _fitV = new THREE.Vector3()

/**
 * 固定摊开位姿 + 安全校正：四角（按 OPEN_YAW 旋转、置于纸面高度）投影到相机，
 * 有角越线就沿 look→pos 方向把距离 ×1.03，最多 8 次。
 */
function safeOpenPose(base: CameraPose, aspect: number): CameraPose {
  const c = Math.cos(OPEN_YAW)
  const s = Math.sin(OPEN_YAW)
  const corners: THREE.Vector3[] = []
  for (const x of [-OPEN_HALF_W, OPEN_HALF_W])
    for (const z of [-OPEN_HALF_D, OPEN_HALF_D]) corners.push(new THREE.Vector3(x * c + z * s, PAGE_Y, -x * s + z * c))

  const look = new THREE.Vector3(...base.look)
  const offset = new THREE.Vector3(...base.pos).sub(look)
  _fitCam.fov = base.fov
  _fitCam.aspect = aspect
  _fitCam.near = 0.05
  _fitCam.far = 20
  _fitCam.updateProjectionMatrix()
  const project = () => {
    _fitCam.position.copy(look).add(offset)
    _fitCam.lookAt(look)
    _fitCam.updateMatrixWorld()
    return corners.map((p) => {
      _fitV.copy(p).project(_fitCam)
      return [_fitV.x, _fitV.y] as [number, number]
    })
  }
  let ndc = project()
  const inside = () => ndc.every(([x, y]) => Math.abs(x) < NDC_X_LIMIT && Math.abs(y) < NDC_Y_LIMIT)
  for (let i = 0; i < OPEN_FIT_MAX_ITER && !inside(); i++) {
    offset.multiplyScalar(OPEN_FIT_STEP)
    ndc = project()
  }
  const pos = look.clone().add(offset)
  const pose: CameraPose = { pos: [pos.x, pos.y, pos.z], look: base.look, fov: base.fov }
  if (import.meta.env.DEV) {
    const ys = ndc.map(([, y]) => y)
    console.log('[OpenBook] open pose', {
      heightFrac: +((Math.max(...ys) - Math.min(...ys)) / 2).toFixed(3),
      aspect: +aspect.toFixed(3),
      pos: pose.pos.map((v) => +v.toFixed(4)),
      fov: pose.fov,
      inside: inside(),
      cornersNDC: ndc.map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]),
    })
  }
  return pose
}

// 手机摊开态定距：双页（含封面板，半宽 OPEN_HALF_W）占屏宽 0.89（验收 0.88–0.90），占高 ≤ 0.93
const MOBILE_OPEN_WIDTH_FRAC = 0.905
const MOBILE_OPEN_HEIGHT_MAX = 0.93
const MOBILE_FIT_ITER = 24

/**
 * 手机专用：look 与仰角不动（只沿 look→pos 缩放距离），角点投影迭代求距离，
 * 同时求书心 x 使投影后的左右边界关于视口中线对称（偏差 ≤ 1% 屏宽）。
 */
function fitMobileOpen(aspect: number): { pose: CameraPose; centerX: number } {
  const base = MOBILE_OPEN_POSE
  const c = Math.cos(OPEN_YAW)
  const s = Math.sin(OPEN_YAW)
  const local: [number, number][] = []
  for (const x of [-OPEN_HALF_W, OPEN_HALF_W]) for (const z of [-OPEN_HALF_D, OPEN_HALF_D]) local.push([x, z])

  const look = new THREE.Vector3(...base.look)
  const dir = new THREE.Vector3(...base.pos).sub(look)
  let dist = dir.length()
  dir.normalize()
  _fitCam.fov = base.fov
  _fitCam.aspect = aspect
  _fitCam.near = 0.05
  _fitCam.far = 20
  _fitCam.updateProjectionMatrix()

  const measure = (d: number, cx: number) => {
    _fitCam.position.copy(look).addScaledVector(dir, d)
    _fitCam.lookAt(look)
    _fitCam.updateMatrixWorld()
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const [x, z] of local) {
      _fitV.set(cx + x * c + z * s, PAGE_Y, -x * s + z * c).project(_fitCam)
      minX = Math.min(minX, _fitV.x)
      maxX = Math.max(maxX, _fitV.x)
      minY = Math.min(minY, _fitV.y)
      maxY = Math.max(maxY, _fitV.y)
    }
    return { width: (maxX - minX) / 2, height: (maxY - minY) / 2, center: (maxX + minX) / 2 }
  }

  let cx = 0
  let m = measure(dist, cx)
  for (let i = 0; i < MOBILE_FIT_ITER; i++) {
    // 占宽 ∝ 1/距离；书心 x 按「1m 平移 ≈ width/OPEN_HALF_W 个 NDC 单位」线性校正
    dist *= m.width / MOBILE_OPEN_WIDTH_FRAC
    m = measure(dist, cx)
    cx -= (m.center * OPEN_HALF_W) / Math.max(m.width, 1e-3)
    m = measure(dist, cx)
    if (Math.abs(m.width - MOBILE_OPEN_WIDTH_FRAC) < 0.002 && Math.abs(m.center) < 0.004) break
  }
  // 竖屏一般够不着；若超高则拉远到占高 ≤ 0.93
  for (let i = 0; i < 8 && m.height > MOBILE_OPEN_HEIGHT_MAX; i++) {
    dist *= m.height / MOBILE_OPEN_HEIGHT_MAX + 0.002
    m = measure(dist, cx)
  }
  const pos = look.clone().addScaledVector(dir, dist)
  if (import.meta.env.DEV)
    console.log('[OpenBook] mobile open fit', {
      aspect: +aspect.toFixed(3),
      widthFrac: +m.width.toFixed(3),
      heightFrac: +m.height.toFixed(3),
      centerNDC: +m.center.toFixed(4),
      centerX: +cx.toFixed(4),
      dist: +dist.toFixed(4),
    })
  return { pose: { pos: [pos.x, pos.y, pos.z], look: base.look, fov: base.fov }, centerX: cx }
}

export function openPose(mobile: boolean, aspect: number): CameraPose {
  return mobile ? fitMobileOpen(aspect).pose : safeOpenPose(DESKTOP_OPEN_POSE, aspect)
}

export function cameraPoses(
  mobile: boolean,
  aspect = viewportAspect(),
): { closed: CameraPose; open: CameraPose; openCenterX: number } {
  if (mobile) {
    const fit = fitMobileOpen(aspect)
    return { closed: closedPose(aspect), open: fit.pose, openCenterX: fit.centerX }
  }
  return { closed: closedPose(aspect), open: safeOpenPose(DESKTOP_OPEN_POSE, aspect), openCenterX: OPEN_CENTER_X }
}

export const MOBILE_BREAKPOINT = 820

// ---------- 时序（ms）----------
const CAM_MS = 800 // 0–800 相机插值 + 书本 yaw
const FLIP_START_MS = 150 // 封面开始翻
const COVER_END_MS = 850 // 封面转完 180°
const PAGE_START_MS = 150 // 翻动页（衬页）与封面同时抬起
const PAGE_END_MS = 900 // 翻动页转完（比封面 850 慢半拍）
const TOTAL_MS = 1200
const OPEN_YAW = 0.12

// ---------- 颜色 ----------
const PAPER = '#F6EBD6'
/** 印刷页材质乘色（Lambert 无环境光照，较 Physical 版 #ECE6DA 提亮一档） */
const PRINT_TINT = '#FFFFFF'
/** 翻动页两面的材质乘色：比印刷页低一点点，避免翻起时正面一片死白 */
const FLIP_TINT = '#F7EEDC'
const COVER_COLOR = '#F1E5CF'
/** 书脊圆柱压暗：中缝读成暗沟 */
const SPINE_COLOR = '#C9BBA2'
const BOARD_EDGE_COLOR = '#2E2820'

// ---------- 尺寸 ----------
const PAGE_W = 0.292
const PAGE_D = 0.826
const SPINE_GAP = 0.004 // 印刷页内沿离书脊中线

// 左右硬壳板：内沿贴书脊，外沿比页面外伸 10mm
const BOARD_W = 0.302
const BOARD_X0 = 0.004
const BOARD_T = 0.0028
const BOARD_D = 0.844
const BOARD_EDGE = 0.0006 // 板下深缝 0.6mm

// 纸页叠
const STACK_LAYERS = 10
const LAYER_T = 0.0018 // 每侧约 18mm，摊开后侧壁可见
const STACK_TOP = BOARD_T + STACK_LAYERS * LAYER_T
const PAGE_Y = STACK_TOP + 0.0004 // 印刷页基准高度

// 封面：合上时盖在右侧纸页上方，绕书脊轴（x=0）转 0→PI 落到左侧（内衬朝上）
const COVER_CLOSED_Y = PAGE_Y + 0.0012 + BOARD_T / 2
const COVER_HINGE_Y = (BOARD_T / 2 + COVER_CLOSED_Y) / 2
const COVER_DY = (COVER_CLOSED_Y - BOARD_T / 2) / 2
const COVER_LINING = '#E4DAC6'

const SPINE_R = 0.004
const BOARD_SIDE_COLOR = '#E3D5BC' // 封面板侧边奶白

// ---------- 工具 ----------
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const PI = Math.PI

/**
 * 摊开页的静态形状：u = 离书脊的归一化距离（0 书脊，1 前口），v = 沿书高 0..1。
 * 书脊侧下凹 -0.003，外沿 +0.0015，前口再微翘一点。
 */
/** 中缝下压带宽（m）：离中缝 0–28mm 内 y 下压 -0.004·(1 - d/0.028)² */
const GUTTER_PRESS_W = 0.028
const GUTTER_PRESS_DEPTH = 0.004
function pageShape(u: number, v: number) {
  const d = u * PAGE_W
  const press = d < GUTTER_PRESS_W ? -GUTTER_PRESS_DEPTH * Math.pow(1 - d / GUTTER_PRESS_W, 2) : 0
  const gutter = -0.003 * Math.pow(1 - u, 3) + press
  const outer = 0.0015 * u * u
  const fore = 0.0006 * smoothstep(0.9, 1, u) * (0.6 + 0.4 * Math.sin(PI * v))
  return gutter + outer + fore
}

/** 每层纸叠的内沿 u：保证纸叠顶面始终在下凹的印刷页下面 */
/** 右页被翻动页压下时的最大下沉（m） */
const PAGE_SAG_MAX = 0.0012
/** 纸叠顶面相对印刷页最低点（含 sag）再留的余量（m） */
const STACK_CLEARANCE = 0.0004

const STACK_INNER_U: number[] = Array.from({ length: STACK_LAYERS }, (_, i) => {
  const top = BOARD_T + (i + 1) * LAYER_T
  for (let u = 0; u <= 1; u += 0.005) {
    if (PAGE_Y + pageShape(u, 0) - PAGE_SAG_MAX - STACK_CLEARANCE >= top) return u
  }
  return 1
})

// ---------- 贴图 ----------
/**
 * 翻动页落在书页上的软影：白底 + 横向渐变，uv.x=0（书脊侧）rgba(0,0,0,.26)，60% 处归零。
 * 配合 MultiplyBlending + premultipliedAlpha：r187 下结果 = dst·mix(1, tex, opacity)，opacity 可直接做淡入淡出。
 */
function buildFlipShadowTex() {
  const W = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = 1
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, W, 1)
  const g = ctx.createLinearGradient(0, 0, W, 0)
  g.addColorStop(0, 'rgba(0,0,0,0.26)')
  g.addColorStop(0.6, 'rgba(0,0,0,0)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, 1)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** 中缝阴影：spineAtU0 为 true 时 uv.x=0 一侧最暗 */
function gutterShadeTexture(spineAtU0: boolean) {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 1
  const ctx = c.getContext('2d')!
  const g = spineAtU0 ? ctx.createLinearGradient(0, 0, 128, 0) : ctx.createLinearGradient(128, 0, 0, 0)
  // 渐变正好盖住中缝下压带（0–28mm）
  const end = GUTTER_PRESS_W / PAGE_W
  g.addColorStop(0, 'rgba(0,0,0,0.42)')
  g.addColorStop(end * 0.3, 'rgba(0,0,0,0.22)')
  g.addColorStop(end * 0.65, 'rgba(0,0,0,0.08)')
  g.addColorStop(end, 'rgba(0,0,0,0)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 1)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/**
 * 翻动页贴图：复制印刷页画布，再沿水平方向叠一层 multiply 渐变（uv.x = 0 为书脊侧）。
 * 静态页仍用原贴图，翻动页单独一份，渐变不会影响静态页。
 */
/** 弧顶受光带：中心 u、宽度（归一化）、峰值 alpha */
const FLIP_SHEEN_U = 0.575
const FLIP_SHEEN_W = 0.3
const FLIP_SHEEN_A = 0.1
/** 纸面高频纤维颗粒 alpha 范围 */
const FLIP_GRAIN_ALPHA: [number, number] = [0.03, 0.06]
/** 前口圆角半径（px） */
const FLIP_CORNER_R = 3
/** 沿 u（书脊 0 → 前口 1）的明暗带：亮度系数，分段线性 */
const FLIP_U_BAND: [number, number][] = [
  [0, 0.82],
  [0.18, 0.95],
  [0.42, 1.03],
  [0.58, 1.08],
  [0.78, 0.98],
  [1, 0.88],
]
/** 纸纹 multiply 叠加的平铺次数（x, y） */
const FLIP_GRAIN_REPEAT: [number, number] = [2, 6]

function flipBandAt(u: number): number {
  for (let i = 1; i < FLIP_U_BAND.length; i++) {
    const [u1, f1] = FLIP_U_BAND[i]
    if (u <= u1) {
      const [u0, f0] = FLIP_U_BAND[i - 1]
      return f0 + ((f1 - f0) * (u - u0)) / (u1 - u0)
    }
  }
  return FLIP_U_BAND[FLIP_U_BAND.length - 1][1]
}

/**
 * @param spineAtLeft 画布 x=0 是否为书脊侧（正面 true；背面画在未镜像的左页画布上，书脊在右）
 */
function shadedFlipTexture(
  src: THREE.CanvasTexture,
  stops: [number, string][],
  spineAtLeft: boolean,
  seed: number,
  grain: HTMLCanvasElement,
): THREE.CanvasTexture {
  const img = src.image as HTMLCanvasElement
  const c = document.createElement('canvas')
  const W = (c.width = img.width)
  const H = (c.height = img.height)
  const ctx = c.getContext('2d')!
  ctx.drawImage(img, 0, 0)
  const g = ctx.createLinearGradient(0, 0, W, 0)
  for (const [o, col] of stops) g.addColorStop(o, col)
  ctx.globalCompositeOperation = 'multiply'
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  ctx.globalCompositeOperation = 'source-over'

  // 沿 u 的明暗带（叠加在书脊压暗之上）：系数可 >1，multiply 做不到，逐像素按列缩放
  const colF = new Float32Array(W)
  for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W
    colF[x] = flipBandAt(spineAtLeft ? u : 1 - u)
  }
  const px = ctx.getImageData(0, 0, W, H)
  const d = px.data
  for (let y = 0; y < H; y++) {
    let i = y * W * 4
    for (let x = 0; x < W; x++, i += 4) {
      const f = colF[x]
      d[i] = Math.min(255, d[i] * f)
      d[i + 1] = Math.min(255, d[i + 1] * f)
      d[i + 2] = Math.min(255, d[i + 2] * f)
    }
  }
  ctx.putImageData(px, 0, 0)

  // 纸纹 multiply 叠加，平铺 2×6
  const pattern = ctx.createPattern(grain, 'repeat')
  if (pattern) {
    const [rx, ry] = FLIP_GRAIN_REPEAT
    pattern.setTransform(new DOMMatrix().scale(W / rx / grain.width, H / ry / grain.height))
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = pattern
    ctx.fillRect(0, 0, W, H)
    ctx.globalCompositeOperation = 'source-over'
  }

  // 以下在「x=0 书脊、x=W 前口」的坐标里画，背面整体水平镜像
  ctx.save()
  if (!spineAtLeft) {
    ctx.translate(W, 0)
    ctx.scale(-1, 1)
  }

  // A3 弧顶亮带：u≈0.5–0.65，宽 30%，高斯式淡入淡出
  const sigma = FLIP_SHEEN_W / 4
  const sheen = ctx.createLinearGradient(0, 0, W, 0)
  for (let i = 0; i <= 12; i++) {
    const o = FLIP_SHEEN_U - FLIP_SHEEN_W / 2 + (FLIP_SHEEN_W * i) / 12
    const d = o - FLIP_SHEEN_U
    const a = FLIP_SHEEN_A * Math.exp(-(d * d) / (2 * sigma * sigma))
    sheen.addColorStop(o, `rgba(255,248,232,${a.toFixed(4)})`)
  }
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, W, H)

  // A2 高频纤维颗粒：1px 点 + 2–4px 短线，深浅两色，按样式分批画
  const rnd = seededRandom(seed)
  const [a0, a1] = FLIP_GRAIN_ALPHA
  const dots = Math.round((W * H) / 70)
  for (const rgb of ['92,74,48', '255,252,244']) {
    for (let level = 0; level < 3; level++) {
      ctx.fillStyle = `rgba(${rgb},${(a0 + ((a1 - a0) * level) / 2).toFixed(3)})`
      for (let i = 0; i < dots / 6; i++) {
        const x = Math.floor(rnd() * W)
        const y = Math.floor(rnd() * H)
        const r = rnd()
        if (r < 0.82) ctx.fillRect(x, y, 1, 1)
        else if (r < 0.91) ctx.fillRect(x, y, 2 + Math.floor(rnd() * 3), 1)
        else ctx.fillRect(x, y, 1, 2 + Math.floor(rnd() * 3))
      }
    }
  }

  // A2 纸的切口厚度：前口与上下边最外 1px 暗线 + 里面 1px 亮线
  ctx.fillStyle = 'rgba(120,96,60,.22)'
  ctx.fillRect(0, 0, W, 1)
  ctx.fillRect(0, H - 1, W, 1)
  ctx.fillStyle = 'rgba(255,250,240,.35)'
  ctx.fillRect(0, 1, W - 1, 1)
  ctx.fillRect(0, H - 2, W - 1, 1)
  // 前口外缘（最外 1.5% 内）：最外 1.5px 暗线 + 紧邻内侧 2px 亮线
  ctx.fillStyle = 'rgba(118,94,58,.30)'
  ctx.fillRect(W - 1.5, 0, 1.5, H)
  ctx.fillStyle = 'rgba(255,250,240,.30)'
  ctx.fillRect(W - 3.5, 1, 2, H - 2)

  // A2 透光：上边缘内侧 3px 暖白，越靠前口越亮
  const glow = ctx.createLinearGradient(0, 0, W, 0)
  glow.addColorStop(0, 'rgba(255,246,228,0)')
  glow.addColorStop(1, 'rgba(255,246,228,.18)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 2, W - 2, 3)

  // A2 前口两个角 3px 圆角：挖掉圆弧外的角
  const r = FLIP_CORNER_R
  ctx.globalCompositeOperation = 'destination-out'
  ctx.fillStyle = '#000'
  ctx.beginPath()
  ctx.moveTo(W, 0)
  ctx.lineTo(W, r)
  ctx.arc(W - r, r, r, 0, -PI / 2, true)
  ctx.closePath()
  ctx.moveTo(W, H)
  ctx.lineTo(W - r, H)
  ctx.arc(W - r, H - r, r, PI / 2, 0, true)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
  ctx.globalCompositeOperation = 'source-over'

  const t = new THREE.CanvasTexture(c)
  t.colorSpace = src.colorSpace
  t.anisotropy = src.anisotropy
  t.minFilter = src.minFilter
  t.magFilter = src.magFilter
  t.generateMipmaps = src.generateMipmaps
  return t
}

type OpenBookTextures = {
  leftTex: THREE.CanvasTexture
  rightTex: THREE.CanvasTexture
  edgeTex: THREE.CanvasTexture
  edgeTexOdd: THREE.CanvasTexture
  shadeRight: THREE.CanvasTexture
  shadeLeft: THREE.CanvasTexture
  /** 翻动页正面：右页目录 + 书脊侧 0→12% 压暗 */
  flipFrontTex: THREE.CanvasTexture
  /** 翻动页背面（正反两面共用一份几何，背面靠 repeat.x=-1 镜像）：左页目录镜像 + 两端压暗、中段不压，读出弧面明暗 */
  flipBackTex: THREE.CanvasTexture
  /** 翻动页正反面共用的纸纹 bumpMap（makeFlipGrainTexture） */
  flipBumpTex: THREE.CanvasTexture
  /** 翻动页投在书页上的软影：uv.x=0 书脊侧 .26 黑，向外 60% 归零 */
  flipShadowTex: THREE.CanvasTexture
}
let textureCache: OpenBookTextures | null = null

function getOpenBookTextures(): OpenBookTextures {
  if (textureCache) return textureCache
  // 贴图 v 覆盖整叠高度；每层侧面只取其中 1/10
  // 纸口：线距 1.2mm、对比度降一半、底色接近纸色，避免读成装饰织带
  const edgeTex = makePageEdgeTexture(STACK_LAYERS)
  edgeTex.repeat.set(1, 1 / STACK_LAYERS)
  edgeTex.wrapS = THREE.ClampToEdgeWrapping
  edgeTex.needsUpdate = true
  // 偶数层取第 0 条带（#D4CBBA），奇数层取第 1 条带（#CEC5B4）：两层一循环
  const edgeTexOdd = edgeTex.clone()
  edgeTexOdd.offset.set(0, 1 / STACK_LAYERS)
  edgeTexOdd.needsUpdate = true
  const leftTex = makeContentsTexture('left')
  const rightTex = makeContentsTexture('right')
  // 翻动页正反面共用的纸纹：bumpMap + 色图 multiply 叠加同一张源图
  const flipBumpTex = makeFlipGrainTexture()
  flipBumpTex.repeat.set(...FLIP_GRAIN_REPEAT)
  const grainSrc = flipBumpTex.image as HTMLCanvasElement
  const flipFrontTex = shadedFlipTexture(
    rightTex,
    [
      [0, 'rgba(60,45,25,0.18)'],
      [0.12, 'rgba(60,45,25,0)'],
      [1, 'rgba(60,45,25,0)'],
    ],
    true,
    20260301,
    grainSrc,
  )
  // 背面压暗渐变左右对称；亮带 / 切口 / 圆角在函数里按书脊在右镜像，画完整张再镜像
  const flipBackTex = shadedFlipTexture(
    leftTex,
    [
      [0, 'rgba(60,45,25,0.10)'],
      [0.5, 'rgba(60,45,25,0)'],
      [1, 'rgba(60,45,25,0.10)'],
    ],
    false,
    20260302,
    grainSrc,
  )
  flipBackTex.repeat.set(-1, 1)
  flipBackTex.offset.set(1, 0)
  textureCache = {
    leftTex,
    rightTex,
    edgeTex,
    edgeTexOdd,
    shadeRight: gutterShadeTexture(true),
    shadeLeft: gutterShadeTexture(false),
    flipFrontTex,
    flipBackTex,
    flipBumpTex,
    flipShadowTex: buildFlipShadowTex(),
  }
  return textureCache
}

/** 在用户点书之前的空闲时间预生成贴图，避免点击后才在主线程上画两张大画布 */
export function preloadOpenBookTextures() {
  getOpenBookTextures()
}

// ---------- 几何 ----------
type StaticPage = { geo: THREE.PlaneGeometry; u: Float32Array; v: Float32Array; x: Float32Array }

/** 静态印刷页：直接写世界坐标（x, y, z），plane 的 +z 法线映射为世界 +y */
function makeStaticPage(side: 1 | -1): StaticPage {
  const geo = new THREE.PlaneGeometry(PAGE_W, PAGE_D, 48, 20) // 48 段：中缝 28mm 下压带至少 4 段
  const pos = geo.attributes.position as THREE.BufferAttribute
  const n = pos.count
  const u = new Float32Array(n)
  const v = new Float32Array(n)
  const x = new Float32Array(n)
  const x0 = side > 0 ? SPINE_GAP : -SPINE_GAP - PAGE_W
  for (let i = 0; i < n; i++) {
    const pu = (pos.getX(i) + PAGE_W / 2) / PAGE_W
    v[i] = (pos.getY(i) + PAGE_D / 2) / PAGE_D
    u[i] = side > 0 ? pu : 1 - pu
    x[i] = x0 + pu * PAGE_W
  }
  const page = { geo, u, v, x }
  writeStaticPage(page, 0)
  return page
}

function writeStaticPage(page: StaticPage, sag: number) {
  const pos = page.geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const u = page.u[i]
    const v = page.v[i]
    const s = sag === 0 ? 0 : sag * Math.sin(PI * u) * Math.sin(PI * v)
    pos.setXYZ(i, page.x[i], PAGE_Y + pageShape(u, v) + s, -(v * PAGE_D - PAGE_D / 2))
  }
  pos.needsUpdate = true
  page.geo.computeVertexNormals()
}

type FlipPage = { geo: THREE.PlaneGeometry; backGeo: THREE.PlaneGeometry }

/** 烘焙弧面的总弯角（rad）：切向角 θ(u) = A·(0.55u + 0.45u²)，书脊处几乎平（胶装），前口最弯 */
const FLIP_ARC = 1.02
const flipTheta = (u: number) => FLIP_ARC * (0.55 * u + 0.45 * u * u)
/** 弧长积分段数：x/y 按弧长参数化，u=1 处弧长正好是 PAGE_W */
const FLIP_ARC_STEPS = 64
/** 上下边外口轻翘：CORNER_LIFT·smoothstep(0.25,1,u)·|2v−1|^2.2，只进局部 y */
const CORNER_LIFT = 0.011
/** 对角微扭：FLIP_TWIST·u·(v−0.5)，一角翘起、对角压下，只进局部 y */
const FLIP_TWIST = 0.016
/** 近边轮廓前弓：z += −FLIP_BOW·u²·sin(πv) */
const FLIP_BOW = 0.006
/** 背面几何沿局部法线反向偏移的距离：0.15mm 纸厚，避免正反两片共面 */
const FLIP_BACK_OFFSET = 0.00015
/** 翻动页转轴高度：比静态页基准高 0.1mm */
const FLIP_PIVOT_Y = PAGE_Y + 0.0001
/** 弧面竖向缩放下限：避免 scale.y=0 让法线矩阵奇异；落平时外缘离转轴高度 < 0.1mm */
const FLIP_ARC_MIN_SCALE = 0.005

/** 弧面上 u 处的 (x, y)：沿弧长 u·PAGE_W 用中点法累加 (cos θ, sin θ)·ds */
function flipArcPoint(u: number): [number, number] {
  const ds = (u * PAGE_W) / FLIP_ARC_STEPS
  let x = 0
  let y = 0
  for (let i = 0; i < FLIP_ARC_STEPS; i++) {
    const th = flipTheta((u * (i + 0.5)) / FLIP_ARC_STEPS)
    x += Math.cos(th) * ds
    y += Math.sin(th) * ds
  }
  return [x, y]
}

/** 弧面弦长 x(1)：压平时 flipArc.scale.x 要把它拉回 PAGE_W，否则平贴的纸页比静态页短 */
const FLIP_CHORD = flipArcPoint(1)[0]
const FLIP_FLAT_SCALE_X = PAGE_W / FLIP_CHORD

/**
 * 翻动页：建立时一次性烘成弧面，之后不再改顶点，动画只转 group + scale。
 * 局部坐标以书脊转轴为原点（group 负责平移到 ±SPINE_GAP、PAGE_Y + 0.1mm），u 0=书脊 → 1=前口，v 0..1 沿书高：
 *   (x, y) = flipArcPoint(u)（曲率沿 u 渐强、弧长参数化）
 *   y += 上下边外口轻翘 + 对角微扭（都随 flipArc.scale.y 缩放，落平时消失）
 *   z = −(v·PAGE_D − PAGE_D/2) − FLIP_BOW·u²·sin(πv)
 * 背面 backGeo：同一套顶点沿正面顶点法线退后 0.15mm。
 */
function makeFlipPage(sx: number, sz: number): FlipPage {
  const geo = new THREE.PlaneGeometry(PAGE_W, PAGE_D, sx, sz)
  const backGeo = geo.clone()
  const pos = geo.attributes.position as THREE.BufferAttribute
  const backPos = backGeo.attributes.position as THREE.BufferAttribute
  const arc = Array.from({ length: sx + 1 }, (_, ix) => flipArcPoint(ix / sx))
  for (let iy = 0; iy <= sz; iy++) {
    const vn = 1 - iy / sz
    for (let ix = 0; ix <= sx; ix++) {
      const u = ix / sx
      const [x, y0] = arc[ix]
      const lift = CORNER_LIFT * smoothstep(0.25, 1, u) * Math.pow(Math.abs(2 * vn - 1), 2.2)
      const twist = FLIP_TWIST * u * (vn - 0.5)
      const z = -(vn * PAGE_D - PAGE_D / 2) - FLIP_BOW * u * u * Math.sin(PI * vn)
      pos.setXYZ(iy * (sx + 1) + ix, x, y0 + lift + twist, z)
    }
  }
  geo.computeVertexNormals()
  const nrm = geo.attributes.normal as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    backPos.setXYZ(
      i,
      pos.getX(i) - FLIP_BACK_OFFSET * nrm.getX(i),
      pos.getY(i) - FLIP_BACK_OFFSET * nrm.getY(i),
      pos.getZ(i) - FLIP_BACK_OFFSET * nrm.getZ(i),
    )
  }
  backGeo.computeVertexNormals()
  for (const g of [geo, backGeo]) g.computeBoundingSphere()
  return { geo, backGeo }
}

/** A2：翻动页棉纸 bump 强度（Lambert，不换 Physical） */
const FLIP_BUMP_SCALE = 0.0026
/** A4：弧深呼吸幅度、p 0.45–0.6 的 scale.x 弹性回缩幅度 */
const FLIP_BREATH = 0.035
const FLIP_RECOIL = 0.005
/** A3：翻动页投影尺寸与峰值 opacity */
const FLIP_SHADOW_W = 0.3
const FLIP_SHADOW_D = 0.83
const FLIP_SHADOW_R_OPACITY = 0.9
const FLIP_SHADOW_L_OPACITY = 0.45
/** 左页投影 p 0.6→0.75 淡入 */
const FLIP_SHADOW_L_FADE: [number, number] = [0.6, 0.75]

/** 投影平面：躺平（法线 +y），平移到 x∈[0, W]，uv.x=0 在书脊侧；两块共用 */
const flipShadowGeo = new THREE.PlaneGeometry(FLIP_SHADOW_W, FLIP_SHADOW_D)
  .rotateX(-PI / 2)
  .translate(FLIP_SHADOW_W / 2, 0, 0)

// ---------- 组件 ----------
/**
 * 翻开 / 合上动画进度（每帧由 OpenBook 写入，BookStage 的接地剪影影读取）。
 * OpenBook 未挂载（合上静止）时保持最后一次写入的值，合上结束时为 0。
 */
export const openBookProgress = { camP: 0, coverP: 0 }

export type OpenBookProps = {
  direction: 'open' | 'close'
  onOpened?: () => void
  onClosed?: () => void
}

export function OpenBook({ direction, onOpened, onClosed }: OpenBookProps) {
  // 只订阅需要的字段，避免 store 里其它变化（指针、事件）让 OpenBook 重渲染
  const camera = useThree((st) => st.camera)
  const size = useThree((st) => st.size)
  const mobile = size.width < MOBILE_BREAKPOINT
  const aspect = size.height > 0 ? size.width / size.height : undefined
  const poses = useMemo(() => cameraPoses(mobile, aspect), [mobile, aspect])

  const root = useRef<THREE.Group>(null)
  const coverPivot = useRef<THREE.Group>(null)
  const closedOuter = useRef<THREE.Group>(null)
  const closedBook = useRef<THREE.Group>(null)
  const spread = useRef<THREE.Group>(null)
  const flipGroup = useRef<THREE.Group>(null)
  const flipArc = useRef<THREE.Group>(null)
  const flipFront = useRef<THREE.Mesh>(null)
  const flipBack = useRef<THREE.Mesh>(null)
  const flipShadowR = useRef<THREE.Mesh>(null)
  const flipShadowL = useRef<THREE.Mesh>(null)
  // 初始隐藏用命令式 scale：spread 组恒可见，封面过 90° 前缩到 0.0002（scale 不受 React 重渲染覆盖）
  useLayoutEffect(() => {
    if (spread.current) spread.current.scale.setScalar(0.0002)
    // 翻动页初始位姿（p=0）：平贴右页
    if (flipGroup.current) flipGroup.current.position.set(SPINE_GAP, FLIP_PIVOT_Y, 0)
    if (flipArc.current) flipArc.current.scale.set(FLIP_FLAT_SCALE_X, FLIP_ARC_MIN_SCALE, 1)
  }, [])
  const coverAngle = useRef(0)
  const start = useRef<number | null>(null)
  const openedFired = useRef(false)
  const closedFired = useRef(false)
  const last = useRef({ sag: -1 })

  // 贴图：模块级缓存，整个页面生命周期只生成一次（重挂载 / StrictMode 双调用都复用），不随组件卸载 dispose
  const {
    leftTex,
    rightTex,
    edgeTex,
    edgeTexOdd,
    shadeRight,
    shadeLeft,
    flipFrontTex,
    flipBackTex,
    flipBumpTex,
    flipShadowTex,
  } = getOpenBookTextures()

  // 几何
  const leftPage = useMemo(() => makeStaticPage(-1), [])
  const rightPage = useMemo(() => makeStaticPage(1), [])
  const flip = useMemo(() => (mobile ? makeFlipPage(18, 28) : makeFlipPage(32, 48)), [mobile])
  useEffect(
    () => () => {
      leftPage.geo.dispose()
      rightPage.geo.dispose()
    },
    [leftPage, rightPage],
  )
  useEffect(
    () => () => {
      flip.geo.dispose()
      flip.backGeo.dispose()
    },
    [flip],
  )

  // 纸叠材质：侧壁纸口纹理，顶/底纸色；两种侧壁色调交替
  const stackMats = useMemo(() => {
    // 纸口颜色由贴图两档底色 #D4CBBA / #CEC5B4 决定，材质乘色只留极轻的层间差
    const sideA = new THREE.MeshStandardMaterial({ map: edgeTex, color: '#FFFFFF', roughness: 0.95 })
    const sideB = new THREE.MeshStandardMaterial({ map: edgeTexOdd, color: '#FAF7F1', roughness: 0.95 })
    const face = new THREE.MeshStandardMaterial({ color: PAPER, roughness: 0.92 })
    // BoxGeometry 材质顺序：+x, -x, +y, -y, +z, -z
    return {
      a: [sideA, sideA, face, face, sideA, sideA],
      b: [sideB, sideB, face, face, sideB, sideB],
      all: [sideA, sideB, face],
    }
  }, [edgeTex, edgeTexOdd])
  useEffect(() => () => stackMats.all.forEach((m) => m.dispose()), [stackMats])

  // 方向切换时重新计时
  useEffect(() => {
    start.current = null
    openedFired.current = false
    closedFired.current = false
  }, [direction])

  const tmp = useMemo(
    () => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), look: new THREE.Vector3() }),
    [],
  )

  useFrame(() => {
    // 以 OpenBook 自己的第一帧为 0 计时（不用 state.clock：它从 canvas 创建起算，挂载时早已过了 2s）
    const now = performance.now()
    if (start.current === null) start.current = now
    const elapsed = now - start.current
    // t：沿“打开”时间轴的位置；合上时倒放
    const t = direction === 'open' ? Math.min(elapsed, TOTAL_MS) : Math.max(TOTAL_MS - elapsed, 0)

    const camP = easeInOutCubic(clamp01(t / CAM_MS))
    const coverP = clamp01((t - FLIP_START_MS) / (COVER_END_MS - FLIP_START_MS))
    const p = clamp01((t - PAGE_START_MS) / (PAGE_END_MS - PAGE_START_MS))

    // 封面：t<150 完全盖住纸页（等于合上），150–850 绕书脊转 0→PI
    const coverA = easeInOutCubic(coverP) * PI
    // 封面转过 90° 之前：显示与 BookModel 同一份的合上书（ClosedBook），封面绕它自己的书脊转；
    // 过 90° 后换成摊开的书（印刷页、左右纸叠、封面板继续 90°→180°）
    const closedPhase = coverA < PI / 2
    coverAngle.current = closedPhase ? coverA : PI / 2
    if (coverPivot.current) coverPivot.current.rotation.z = coverA
    if (closedBook.current) closedBook.current.visible = closedPhase
    if (spread.current) spread.current.scale.setScalar(closedPhase ? 0.0002 : 1)
    // 合上书（宽 0.604）在封面立起的过程中以书脊为轴收拢到摊开书右半（宽 0.302）的尺寸与位置，
    // 交接时两者重合，不跳变；t<15% 封面行程内完全保持 BookModel 原尺寸
    if (closedOuter.current) {
      const m = smoothstep(0.15, 0.5, coverP)
      const k = 1 - 0.5 * m
      closedOuter.current.position.x = CLOSED_SPINE_X * (1 - m)
      closedOuter.current.scale.set(k, k, 1)
    }

    // 相机先行
    const cam = camera as THREE.PerspectiveCamera
    cam.position.copy(tmp.a.set(...poses.closed.pos).lerp(tmp.b.set(...poses.open.pos), camP))
    tmp.look.set(...poses.closed.look).lerp(tmp.b.set(...poses.open.look), camP)
    cam.lookAt(tmp.look)
    cam.fov = THREE.MathUtils.lerp(poses.closed.fov, poses.open.fov, camP)
    cam.updateProjectionMatrix()

    // 书本 yaw / 偏移
    if (root.current) {
      root.current.rotation.y = THREE.MathUtils.lerp(CLOSED_BASE_YAW, OPEN_YAW, camP)
      // 摊开态书心 x：桌面 OPEN_CENTER_X（左移 48mm），手机由 fitMobileOpen 求得；合上态为 CLOSED_OFFSET[0]
      root.current.position.set(
        THREE.MathUtils.lerp(CLOSED_OFFSET[0], poses.openCenterX, camP),
        CLOSED_OFFSET[1] * (1 - camP),
        CLOSED_OFFSET[2] * (1 - camP),
      )
    }

    // 翻动页：只转 group，不写顶点；p ≥ 0.97 直接落到 PI，完全贴到左页上
    const flipSettled = p >= 0.97
    const flipPhi = flipSettled ? PI : easeInOutCubic(p) * PI
    if (flipGroup.current) {
      flipGroup.current.rotation.z = flipPhi
      flipGroup.current.position.set(SPINE_GAP - 2 * SPINE_GAP * p, FLIP_PIVOT_Y, 0)
    }
    // 弧面拱高 k = sin(phi)：两端压平贴页。世界高度 = sinφ·(x0 + k'·y0·cosφ) 且 x0 ≥ y0，
    // 所以任何 p 下纸面都不低于转轴：静止时不顶穿合上的书，落定前不扎进左页
    // 压平时 scale.x 把弦长拉回 PAGE_W（k=1 时弧长正好是 PAGE_W，不拉）
    // A4：弧深叠一点呼吸（1 ± 3.5%），p 0.45–0.6 让 scale.x 弹性回缩 0.5% 再回来
    if (flipArc.current) {
      const breath = 1 + FLIP_BREATH * Math.sin(3 * PI * p)
      const k = flipSettled ? FLIP_ARC_MIN_SCALE : Math.max(FLIP_ARC_MIN_SCALE, Math.sin(flipPhi) * breath)
      const recoil = 1 - FLIP_RECOIL * Math.sin(PI * clamp01((p - 0.45) / 0.15))
      flipArc.current.scale.set(THREE.MathUtils.lerp(FLIP_FLAT_SCALE_X, 1, Math.min(k, 1)) * recoil, k, 1)
    }
    // A3：翻动页投在右页 / 左页上的软影，锚在书脊，宽 0.30 固定；p ≥ 0.97 隐藏
    const shadowCurve = flipSettled ? 0 : Math.sin(PI * Math.min(p / 0.95, 1))
    if (flipShadowR.current) {
      const o = FLIP_SHADOW_R_OPACITY * shadowCurve
      flipShadowR.current.visible = o > 0.001
      ;(flipShadowR.current.material as THREE.MeshBasicMaterial).opacity = o
    }
    if (flipShadowL.current) {
      const o = FLIP_SHADOW_L_OPACITY * shadowCurve * smoothstep(FLIP_SHADOW_L_FADE[0], FLIP_SHADOW_L_FADE[1], p)
      flipShadowL.current.visible = o > 0.001
      ;(flipShadowL.current.material as THREE.MeshBasicMaterial).opacity = o
    }
    // 供 BookStage 的剪影接地影读取：camP 交叉溶解 closed/open 两层，coverP 放大 open 层（A3：×1.0 → ×1.06）
    openBookProgress.camP = camP
    openBookProgress.coverP = coverP
    // 落定淡出：p 0.94→0.98 opacity 1→0，p ≥ 0.98 再隐藏
    const flipVisible = p < 0.98
    const flipOpacity = 1 - clamp01((p - 0.94) / 0.04)
    for (const m of [flipFront.current, flipBack.current]) {
      if (!m) continue
      m.visible = flipVisible
      ;(m.material as THREE.MeshLambertMaterial).opacity = flipOpacity
    }

    // 被压下的右页
    const sag = -PAGE_SAG_MAX * Math.sin(PI * Math.min(p / 0.9, 1))
    if (sag !== last.current.sag) {
      writeStaticPage(rightPage, sag)
      last.current.sag = sag
    }

    if (elapsed >= TOTAL_MS) {
      if (direction === 'open' && !openedFired.current) {
        openedFired.current = true
        onOpened?.()
      } else if (direction === 'close' && !closedFired.current) {
        closedFired.current = true
        onClosed?.()
      }
    }
  })

  return (
    <group ref={root} position={CLOSED_OFFSET} rotation={[0, CLOSED_BASE_YAW, 0]}>
      {/* 封面转过 90° 之前：与 BookModel 完全一致的合上书 */}
      <group ref={closedBook}>
        <group ref={closedOuter} position={[CLOSED_SPINE_X, 0, 0]}>
          <group position={[-CLOSED_SPINE_X, 0, 0]}>
            <ClosedBook coverAngle={coverAngle} />
          </group>
        </group>
      </group>

      {/* 右印刷页（顶点位移）：不受 spread 缩放门控，t=0 起就在，被翻动页盖住（合上阶段藏在合上书体内） */}
      <mesh name="static-right" geometry={rightPage.geo} receiveShadow renderOrder={0}>
        <meshLambertMaterial map={rightTex} color={PRINT_TINT} />
      </mesh>
      <mesh geometry={rightPage.geo} renderOrder={2}>
        <meshBasicMaterial map={shadeRight} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-1} />
      </mesh>

      {/* 翻动页投影：锚在书脊（plane 几何已平移到 x∈[0, W]），右页向 +x、左页镜像向 −x；p 驱动 opacity。
          renderOrder 0 < 翻动页的 1：投影先画（不写深度），翻动页随后整片覆盖，
          所以投影平面即使高过贴平的翻动页，也只压暗露出来的印刷页，不会叠到 flip-front/back 上 */}
      {([
        [flipShadowR, 1],
        [flipShadowL, -1],
      ] as const).map(([ref, s]) => (
        <group key={'flip-shadow' + s} position={[s * SPINE_GAP, PAGE_Y + 0.0008, 0]} scale={[s, 1, 1]}>
          <mesh ref={ref} name={s > 0 ? "flip-shadow-right" : "flip-shadow-left"} geometry={flipShadowGeo} visible={false} renderOrder={0}>
            <meshBasicMaterial
              map={flipShadowTex}
              blending={THREE.MultiplyBlending}
              premultipliedAlpha
              transparent
              opacity={0}
              depthWrite={false}
              toneMapped={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}

      {/* 翻动页：烘焙弧面，group 绕书脊转；正面右页目录（FrontSide）+ 背面左页目录镜像（BackSide，沿法线退后 0.15mm） */}
      <group ref={flipGroup}>
        <group ref={flipArc}>
          <mesh name="flip-front" ref={flipFront} geometry={flip.geo} castShadow={false} receiveShadow={false} frustumCulled={false} renderOrder={1}>
            <meshLambertMaterial
              map={flipFrontTex}
              bumpMap={flipBumpTex}
              bumpScale={FLIP_BUMP_SCALE}
              color={FLIP_TINT}
              side={THREE.FrontSide}
              transparent
            />
          </mesh>
          <mesh name="flip-back" ref={flipBack} geometry={flip.backGeo} castShadow={false} receiveShadow={false} frustumCulled={false} renderOrder={1}>
            <meshLambertMaterial
              transparent
              map={flipBackTex}
              bumpMap={flipBumpTex}
              bumpScale={FLIP_BUMP_SCALE}
              color={FLIP_TINT}
              side={THREE.BackSide}
              polygonOffset
              polygonOffsetFactor={-1}
              polygonOffsetUnits={-2}
            />
          </mesh>
        </group>
      </group>
      {/* 左印刷页：移出 spread 组，与右印刷页同级，不受缩放门控 */}
      <mesh name="static-left" geometry={leftPage.geo} receiveShadow renderOrder={0}>
        <meshLambertMaterial map={leftTex} color={PRINT_TINT} />
      </mesh>
      <mesh geometry={leftPage.geo} renderOrder={2}>
        <meshBasicMaterial map={shadeLeft} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-1} />
      </mesh>
      {/* 封面转过 90° 之后：摊开的书 */}
      <group ref={spread}>
      {/* 书脊：中缝下方的半圆柱，比 SPINE_R 再低 1mm，读成凹槽 */}
      <mesh position={[0, SPINE_R - 0.001, 0]} rotation={[PI / 2, 0, 0]}>
        <cylinderGeometry args={[SPINE_R, SPINE_R, BOARD_D, 24, 1, false, PI / 2, PI]} />
        <meshStandardMaterial color={SPINE_COLOR} roughness={1} side={THREE.DoubleSide} />
      </mesh>

      {/* 封面：绕书脊轴旋转，合上时盖住右侧纸页，翻完后内衬朝上躺在左侧 */}
      <group ref={coverPivot} position={[0, COVER_HINGE_Y, 0]}>
        <mesh name="cover-board" position={[BOARD_X0 + BOARD_W / 2, COVER_DY, 0]} castShadow receiveShadow>
          <boxGeometry args={[BOARD_W, BOARD_T, BOARD_D]} />
          <meshStandardMaterial attach="material-0" color={BOARD_SIDE_COLOR} roughness={0.8} />
          <meshStandardMaterial attach="material-1" color={BOARD_SIDE_COLOR} roughness={0.8} />
          <meshStandardMaterial attach="material-2" color={COVER_COLOR} roughness={0.75} />
          <meshStandardMaterial attach="material-3" color={COVER_LINING} roughness={0.85} />
          <meshStandardMaterial attach="material-4" color={BOARD_SIDE_COLOR} roughness={0.8} />
          <meshStandardMaterial attach="material-5" color={BOARD_SIDE_COLOR} roughness={0.8} />
        </mesh>
      </group>

      {/* 封底硬壳板 + 板下深色细边 */}
      {([1] as const).map((s) => (
        <group key={'board' + s} position={[s * (BOARD_X0 + BOARD_W / 2), BOARD_T / 2, 0]}>
          <mesh name="back-board" castShadow receiveShadow>
            <boxGeometry args={[BOARD_W, BOARD_T, BOARD_D]} />
            {/* 侧面压暗，让外伸的板边在摊开态读得出来；BoxGeometry 材质顺序 +x, -x, +y, -y, +z, -z */}
            <meshStandardMaterial attach="material-0" color={BOARD_SIDE_COLOR} roughness={0.8} />
            <meshStandardMaterial attach="material-1" color={BOARD_SIDE_COLOR} roughness={0.8} />
            <meshStandardMaterial attach="material-2" color={COVER_COLOR} roughness={0.75} />
            <meshStandardMaterial attach="material-3" color={BOARD_SIDE_COLOR} roughness={0.9} />
            <meshStandardMaterial attach="material-4" color={BOARD_SIDE_COLOR} roughness={0.8} />
            <meshStandardMaterial attach="material-5" color={BOARD_SIDE_COLOR} roughness={0.8} />
          </mesh>
          <mesh position={[0, -BOARD_T / 2 + BOARD_EDGE / 2, 0]}>
            <boxGeometry args={[BOARD_W + BOARD_EDGE * 2, BOARD_EDGE, BOARD_D + BOARD_EDGE * 2]} />
            <meshStandardMaterial color={BOARD_EDGE_COLOR} roughness={0.9} />
          </mesh>
        </group>
      ))}

      {/* 封底板上表面与纸叠之间的深缝：低机位下读出「封面板 / 缝 / 纸叠」三层 */}
      <mesh name="board-stack-seam" position={[0, BOARD_T + 0.0002, 0]}>
        <boxGeometry args={[0.3 * 2, 0.0006, PAGE_D]} />
        <meshStandardMaterial color="#2E2820" roughness={0.9} transparent opacity={0.8} depthWrite={false} />
      </mesh>

      {/* 左右纸页叠：各 10 层，越往上内沿越让开书脊下凹 */}
      {([-1, 1] as const).map((s) => (
        <group key={'side' + s}>
          {STACK_INNER_U.map((innerU, i) => {
          const inner = SPINE_GAP + innerU * PAGE_W
          const outer = SPINE_GAP + PAGE_W - i * 0.0003
          const w = Math.max(outer - inner, 0.001)
          const d = PAGE_D - i * 0.0004
          return (
            <mesh
              key={`stack${s}-${i}`}
              position={[s * (inner + w / 2), BOARD_T + (i + 0.5) * LAYER_T, 0]}
              material={i % 2 ? stackMats.b : stackMats.a}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[w, LAYER_T, d]} />
            </mesh>
          )
          })}
        </group>
      ))}

      </group>
    </group>
  )
}

export default OpenBook

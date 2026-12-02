import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { ContactShadows } from '@react-three/drei'
import { makeContentsTexture, makePageEdgeTexture } from './bookTextures.ts'
import { CLOSED_BOOK_BOUNDS, ClosedBook, SPINE_X as CLOSED_SPINE_X } from './BookModel.tsx'
import { fitClosedPose, fitDistance } from './fit.ts'

export type CameraPose = { pos: [number, number, number]; look: [number, number, number]; fov: number }

/** 合上书在世界中的偏移与 yaw（与 BookStage 的 ParallaxBook 一致），视差 ±0.03 取最坏情况 */
export const CLOSED_BASE_YAW = -0.06
export const CLOSED_OFFSET: [number, number, number] = [0, 0, 0.03]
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

// 摊开态取景：双页（含外伸的封面板）半宽 / 半深
const OPEN_HALF_W = 0.31
const OPEN_HALF_D = 0.43
const OPEN_FOV = 32
const OPEN_LOOK: [number, number, number] = [0, 0.008, 0]
const OPEN_HEIGHT_DESKTOP = 0.76
/** 手机摊开：沿 [0,2.04,0.30] 方向，距离 ×1.42（原 [0,2.05,0.30] 在 yaw 0.17 下四角出画） */
const MOBILE_OPEN_POSE: CameraPose = { pos: [0, 2.9, 0.425], look: [0, 0.01, 0], fov: 34 }

const _fitCam = new THREE.PerspectiveCamera()
const _fitV = new THREE.Vector3()

/** 角点投影验收线：四个角都要落在 NDC |x| < 0.94、|y| < 0.90 内 */
const NDC_X_LIMIT = 0.94
const NDC_Y_LIMIT = 0.9

/**
 * 摊开态：相机沿 dir（单位向量）看向书心，求最近距离使
 *  - 双页投影在 axis 方向的半跨度 ≤ frac（桌面按高度 76%，手机按宽度 88%）；
 *  - 四个角都在 NDC 验收线内。
 * fitDistance 给初值，角点投影二分求解；再把 look 沿 z 微调 3 次，让双页在画面中纵向居中。
 */
function fitOpenPose(aspect: number, dir: THREE.Vector3, axis: 'x' | 'y', frac: number): CameraPose {
  const pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1))
  const look = new THREE.Vector3(...OPEN_LOOK)
  const c = Math.cos(OPEN_YAW)
  const s = Math.sin(OPEN_YAW)
  const corners: THREE.Vector3[] = []
  for (const x of [-OPEN_HALF_W, OPEN_HALF_W])
    for (const z of [-OPEN_HALF_D, OPEN_HALF_D]) corners.push(new THREE.Vector3(x * c + z * s, OPEN_LOOK[1], -x * s + z * c))

  _fitCam.fov = OPEN_FOV
  _fitCam.aspect = aspect
  _fitCam.near = 0.05
  _fitCam.far = 20
  _fitCam.updateProjectionMatrix()
  const measure = (d: number) => {
    _fitCam.position.copy(dir).multiplyScalar(d).add(look)
    _fitCam.lookAt(look)
    _fitCam.updateMatrixWorld()
    let x0 = Infinity
    let x1 = -Infinity
    let y0 = Infinity
    let y1 = -Infinity
    for (const p of corners) {
      _fitV.copy(p).project(_fitCam)
      x0 = Math.min(x0, _fitV.x)
      x1 = Math.max(x1, _fitV.x)
      y0 = Math.min(y0, _fitV.y)
      y1 = Math.max(y1, _fitV.y)
    }
    return { x0, x1, y0, y1 }
  }
  const fits = (d: number) => {
    const m = measure(d)
    const half = axis === 'x' ? (m.x1 - m.x0) / 2 : (m.y1 - m.y0) / 2
    return (
      half <= frac &&
      Math.max(-m.x0, m.x1) < NDC_X_LIMIT &&
      Math.max(-m.y0, m.y1) < NDC_Y_LIMIT
    )
  }

  const t = Math.tan(THREE.MathUtils.degToRad(OPEN_FOV) / 2)
  let d = 1
  for (let pass = 0; pass < 4; pass++) {
    const d0 =
      axis === 'x'
        ? fitDistance(OPEN_HALF_W, 1e-3, OPEN_FOV, aspect, 1 / frac, pitch)
        : fitDistance(1e-3, OPEN_HALF_D * Math.sin(pitch), OPEN_FOV, aspect, 1 / frac, 0)
    let lo = d0 * 0.2
    let hi = d0 * 4
    for (let i = 0; i < 48; i++) {
      const mid = (lo + hi) / 2
      if (fits(mid)) hi = mid
      else lo = mid
    }
    d = hi
    if (pass === 3) break
    // 纵向居中：画面中心偏上 cy（NDC）→ look 往远处挪
    const m = measure(d)
    const cy = (m.y0 + m.y1) / 2
    look.z -= (cy * d * t) / Math.max(0.3, Math.sin(pitch))
  }
  _fitCam.position.copy(dir).multiplyScalar(d).add(look)
  return {
    pos: [_fitCam.position.x, _fitCam.position.y, _fitCam.position.z],
    look: [look.x, look.y, look.z],
    fov: OPEN_FOV,
  }
}

export function openPose(mobile: boolean, aspect: number): CameraPose {
  if (mobile) {
    // 手调固定位姿（390×844 角点投影：双页占宽 ≈91%，四角 x∈[-0.90,0.93]、y∈[-0.54,0.51]）
    return MOBILE_OPEN_POSE
  }
  // 桌面：pitch 60°，双页占视口高度 76%（上下各留 12%），宽度随之而定
  const pitch = THREE.MathUtils.degToRad(60)
  return fitOpenPose(aspect, new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch)), 'y', OPEN_HEIGHT_DESKTOP)
}

export function cameraPoses(mobile: boolean, aspect = viewportAspect()): { closed: CameraPose; open: CameraPose } {
  return { closed: closedPose(aspect), open: openPose(mobile, aspect) }
}

export const MOBILE_BREAKPOINT = 820

// ---------- 时序（ms）----------
const CAM_MS = 800 // 0–800 相机插值 + 书本 yaw
const FLIP_START_MS = 150 // 封面开始翻
const COVER_END_MS = 850 // 封面转完 180°
const PAGE_START_MS = 450 // 印刷纸开始翻（封面打开时右页印刷内容已在翻动页下面）
const PAGE_END_MS = 1000 // 印刷纸转完
const SETTLE_END_MS = 1200 // 1000–1200 回弹
const TOTAL_MS = 1200
const OPEN_YAW = 0.17

// ---------- 颜色 ----------
const PAPER = '#FBF8F1'
const PAGE_BACK = '#E8DEC8'
/** 纸口底色：接近纸色 */
const EDGE_BASE = '#E7DFCD'
/** 印刷页材质乘色：抵消 ACES + 曝光 1.08 下纸面发白发灰 */
const PRINT_TINT = '#ECE6DA'
const COVER_COLOR = '#E8E1D3'
const SPINE_COLOR = '#DFD7C6'
const BOARD_EDGE_COLOR = '#8C8273'

// ---------- 尺寸 ----------
const PAGE_W = 0.292
const PAGE_D = 0.826
const SPINE_GAP = 0.004 // 印刷页内沿离书脊中线

// 左右硬壳板：内沿贴书脊，外沿比页面外伸 10mm
const BOARD_W = 0.302
const BOARD_X0 = 0.004
const BOARD_T = 0.0028
const BOARD_D = 0.844
const BOARD_EDGE = 0.001

// 纸页叠
const STACK_LAYERS = 10
const LAYER_T = 0.0018 // 每侧约 18mm，摊开后侧壁可见
const STACK_TOP = BOARD_T + STACK_LAYERS * LAYER_T
const PAGE_Y = STACK_TOP + 0.0004 // 印刷页基准高度
const FLIP_Y = PAGE_Y + 0.0005 // 翻动页转轴高度
const FLIP_PIVOT_X = 0.002

// 封面：合上时盖在右侧纸页上方，绕书脊轴（x=0）转 0→PI 落到左侧（内衬朝上）
const COVER_CLOSED_Y = PAGE_Y + 0.0012 + BOARD_T / 2
const COVER_HINGE_Y = (BOARD_T / 2 + COVER_CLOSED_Y) / 2
const COVER_DY = (COVER_CLOSED_Y - BOARD_T / 2) / 2
const COVER_LINING = '#E4DAC6'

const SPINE_R = 0.004
const BOARD_SIDE_COLOR = '#B9AE98'
const GUTTER_FILL = '#D9D0BC'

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
function pageShape(u: number, v: number) {
  const gutter = -0.003 * Math.pow(1 - u, 3)
  const outer = 0.0015 * u * u
  const fore = 0.0006 * smoothstep(0.9, 1, u) * (0.6 + 0.4 * Math.sin(PI * v))
  return gutter + outer + fore
}

/** 每层纸叠的内沿 u：保证纸叠顶面始终在下凹的印刷页下面 */
const STACK_INNER_U: number[] = Array.from({ length: STACK_LAYERS }, (_, i) => {
  const top = BOARD_T + (i + 1) * LAYER_T
  for (let u = 0; u <= 1; u += 0.005) {
    if (PAGE_Y + pageShape(u, 0) - 0.0002 >= top) return u
  }
  return 1
})

// ---------- 贴图 ----------
/** 中缝阴影：spineAtU0 为 true 时 uv.x=0 一侧最暗 */
function gutterShadeTexture(spineAtU0: boolean) {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 1
  const ctx = c.getContext('2d')!
  const g = spineAtU0 ? ctx.createLinearGradient(0, 0, 128, 0) : ctx.createLinearGradient(128, 0, 0, 0)
  g.addColorStop(0, 'rgba(0,0,0,0.24)')
  g.addColorStop(0.06, 'rgba(0,0,0,0.1)')
  g.addColorStop(0.2, 'rgba(0,0,0,0)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 1)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

type OpenBookTextures = {
  leftTex: THREE.CanvasTexture
  /** leftTex 的水平镜像（共用同一张画布）：翻动页印刷面与素色面共用一份几何，靠贴图镜像 */
  leftTexMirror: THREE.CanvasTexture
  rightTex: THREE.CanvasTexture
  edgeTex: THREE.CanvasTexture
  shadeRight: THREE.CanvasTexture
  shadeLeft: THREE.CanvasTexture
}
let textureCache: OpenBookTextures | null = null

function getOpenBookTextures(): OpenBookTextures {
  if (textureCache) return textureCache
  // 贴图 v 覆盖整叠高度；每层侧面只取其中 1/10
  // 纸口：线距 1.2mm、对比度降一半、底色接近纸色，避免读成装饰织带
  const edgeTex = makePageEdgeTexture(STACK_LAYERS * LAYER_T, {
    base: EDGE_BASE,
    spacing: 0.0012,
    jitter: 0,
    contrast: 0.5,
  })
  edgeTex.repeat.set(1, 1 / STACK_LAYERS)
  const leftTex = makeContentsTexture('left')
  const leftTexMirror = leftTex.clone()
  leftTexMirror.repeat.set(-1, 1)
  leftTexMirror.offset.set(1, 0)
  leftTexMirror.needsUpdate = true
  textureCache = {
    leftTex,
    leftTexMirror,
    rightTex: makeContentsTexture('right'),
    edgeTex,
    shadeRight: gutterShadeTexture(true),
    shadeLeft: gutterShadeTexture(false),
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
  const geo = new THREE.PlaneGeometry(PAGE_W, PAGE_D, 24, 20)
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

type FlipPage = { geo: THREE.PlaneGeometry; sx: number; sz: number }

/**
 * 翻动页：只有一份几何，正反两个 mesh 都用它（同一套顶点、同一次位移、同一份法线）。
 * plane 的 +法线面（FrontSide）在右侧静止时朝上，是素色背面（#E8DEC8）；
 * 翻到左侧后朝上的是 BackSide（印刷面），贴图用水平镜像的 leftTexMirror。
 */
function makeFlipPage(sx: number, sz: number): FlipPage {
  const geo = new THREE.PlaneGeometry(PAGE_W, PAGE_D, sx, sz)
  const page = { geo, sx, sz }
  writeFlipPage(page, 0, 0)
  return page
}

/**
 * OJO 顶点弯曲：每行沿 u 积分切向角 theta 得到弯曲的纸条。
 * phi = easeInOutCubic(p)·π，curl = u·FLIP_CURL·sin(πp)，lag = vn·0.06·sin(πp)，
 * theta = phi + curl − lag；bow（FLIP_BOW）沿纸条法线鼓起；尾部回弹 u²·0.014·sin(π·ft)。
 */
const FLIP_CURL = 0.55
const FLIP_BOW = 0.022

function writeFlipPage(page: FlipPage, p: number, ft: number) {
  const { geo, sx, sz } = page
  const pos = geo.attributes.position as THREE.BufferAttribute
  const phi = easeInOutCubic(p) * PI
  const sp = Math.sin(PI * p)
  const tail = Math.sin(PI * ft)
  const land = 1 - Math.sin(phi) // 平躺时贴合摊开页形状
  const ds = PAGE_W / sx
  for (let iy = 0; iy <= sz; iy++) {
    const vn = 1 - iy / sz
    const z = -(vn * PAGE_D - PAGE_D / 2)
    const lag = vn * 0.06 * sp
    const bowV = FLIP_BOW * Math.sin(PI * vn) * sp
    let x = FLIP_PIVOT_X
    let y = FLIP_Y
    let prev = phi - lag
    for (let ix = 0; ix <= sx; ix++) {
      const u = ix / sx
      const theta = phi + u * FLIP_CURL * sp - lag
      if (ix > 0) {
        const mid = (prev + theta) / 2
        x += ds * Math.cos(mid)
        y += ds * Math.sin(mid)
      }
      prev = theta
      const bowAmp = bowV * u
      const wx = x - Math.sin(theta) * bowAmp
      const wy = y + Math.cos(theta) * bowAmp + pageShape(u, vn) * land + u * u * 0.014 * tail
      pos.setXYZ(iy * (sx + 1) + ix, wx, wy, z)
    }
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()
  ;(geo.attributes.normal as THREE.BufferAttribute).needsUpdate = true
  geo.computeBoundingSphere()
}

// ---------- 组件 ----------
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
  // 初始隐藏用命令式 scale：spread 组恒可见，封面过 90° 前缩到 0.0002（scale 不受 React 重渲染覆盖）
  useLayoutEffect(() => {
    if (spread.current) spread.current.scale.setScalar(0.0002)
  }, [])
  const coverAngle = useRef(0)
  const start = useRef<number | null>(null)
  const openedFired = useRef(false)
  const closedFired = useRef(false)
  const last = useRef({ p: -1, ft: -1, sag: -1 })

  // 贴图：模块级缓存，整个页面生命周期只生成一次（重挂载 / StrictMode 双调用都复用），不随组件卸载 dispose
  const { leftTex, leftTexMirror, rightTex, edgeTex, shadeRight, shadeLeft } = getOpenBookTextures()

  // 几何
  const leftPage = useMemo(() => makeStaticPage(-1), [])
  const rightPage = useMemo(() => makeStaticPage(1), [])
  const flip = useMemo(() => (mobile ? makeFlipPage(14, 20) : makeFlipPage(24, 32)), [mobile])
  useEffect(
    () => () => {
      leftPage.geo.dispose()
      rightPage.geo.dispose()
    },
    [leftPage, rightPage],
  )
  useEffect(() => {
    last.current.p = -1
    last.current.ft = -1
    return () => {
      flip.geo.dispose()
    }
  }, [flip])

  // 纸叠材质：侧壁纸口纹理，顶/底纸色；两种侧壁色调交替
  const stackMats = useMemo(() => {
    // 纸口颜色由贴图底色 #E7DFCD 决定，两档乘色只留极轻的层间差
    const sideA = new THREE.MeshStandardMaterial({ map: edgeTex, color: '#FFFFFF', roughness: 0.95 })
    const sideB = new THREE.MeshStandardMaterial({ map: edgeTex, color: '#FAF7F1', roughness: 0.95 })
    const face = new THREE.MeshStandardMaterial({ color: PAPER, roughness: 0.92 })
    // BoxGeometry 材质顺序：+x, -x, +y, -y, +z, -z
    return {
      a: [sideA, sideA, face, face, sideA, sideA],
      b: [sideB, sideB, face, face, sideB, sideB],
      all: [sideA, sideB, face],
    }
  }, [edgeTex])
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
    const ft = clamp01((t - PAGE_END_MS) / (SETTLE_END_MS - PAGE_END_MS))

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
      root.current.position.set(
        CLOSED_OFFSET[0] * (1 - camP),
        CLOSED_OFFSET[1] * (1 - camP),
        CLOSED_OFFSET[2] * (1 - camP),
      )
    }

    // 翻动页
    if (p !== last.current.p || ft !== last.current.ft) {
      writeFlipPage(flip, p, ft)
      last.current.p = p
      last.current.ft = ft
    }

    // 被压下的右页
    const sag = -0.004 * Math.sin(PI * Math.min(p / 0.9, 1))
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
      {/* 书下接触阴影 */}
      <ContactShadows position={[0, 0.0002, 0]} opacity={0.7} scale={1.8} blur={2.4} far={0.35} resolution={512} />

      {/* 封面转过 90° 之前：与 BookModel 完全一致的合上书 */}
      <group ref={closedBook}>
        <group ref={closedOuter} position={[CLOSED_SPINE_X, 0, 0]}>
          <group position={[-CLOSED_SPINE_X, 0, 0]}>
            <ClosedBook coverAngle={coverAngle} />
          </group>
        </group>
      </group>

      {/* 右印刷页（顶点位移）：不受 spread 缩放门控，t=0 起就在，被翻动页盖住（合上阶段藏在合上书体内） */}
      <mesh geometry={rightPage.geo} receiveShadow>
        <meshPhysicalMaterial map={rightTex} color={PRINT_TINT} roughness={0.92} sheen={0.12} clearcoat={0.06} />
      </mesh>
      <mesh geometry={rightPage.geo} renderOrder={1}>
        <meshBasicMaterial map={shadeRight} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-1} />
      </mesh>

      {/* 翻动页：素色背面（静止于右侧时朝上）+ 印刷正面（落到左侧后朝上） */}
      <mesh geometry={flip.geo} castShadow receiveShadow frustumCulled={false}>
        <meshPhysicalMaterial
          color={PAGE_BACK}
          roughness={0.85}
          clearcoat={0.12}
          sheen={0.22}
          side={THREE.FrontSide}
        />
      </mesh>
      <mesh geometry={flip.geo} receiveShadow frustumCulled={false}>
        <meshPhysicalMaterial map={leftTexMirror} color={PRINT_TINT} roughness={0.92} clearcoat={0.06} sheen={0.12} side={THREE.BackSide} />
      </mesh>
      {/* 封面转过 90° 之后：摊开的书 */}
      <group ref={spread}>
      {/* 书脊：中缝下方的半圆柱 */}
      <mesh position={[0, SPINE_R, 0]} rotation={[PI / 2, 0, 0]}>
        <cylinderGeometry args={[SPINE_R, SPINE_R, BOARD_D, 24, 1, false, PI / 2, PI]} />
        <meshStandardMaterial color={SPINE_COLOR} roughness={0.8} side={THREE.DoubleSide} />
      </mesh>

      {/* 封面：绕书脊轴旋转，合上时盖住右侧纸页，翻完后内衬朝上躺在左侧 */}
      <group ref={coverPivot} position={[0, COVER_HINGE_Y, 0]}>
        <mesh position={[BOARD_X0 + BOARD_W / 2, COVER_DY, 0]} castShadow receiveShadow>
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
          <mesh castShadow receiveShadow>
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

      {/* 中缝填充：两叠纸之间不留透到书脊的缝 */}
      <mesh position={[0, STACK_TOP / 2, 0]}>
        <boxGeometry args={[SPINE_GAP * 2, STACK_TOP, PAGE_D]} />
        <meshStandardMaterial color={GUTTER_FILL} roughness={0.95} />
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
          {s < 0 ? (
            <>
              <mesh geometry={leftPage.geo} receiveShadow>
                <meshPhysicalMaterial map={leftTex} color={PRINT_TINT} roughness={0.92} sheen={0.12} clearcoat={0.06} />
              </mesh>
              <mesh geometry={leftPage.geo} renderOrder={1}>
                <meshBasicMaterial map={shadeLeft} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-1} />
              </mesh>
            </>
          ) : null}
        </group>
      ))}

      </group>
    </group>
  )
}

export default OpenBook

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { makeContentsTexture, makePageEdgeTexture } from './bookTextures.ts'
import { CLOSED_BOOK_BOUNDS, ClosedBook, SPINE_X as CLOSED_SPINE_X } from './BookModel.tsx'
import { fitClosedPose } from './fit.ts'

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

// 摊开态取景：双页（含外伸的封面板）半宽 / 半深，用于角点安全校正
const OPEN_HALF_W = 0.31
const OPEN_HALF_D = 0.43
const OPEN_LOOK: [number, number, number] = [0, 0.08, 0]
const MOBILE_OPEN_POSE: CameraPose = { pos: [0, 2.28, 0.267], look: OPEN_LOOK, fov: 36 }
const DESKTOP_OPEN_POSE: CameraPose = { pos: [0, 1.55, 0.307], look: OPEN_LOOK, fov: 34 }

/** 安全校正验收线：|x| < 0.95（左右各留 ≥5%）、|y| < 0.92 */
const NDC_X_LIMIT = 0.95
const NDC_Y_LIMIT = 0.92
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

export function openPose(mobile: boolean, aspect: number): CameraPose {
  return safeOpenPose(mobile ? MOBILE_OPEN_POSE : DESKTOP_OPEN_POSE, aspect)
}

export function cameraPoses(mobile: boolean, aspect = viewportAspect()): { closed: CameraPose; open: CameraPose } {
  return { closed: closedPose(aspect), open: openPose(mobile, aspect) }
}

export const MOBILE_BREAKPOINT = 820

// ---------- 时序（ms）----------
const CAM_MS = 800 // 0–800 相机插值 + 书本 yaw
const FLIP_START_MS = 150 // 封面开始翻
const COVER_END_MS = 850 // 封面转完 180°
const PAGE_START_MS = 150 // 翻动页（衬页）与封面同时抬起
const PAGE_END_MS = 900 // 翻动页转完（比封面 850 慢半拍）
const TOTAL_MS = 1200
const OPEN_YAW = 0.17

// ---------- 颜色 ----------
const PAPER = '#FBF8F1'
/** 印刷页材质乘色（Lambert 无环境光照，较 Physical 版 #ECE6DA 提亮一档） */
const PRINT_TINT = '#F1EBE0'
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
/** 书下软阴影：256² 径向渐变，中心（略偏书心）暗 → 边缘纯白；配合 MultiplyBlending 只压暗不提亮 */
function buildSoftShadowTex() {
  const S = 256
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, S, S)
  const cx = S / 2
  const cy = S / 2
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, S / 2)
  g.addColorStop(0, '#9A958E')
  g.addColorStop(0.35, '#B5B0A9')
  g.addColorStop(0.7, '#E2DFDA')
  g.addColorStop(1, '#FFFFFF')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
let softShadowTex: THREE.CanvasTexture | null = null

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
  edgeTexOdd: THREE.CanvasTexture
  shadeRight: THREE.CanvasTexture
  shadeLeft: THREE.CanvasTexture
}
let textureCache: OpenBookTextures | null = null

function getOpenBookTextures(): OpenBookTextures {
  if (textureCache) return textureCache
  // 贴图 v 覆盖整叠高度；每层侧面只取其中 1/10
  // 纸口：线距 1.2mm、对比度降一半、底色接近纸色，避免读成装饰织带
  const edgeTex = makePageEdgeTexture(STACK_LAYERS)
  edgeTex.repeat.set(1, 1 / STACK_LAYERS)
  // 偶数层取第 0 条带（#D4CBBA），奇数层取第 1 条带（#CEC5B4）：两层一循环
  const edgeTexOdd = edgeTex.clone()
  edgeTexOdd.offset.set(0, 1 / STACK_LAYERS)
  edgeTexOdd.needsUpdate = true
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
    edgeTexOdd,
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

type FlipPage = { geo: THREE.PlaneGeometry; backGeo: THREE.PlaneGeometry }

/** 烘焙弧面的总弯角：切向角 theta0 = u·FLIP_ARC（0.40 rad ≈ 23°） */
const FLIP_ARC = 0.4
/** 背面几何沿局部法线 (-sinθ, cosθ) 反向偏移的距离：0.2mm 纸厚，避免正反两片共面 */
const FLIP_BACK_OFFSET = 0.0002
/** 翻动页转轴高度：比静态页基准高 0.1mm */
const FLIP_PIVOT_Y = PAGE_Y + 0.0001
/** 弧面竖向缩放下限：避免 scale.y=0 让法线矩阵奇异 */
const FLIP_ARC_MIN_SCALE = 0.02

/**
 * 翻动页：建立时一次性烘成一条弧，之后不再改顶点，动画只转 group。
 * 局部坐标以书脊转轴为原点（group 负责平移到 ±SPINE_GAP、PAGE_Y + 0.1mm）：
 *   theta0(u) = u·FLIP_ARC，沿 u 积分 (cos θ0, sin θ0)·PAGE_W 的闭式解：
 *   x0(u) = PAGE_W·sin(u·A)/A，y0(u) = PAGE_W·(1 − cos(u·A))/A，z = −(vn·PAGE_D − PAGE_D/2)
 * 背面 backGeo：同一套 x0/y0 再沿局部法线退后 0.2mm：(x0 + 0.0002·sin θ0, y0 − 0.0002·cos θ0)。
 */
function makeFlipPage(sx: number, sz: number): FlipPage {
  const geo = new THREE.PlaneGeometry(PAGE_W, PAGE_D, sx, sz)
  const backGeo = geo.clone()
  const pos = geo.attributes.position as THREE.BufferAttribute
  const backPos = backGeo.attributes.position as THREE.BufferAttribute
  const r = PAGE_W / FLIP_ARC
  for (let iy = 0; iy <= sz; iy++) {
    const vn = 1 - iy / sz
    const z = -(vn * PAGE_D - PAGE_D / 2)
    for (let ix = 0; ix <= sx; ix++) {
      const theta0 = (ix / sx) * FLIP_ARC
      const x0 = r * Math.sin(theta0)
      const y0 = r * (1 - Math.cos(theta0))
      const idx = iy * (sx + 1) + ix
      pos.setXYZ(idx, x0, y0, z)
      backPos.setXYZ(idx, x0 + FLIP_BACK_OFFSET * Math.sin(theta0), y0 - FLIP_BACK_OFFSET * Math.cos(theta0), z)
    }
  }
  for (const g of [geo, backGeo]) {
    g.computeVertexNormals()
    g.computeBoundingSphere()
  }
  return { geo, backGeo }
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
  const flipGroup = useRef<THREE.Group>(null)
  const flipArc = useRef<THREE.Group>(null)
  const flipFront = useRef<THREE.Mesh>(null)
  const flipBack = useRef<THREE.Mesh>(null)
  // 初始隐藏用命令式 scale：spread 组恒可见，封面过 90° 前缩到 0.0002（scale 不受 React 重渲染覆盖）
  useLayoutEffect(() => {
    if (spread.current) spread.current.scale.setScalar(0.0002)
    // 翻动页初始位姿（p=0）：平贴右页
    if (flipGroup.current) flipGroup.current.position.set(SPINE_GAP, FLIP_PIVOT_Y, 0)
    if (flipArc.current) flipArc.current.scale.set(1, FLIP_ARC_MIN_SCALE, 1)
  }, [])
  const coverAngle = useRef(0)
  const start = useRef<number | null>(null)
  const openedFired = useRef(false)
  const closedFired = useRef(false)
  const last = useRef({ sag: -1 })

  // 贴图：模块级缓存，整个页面生命周期只生成一次（重挂载 / StrictMode 双调用都复用），不随组件卸载 dispose
  const shadowTex = (softShadowTex ??= buildSoftShadowTex())
  const { leftTex, leftTexMirror, rightTex, edgeTex, edgeTexOdd, shadeRight, shadeLeft } = getOpenBookTextures()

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
      root.current.position.set(
        CLOSED_OFFSET[0] * (1 - camP),
        CLOSED_OFFSET[1] * (1 - camP),
        CLOSED_OFFSET[2] * (1 - camP),
      )
    }

    // 翻动页：只转 group，不写顶点
    const flipPhi = easeInOutCubic(p) * PI
    if (flipGroup.current) {
      flipGroup.current.rotation.z = flipPhi
      flipGroup.current.position.set(SPINE_GAP - 2 * SPINE_GAP * p, FLIP_PIVOT_Y, 0)
    }
    // 弧面拱高 k = sin(phi)：两端压平贴页。世界高度 = sinφ·(x0 + k'·y0·cosφ) 且 x0 ≥ y0，
    // 所以任何 p 下纸面都不低于转轴：静止时不顶穿合上的书，落定前不扎进左页
    if (flipArc.current) flipArc.current.scale.y = Math.max(FLIP_ARC_MIN_SCALE, Math.sin(flipPhi))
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
      {/* 书下软阴影：径向渐变平面 + 正片叠底 */}
      <mesh name="soft-shadow" position={[0.015, 0.0006, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={-1}>
        <planeGeometry args={[0.88, 1.05]} />
        <meshBasicMaterial
          map={shadowTex}
          blending={THREE.MultiplyBlending}
          premultipliedAlpha
          transparent
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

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

      {/* 翻动页：烘焙弧面，group 绕书脊转；正面右页目录（FrontSide）+ 背面左页目录镜像（BackSide，沿法线退后 0.2mm） */}
      <group ref={flipGroup}>
        <group ref={flipArc}>
          <mesh name="flip-front" ref={flipFront} geometry={flip.geo} castShadow={false} receiveShadow={false} frustumCulled={false} renderOrder={1}>
            <meshLambertMaterial map={rightTex} color={PRINT_TINT} side={THREE.FrontSide} transparent />
          </mesh>
          <mesh name="flip-back" ref={flipBack} geometry={flip.backGeo} castShadow={false} receiveShadow={false} frustumCulled={false} renderOrder={1}>
            <meshLambertMaterial
              transparent
              map={leftTexMirror}
              color={PRINT_TINT}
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
      {/* 书脊：中缝下方的半圆柱 */}
      <mesh position={[0, SPINE_R, 0]} rotation={[PI / 2, 0, 0]}>
        <cylinderGeometry args={[SPINE_R, SPINE_R, BOARD_D, 24, 1, false, PI / 2, PI]} />
        <meshStandardMaterial color={SPINE_COLOR} roughness={0.8} side={THREE.DoubleSide} />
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
        </group>
      ))}

      </group>
    </group>
  )
}

export default OpenBook

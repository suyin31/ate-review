import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, Environment, Lightformer } from '@react-three/drei'
import BookModel from './BookModel.tsx'
import OpenBook, { preloadOpenBookTextures, CLOSED_BASE_YAW, CLOSED_OFFSET, MOBILE_BREAKPOINT, cameraPoses, closedPose } from './OpenBook.tsx'
import { makeCottonPaper } from './bookTextures.ts'

const BASE_ROT_Y = CLOSED_BASE_YAW
const DESK = '#191714'

/** settling：3D 已落定、DOM 目录正在交叉溶解进来，canvas 仍在渲染 */
export type BookStageState = 'closed' | 'opening' | 'settling' | 'open' | 'closing'

export type BookStageProps = {
  stage: BookStageState
  onOpen: () => void
  onOpened: () => void
  onClosed: () => void
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return reduced
}

/** 合上状态下按视口宽高比用 fitDistance 摆放相机；翻开过程中由 OpenBook 接管 */
function ClosedCamera({ active }: { active: boolean }) {
  const { camera, size } = useThree()
  const aspect = size.height > 0 ? size.width / size.height : 1.6
  useEffect(() => {
    if (!active) return
    const pose = closedPose(aspect)
    const cam = camera as THREE.PerspectiveCamera
    cam.position.set(...pose.pos)
    cam.lookAt(...pose.look)
    cam.fov = pose.fov
    cam.updateProjectionMatrix()
  }, [active, aspect, camera])
  return null
}

/** 桌面：#191714，roughness 0.90 / metalness 0.012，极弱棉纸颗粒 bump（repeat 8×8, 0.004） */
function Desk() {
  const bump = useMemo(() => {
    const t = makeCottonPaper(8, 8)
    t.colorSpace = THREE.NoColorSpace
    return t
  }, [])
  useEffect(() => () => bump.dispose(), [bump])
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]} receiveShadow>
      <planeGeometry args={[20, 20]} />
      <meshStandardMaterial color={DESK} roughness={0.9} metalness={0.012} bumpMap={bump} bumpScale={0.004} />
    </mesh>
  )
}

type GroupRef = { current: THREE.Group | null }

/** 接地暗影贴图：256² 径向渐变，中心 rgba(0,0,0,.42) → 边缘 0 */
function makeGroundShadowTexture() {
  const S = 256
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  g.addColorStop(0, 'rgba(0,0,0,.42)')
  g.addColorStop(0.45, 'rgba(0,0,0,.3)')
  g.addColorStop(0.75, 'rgba(0,0,0,.105)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

const _aoQuat = new THREE.Quaternion()
const _aoEuler = new THREE.Euler()

/**
 * 书下接地暗影（替代实时阴影，合上 / 摊开全程显示）：1.0×1.2 m 径向渐变。
 * 每帧读书本根节点（ParallaxBook 组下的 BookModel / OpenBook 根组）的世界 yaw，跟着书转。
 */
function GroundAO({ bookRef }: { bookRef: GroupRef }) {
  const tex = useMemo(() => makeGroundShadowTexture(), [])
  useEffect(() => () => tex.dispose(), [tex])
  const mesh = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const book = bookRef.current?.children[0]
    if (!book || !mesh.current) return
    book.getWorldQuaternion(_aoQuat)
    mesh.current.rotation.z = _aoEuler.setFromQuaternion(_aoQuat, 'YXZ').y
  })
  return (
    <mesh
      ref={mesh}
      rotation={[-Math.PI / 2, 0, BASE_ROT_Y]}
      position={[CLOSED_OFFSET[0] + 0.01, 0.0008, CLOSED_OFFSET[2] + 0.01]}
      renderOrder={-1}
    >
      <planeGeometry args={[1.0, 1.2]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

function ParallaxBook({ stage, onOpen, onOpened, onClosed, groupRef: group }: BookStageProps & { groupRef: GroupRef }) {
  const reduced = usePrefersReducedMotion()
  const closed = stage === 'closed'

  useFrame((state, delta) => {
    const g = group.current
    if (!g) return
    // 摊开后 yaw / 偏移全部交给 OpenBook，外层归零，避免两层叠加
    if (!closed) {
      g.rotation.set(0, 0, 0)
      g.position.set(0, 0, 0)
      return
    }
    g.position.set(...CLOSED_OFFSET)
    const still = reduced || !closed
    const targetY = closed ? (still ? BASE_ROT_Y : BASE_ROT_Y + state.pointer.x * 0.03) : 0
    const targetX = still ? 0 : state.pointer.y * 0.012
    // 视差（±0.03 rad 以内）
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, targetY, 4, delta)
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, targetX, 4, delta)
  })

  return (
    <group ref={group} rotation={[0, BASE_ROT_Y, 0]} position={CLOSED_OFFSET}>
      {closed ? (
        <BookModel onOpen={onOpen} />
      ) : (
        <OpenBook direction={stage === 'closing' ? 'close' : 'open'} onOpened={onOpened} onClosed={onClosed} />
      )}
    </group>
  )
}

export function BookStage(props: BookStageProps) {
  // 合上静止时利用空闲时间预画目录贴图，点书后不再在主线程上画大画布
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
    if (w.requestIdleCallback) w.requestIdleCallback(preloadOpenBookTextures, { timeout: 2000 })
    else window.setTimeout(preloadOpenBookTextures, 600)
  }, [])
  const [initial] = useState(() =>
    cameraPoses(typeof window !== 'undefined' && window.innerWidth < MOBILE_BREAKPOINT).closed,
  )
  const mobile = typeof window !== 'undefined' && window.innerWidth < MOBILE_BREAKPOINT
  const closed = props.stage === 'closed'
  // 书本外层组：GroundAO 每帧读它子节点的世界 yaw
  const bookRef = useRef<THREE.Group>(null)
  return (
    <Canvas
      // three r187 已移除 PCFSoftShadowMap（会回退并告警），直接用 PCF + shadow-radius
      shadows={false}
      dpr={[1, 1.8]}
      frameloop={props.stage === 'open' ? 'never' : 'always'}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      camera={{ position: initial.pos, fov: initial.fov, near: 0.05, far: 20 }}
      onCreated={({ gl, camera }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = 1.08
        camera.lookAt(...initial.look)
      }}
    >
      <color attach="background" args={[DESK]} />
      <fog attach="fog" args={[DESK, 3.2, 9]} />
      <ClosedCamera active={props.stage === 'closed'} />

      <Desk />
      <GroundAO bookRef={bookRef} />

      {/* 主光：暖白，左后上方 */}
      <directionalLight
        position={[-1.8, 3.6, 1.6]}
        intensity={2.4}
        color="#FFF3E2"
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.0008}
        shadow-radius={4}
        shadow-camera-left={-0.9}
        shadow-camera-right={0.9}
        shadow-camera-top={0.9}
        shadow-camera-bottom={-0.9}
        shadow-camera-near={0.5}
        shadow-camera-far={8}
      />
      {/* 辅光：冷灰蓝，右后 */}
      <directionalLight position={[2.4, 2.0, -1.6]} intensity={0.35} color="#CFD8E8" />
      {/* 正后偏低的暖光，打亮纸口下缘 */}
      <directionalLight position={[0.3, 0.8, -3]} intensity={0.5} color="#FFE9CF" />
      <ambientLight intensity={0.16} />

      {/* 本地环境光（不加载网络 HDR），强度压低避免纸面发塑料光 */}
      <Environment resolution={256}>
        <Lightformer position={[0, 3, 0]} rotation-x={Math.PI / 2} form="rect" intensity={0.8} scale={[4, 2, 1]} />
        <Lightformer position={[-3, 1.2, 1]} form="rect" intensity={0.4} scale={[2, 3, 1]} color="#fff6e8" />
        <Lightformer position={[2.5, 1.5, -1]} form="rect" intensity={0.3} scale={[1, 2, 1]} color="#dfe8ff" />
      </Environment>

      {/* 合上静止时只烘一次（frames=1）；翻开动画期间由 OpenBook 自己的阴影负责 */}
      {closed && (
        <ContactShadows
          position={[0, 0.0005, CLOSED_OFFSET[2]]}
          opacity={0.62}
          scale={2.4}
          blur={2.4}
          far={0.075}
          frames={1}
          resolution={mobile ? 384 : 512}
          color="#000000"
        />
      )}

      <Suspense fallback={null}>
        <ParallaxBook {...props} groupRef={bookRef} />
      </Suspense>
    </Canvas>
  )
}

export default BookStage

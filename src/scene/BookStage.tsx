import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, Environment, Lightformer } from '@react-three/drei'
import BookModel from './BookModel.tsx'
import OpenBook, { preloadOpenBookTextures, CLOSED_BASE_YAW, CLOSED_OFFSET, MOBILE_BREAKPOINT, cameraPoses, closedPose, openBookProgress } from './OpenBook.tsx'
import { makeBookSilhouetteShadow, makeCottonPaper } from './bookTextures.ts'

const BASE_ROT_Y = CLOSED_BASE_YAW
const DESK = '#38322B'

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

/** 桌面：#38322B，roughness 0.90 / metalness 0.02，极细棉纸颗粒 bump（repeat 8×8, 0.008） */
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
      <meshStandardMaterial color={DESK} roughness={0.9} metalness={0.02} bumpMap={bump} bumpScale={0.008} />
    </mesh>
  )
}

type GroupRef = { current: THREE.Group | null }

const _aoQuat = new THREE.Quaternion()
const _aoEuler = new THREE.Euler()
const _aoPos = new THREE.Vector3()

/** 剪影影相对书心的世界偏移：主光在左后上方 [-1.2,2.8,2.6]，影子落在右前 */
const SHADOW_DX = 0.006
const SHADOW_DZ = -0.002

/**
 * 书下剪影接地影（替代实时 shadowMap，SwiftShader 下 shadowMap 会整屏黑）：
 * closed 层 1.4×1.4 m / open 层 1.9×1.5 m，贴图按书本俯视轮廓模糊生成，白底 + MultiplyBlending 只压暗。
 * 每帧读书本根节点（ParallaxBook 组下的 BookModel / OpenBook 根组）的世界 yaw 与位置，跟着书转、跟着书心走。
 * 合上静止：closed 层 1、open 层 0；翻开 / 合上动画中按 camP 交叉溶解，open 层随 coverP 放大 ×1.0→×1.06。
 */
function GroundShadow({ bookRef, closed }: { bookRef: GroupRef; closed: boolean }) {
  const texClosed = useMemo(() => makeBookSilhouetteShadow('closed'), [])
  const texOpen = useMemo(() => makeBookSilhouetteShadow('open'), [])
  useEffect(
    () => () => {
      texClosed.dispose()
      texOpen.dispose()
    },
    [texClosed, texOpen],
  )
  const closedMesh = useRef<THREE.Mesh>(null)
  const openMesh = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const book = bookRef.current?.children[0]
    const cm = closedMesh.current
    const om = openMesh.current
    if (!book || !cm || !om) return
    book.getWorldQuaternion(_aoQuat)
    const yaw = _aoEuler.setFromQuaternion(_aoQuat, 'YXZ').y
    book.getWorldPosition(_aoPos)
    for (const m of [cm, om]) {
      m.rotation.z = yaw
      m.position.x = _aoPos.x + SHADOW_DX
      m.position.z = _aoPos.z + SHADOW_DZ
    }
    const camP = closed ? 0 : openBookProgress.camP
    const coverP = closed ? 0 : openBookProgress.coverP
    om.scale.setScalar(1 + 0.06 * coverP)
    const oc = 1 - camP
    const oo = camP
    cm.visible = oc > 0.001
    om.visible = oo > 0.001
    ;(cm.material as THREE.MeshBasicMaterial).opacity = oc
    ;(om.material as THREE.MeshBasicMaterial).opacity = oo
  })
  const x0 = CLOSED_OFFSET[0] + SHADOW_DX
  const z0 = CLOSED_OFFSET[2] + SHADOW_DZ
  return (
    <>
      <mesh ref={closedMesh} name="ground-shadow-closed" rotation={[-Math.PI / 2, 0, BASE_ROT_Y]} position={[x0, 0.0006, z0]} renderOrder={-1}>
        <planeGeometry args={[1.4, 1.4]} />
        <meshBasicMaterial
          map={texClosed}
          blending={THREE.MultiplyBlending}
          premultipliedAlpha
          transparent
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={openMesh} name="ground-shadow-open" rotation={[-Math.PI / 2, 0, BASE_ROT_Y]} position={[x0, 0.0009, z0]} renderOrder={-1} visible={false}>
        <planeGeometry args={[1.9, 1.5]} />
        <meshBasicMaterial
          map={texOpen}
          blending={THREE.MultiplyBlending}
          premultipliedAlpha
          transparent
          opacity={0}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </>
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
  // 书本外层组：GroundShadow 每帧读它子节点的世界 yaw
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
        gl.toneMappingExposure = 1.16
        camera.lookAt(...initial.look)
      }}
    >
      <color attach="background" args={[DESK]} />
      <fog attach="fog" args={[DESK, 4.5, 12]} />
      <ClosedCamera active={props.stage === 'closed'} />

      <Desk />
      <GroundShadow bookRef={bookRef} closed={closed} />

      {/* 主光：暖白，镜头左后方（侧向明暗过渡，非正上方） */}
      <directionalLight
        position={[-1.2, 2.8, 2.6]}
        intensity={1.5}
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
      {/* 右侧暖补光：把右页从暗部拉回来，左右页亮度接近 */}
      <directionalLight position={[2.2, 2.4, 1.6]} intensity={0.45} color="#FFF1DE" />
      <ambientLight intensity={0.34} />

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

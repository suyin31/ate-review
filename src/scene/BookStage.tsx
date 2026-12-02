import { Suspense, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, Environment, Lightformer } from '@react-three/drei'
import BookModel from './BookModel.tsx'
import OpenBook, { MOBILE_BREAKPOINT, cameraPoses } from './OpenBook.tsx'

const BASE_ROT_Y = -0.06
const DESK = '#191714'

export type BookStageState = 'closed' | 'opening' | 'open' | 'closing'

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

/** 合上状态下按视口宽度摆放相机；翻开过程中由 OpenBook 接管 */
function ClosedCamera({ active }: { active: boolean }) {
  const { camera, size } = useThree()
  const mobile = size.width < MOBILE_BREAKPOINT
  useEffect(() => {
    if (!active) return
    const pose = cameraPoses(mobile).closed
    const cam = camera as THREE.PerspectiveCamera
    cam.position.set(...pose.pos)
    cam.lookAt(...pose.look)
    cam.fov = pose.fov
    cam.updateProjectionMatrix()
  }, [active, mobile, camera])
  return null
}

function ParallaxBook({ stage, onOpen, onOpened, onClosed }: BookStageProps) {
  const group = useRef<THREE.Group>(null)
  const reduced = usePrefersReducedMotion()
  const closed = stage === 'closed'

  useFrame((state, delta) => {
    const g = group.current
    if (!g) return
    const still = reduced || !closed
    const targetY = closed ? (still ? BASE_ROT_Y : BASE_ROT_Y + state.pointer.x * 0.03) : 0
    const targetX = still ? 0 : state.pointer.y * 0.012
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, targetY, 4, delta)
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, targetX, 4, delta)
  })

  return (
    <group ref={group} rotation={[0, BASE_ROT_Y, 0]} position={[0, 0, 0.03]}>
      {closed ? (
        <BookModel onOpen={onOpen} />
      ) : (
        <OpenBook direction={stage === 'closing' ? 'close' : 'open'} onOpened={onOpened} onClosed={onClosed} />
      )}
    </group>
  )
}

export function BookStage(props: BookStageProps) {
  const [initial] = useState(() =>
    cameraPoses(typeof window !== 'undefined' && window.innerWidth < MOBILE_BREAKPOINT).closed,
  )
  return (
    <Canvas
      shadows
      dpr={[1, 1.8]}
      frameloop={props.stage === 'open' ? 'never' : 'always'}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      camera={{ position: initial.pos, fov: initial.fov, near: 0.05, far: 20 }}
      onCreated={({ gl, camera }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = 1.05
        camera.lookAt(...initial.look)
      }}
    >
      <color attach="background" args={[DESK]} />
      <fog attach="fog" args={[DESK, 3.2, 9]} />
      <ClosedCamera active={props.stage === 'closed'} />

      {/* 桌面 */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[20, 20]} />
        <meshStandardMaterial color={DESK} roughness={0.95} metalness={0} />
      </mesh>

      {/* 灯光 */}
      <directionalLight
        position={[-2.2, 4.2, 2.4]}
        intensity={2.1}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-camera-left={-1.2}
        shadow-camera-right={1.2}
        shadow-camera-top={1.2}
        shadow-camera-bottom={-1.2}
        shadow-camera-near={0.5}
        shadow-camera-far={12}
      />
      <directionalLight position={[3, 2, -1]} intensity={0.45} color="#CDD6E6" />
      <directionalLight position={[1.2, 1.6, -3]} intensity={0.9} color="#FFE9CF" />
      <ambientLight intensity={0.18} />

      {/* 本地环境光（不加载网络 HDR） */}
      <Environment resolution={256}>
        <Lightformer position={[0, 3, 0]} rotation-x={Math.PI / 2} form="rect" intensity={1.2} scale={[4, 2, 1]} />
        <Lightformer position={[-3, 1.2, 1]} form="rect" intensity={0.6} scale={[2, 3, 1]} color="#fff6e8" />
        <Lightformer position={[2.5, 1.5, -1]} form="rect" intensity={0.5} scale={[1, 2, 1]} color="#dfe8ff" />
      </Environment>

      <ContactShadows
        position={[0, 0.0005, 0.03]}
        opacity={0.55}
        scale={2.4}
        blur={2.6}
        far={0.6}
        resolution={512}
        color="#000000"
      />

      <Suspense fallback={null}>
        <ParallaxBook {...props} />
      </Suspense>
    </Canvas>
  )
}

export default BookStage

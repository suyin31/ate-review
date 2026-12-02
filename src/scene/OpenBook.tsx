import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { ContactShadows } from '@react-three/drei'
import { makeCoverTexture } from './bookTextures.ts'

export type CameraPose = { pos: [number, number, number]; look: [number, number, number]; fov: number }

export function cameraPoses(mobile: boolean): { closed: CameraPose; open: CameraPose } {
  return mobile
    ? {
        closed: { pos: [0.02, 2.0, 1.1], look: [0, 0, 0], fov: 34 },
        open: { pos: [0, 3.0, 1.05], look: [0, 0, 0.02], fov: 34 },
      }
    : {
        closed: { pos: [0.06, 1.92, 1.3], look: [0, 0, 0], fov: 32 },
        open: { pos: [0, 2.6, 0.9], look: [0, 0, 0.02], fov: 34 },
      }
}

export const MOBILE_BREAKPOINT = 820

const OPEN_MS = 900
const CLOSE_MS = 700

const PAPER = '#FBF8F1'
const COVER_COLOR = '#E8E1D3'
const SPINE_COLOR = '#DFD7C6'
const PAGE_EDGE_COLOR = '#E7DFCF'
const BOARD_EDGE_COLOR = '#8C8273'

// 摊开的书页
const PAGE_W = 0.292
const PAGE_D = 0.826
const PAGE_CX = 0.15
const PAGE_TOP_Y = 0.0025
const PAGE_T = 0.0012
// 左右页绕中缝轻微抬起外沿，形成很浅的 V 形
const PAGE_TILT = 0.006
const GUTTER_W = 0.06
const INNER_SHADE_W = 0.05
const OUTER_EDGE_W = 0.004

// 摊开时左右硬壳板（顶面略低于页面，避免穿出页面）
const BOARD_W = 0.302
const BOARD_T = 0.0028
const BOARD_D = 0.844
const BOARD_CX = 0.3
const BOARD_Y = PAGE_TOP_Y - 0.0003 - BOARD_T / 2

// 翻动的封面
const COVER_W = 0.604
const COVER_T = 0.0028
const COVER_D = 0.844
const COVER_PIVOT_X = -0.302
const COVER_Y = PAGE_TOP_Y + 0.0002 + COVER_T / 2

const SPINE_R = 0.006
// 板下 1px 深色边
const BOARD_EDGE = 0.001

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

function gutterTexture() {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 1
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 64, 0)
  g.addColorStop(0, 'rgba(0,0,0,0)')
  g.addColorStop(0.5, 'rgba(0,0,0,0.22)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 1)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export type OpenBookProps = {
  direction: 'open' | 'close'
  onOpened?: () => void
  onClosed?: () => void
}

export function OpenBook({ direction, onOpened, onClosed }: OpenBookProps) {
  const { camera, size } = useThree()
  const mobile = size.width < MOBILE_BREAKPOINT
  const poses = useMemo(() => cameraPoses(mobile), [mobile])

  const coverPivot = useRef<THREE.Group>(null)
  const start = useRef<number | null>(null)
  const openedFired = useRef(false)
  const closedFired = useRef(false)

  const coverTex = useMemo(() => makeCoverTexture(), [])
  const gutterTex = useMemo(() => gutterTexture(), [])
  useEffect(
    () => () => {
      coverTex.dispose()
      gutterTex.dispose()
    },
    [coverTex, gutterTex],
  )

  // 方向切换时重新计时
  useEffect(() => {
    start.current = null
  }, [direction])

  const tmp = useMemo(
    () => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), look: new THREE.Vector3() }),
    [],
  )

  useFrame((state) => {
    const now = state.clock.elapsedTime * 1000
    if (start.current === null) start.current = now
    const dur = direction === 'open' ? OPEN_MS : CLOSE_MS
    const raw = clamp01((now - start.current) / dur)
    // p: 0 = 合上，1 = 摊开
    const p = easeInOutCubic(direction === 'open' ? raw : 1 - raw)

    // 封面绕书脊轴向上翻到左侧（正向旋转，弧线在桌面上方）
    if (coverPivot.current) coverPivot.current.rotation.z = p * Math.PI

    const cam = camera as THREE.PerspectiveCamera
    cam.position.copy(tmp.a.set(...poses.closed.pos).lerp(tmp.b.set(...poses.open.pos), p))
    tmp.look.set(...poses.closed.look).lerp(tmp.b.set(...poses.open.look), p)
    cam.lookAt(tmp.look)
    cam.fov = THREE.MathUtils.lerp(poses.closed.fov, poses.open.fov, p)
    cam.updateProjectionMatrix()

    if (raw >= 1) {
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
    <group>
      {/* 书下接触阴影 */}
      <ContactShadows position={[0, 0.0002, 0]} opacity={0.5} scale={1.8} blur={2.4} far={0.35} resolution={512} />

      {/* 书脊：x=0 下方的半圆柱 */}
      <mesh position={[0, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[SPINE_R, SPINE_R, BOARD_D, 24, 1, false, Math.PI / 2, Math.PI]} />
        <meshStandardMaterial color={SPINE_COLOR} roughness={0.8} side={THREE.DoubleSide} />
      </mesh>

      {/* 左右硬壳板（封面/封底），板下一条深色细边 */}
      {[-1, 1].map((s) => (
        <group key={'board' + s} position={[s * BOARD_CX, BOARD_Y, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[BOARD_W, BOARD_T, BOARD_D]} />
            <meshStandardMaterial color={COVER_COLOR} roughness={0.75} />
          </mesh>
          <mesh position={[0, -BOARD_T / 2 - BOARD_EDGE / 2, 0]}>
            <boxGeometry args={[BOARD_W + BOARD_EDGE * 2, BOARD_EDGE, BOARD_D + BOARD_EDGE * 2]} />
            <meshStandardMaterial color={BOARD_EDGE_COLOR} roughness={0.9} />
          </mesh>
        </group>
      ))}

      {/* 左右书页：以中缝为轴，外沿微微抬起 */}
      {[-1, 1].map((s) => (
        <group key={'page' + s} position={[0, PAGE_TOP_Y, 0]} rotation={[0, 0, s * PAGE_TILT]}>
          <mesh position={[s * PAGE_CX, -PAGE_T / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[PAGE_W, PAGE_T, PAGE_D]} />
            <meshStandardMaterial color={PAPER} roughness={0.9} metalness={0} />
          </mesh>
          {/* 靠中缝的暗边 */}
          <mesh
            position={[s * (PAGE_CX - PAGE_W / 2 + INNER_SHADE_W / 2), 0.0001, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            renderOrder={1}
          >
            <planeGeometry args={[INNER_SHADE_W, PAGE_D]} />
            <meshBasicMaterial color="#000000" transparent opacity={0.06} depthWrite={false} />
          </mesh>
          {/* 外沿纸叠薄边 */}
          <mesh position={[s * (PAGE_CX + PAGE_W / 2 - OUTER_EDGE_W / 2), -PAGE_T / 2 + 0.00005, 0]}>
            <boxGeometry args={[OUTER_EDGE_W, PAGE_T, PAGE_D]} />
            <meshStandardMaterial color={PAGE_EDGE_COLOR} roughness={0.9} metalness={0} />
          </mesh>
        </group>
      ))}

      {/* 中缝渐变 */}
      <mesh position={[0, PAGE_TOP_Y + 0.0002, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[GUTTER_W, PAGE_D]} />
        <meshBasicMaterial map={gutterTex} transparent depthWrite={false} />
      </mesh>

      {/* 唯一会动的部分：封面 */}
      <group ref={coverPivot} position={[COVER_PIVOT_X, COVER_Y, 0]}>
        <mesh position={[COVER_W / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[COVER_W, COVER_T, COVER_D]} />
          {/* BoxGeometry 材质顺序：+x, -x, +y, -y, +z, -z */}
          <meshStandardMaterial attach="material-0" color={COVER_COLOR} roughness={0.75} />
          <meshStandardMaterial attach="material-1" color={COVER_COLOR} roughness={0.75} />
          <meshStandardMaterial attach="material-2" map={coverTex} roughness={0.7} />
          <meshStandardMaterial attach="material-3" color={PAPER} roughness={0.9} />
          <meshStandardMaterial attach="material-4" color={COVER_COLOR} roughness={0.75} />
          <meshStandardMaterial attach="material-5" color={COVER_COLOR} roughness={0.75} />
        </mesh>
      </group>
    </group>
  )
}

export default OpenBook

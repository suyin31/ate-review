import { useEffect, useMemo, useRef } from 'react'
import type { MutableRefObject } from 'react'
import * as THREE from 'three'
import { RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import {
  COTTON_BASE,
  makeCottonPaper,
  makeCoverTexture,
  makeGrooveTexture,
  makePageEdgeTexture,
  makeSpineTexture,
  seededRandom,
} from './bookTextures.ts'

// ---- 尺寸（米） ----
const BOARD_W = 0.604
const BOARD_T = 0.0028
const BOARD_D = 0.844
// drei RoundedBox 的半径不能超过厚度的一半，否则挤出形状会翻转
const BOARD_RADIUS = Math.min(0.003, BOARD_T / 2 - 0.0001)

// 纸页块：14 层薄片，前口按 OJO 4 档 x 偏移循环（板外伸 9–15 mm），天头/地脚各外伸 9 mm
const LAYER_COUNT = 14
const LAYER_FRONT_X = [0.293, 0.291, 0.289, 0.287]
const LAYER_COLORS = ['#EDE4CF', '#E6DCC6', '#DED4BC', '#D6CCB2']
const PAGE_BACK_X = -0.296
const PAGE_HALF_D = 0.413
const STACK_Y0 = BOARD_T
// 封面下 2.5 mm 暗缝
const SEAM_H = 0.0025
export const COVER_Y = 0.0504
const STACK_H = COVER_Y - BOARD_T / 2 - SEAM_H - STACK_Y0

// 书脊（OJO：r=0.0265, radialSegments=24, h=0.826）
const SPINE_R = 0.0265
const SPINE_H = 0.826
const SPINE_SEGMENTS = 24
export const SPINE_X = -0.3005
const SPINE_Y = 0.0265
// 压槽：距书脊轴 x=+0.009，封面与封底各一道，槽底 #0A0806
const GROOVE_X = SPINE_X + 0.009
const GROOVE_W = 0.006
const HEADBAND = '#5C1A1A'

const COVER_TOP = COVER_Y + BOARD_T / 2
const PAGE_COLOR = '#EEE6D4'
const SHEEN_COLOR = '#E8D8C0'

/** 合上书在书本局部坐标中的包围范围（供 fit.ts 取景） */
export const CLOSED_BOOK_BOUNDS = {
  minX: SPINE_X - SPINE_R,
  maxX: BOARD_W / 2,
  minZ: -BOARD_D / 2,
  maxZ: BOARD_D / 2,
  maxY: SPINE_Y + SPINE_R,
}

// 姿态：轻微前倾 0.01 rad，并抬高使前下沿刚好贴桌
const TILT_X = 0.01
const LIFT_Y = (BOARD_D / 2) * Math.sin(TILT_X) + 0.0002

// ---- 纹理：模块级缓存，整个页面生命周期只生成一次 ----
// BookModel 卸载与 OpenBook 里的 ClosedBook 挂载发生在同一次提交里，引用计数会在两者之间把贴图释放掉，所以不再 dispose
type BookTextures = {
  coverBump: THREE.CanvasTexture
  pageBump: THREE.CanvasTexture
  spineBump: THREE.CanvasTexture
  cover: THREE.CanvasTexture
  pageEdge: THREE.CanvasTexture
  spine: THREE.CanvasTexture
  groove: THREE.CanvasTexture
}

let textureCache: BookTextures | null = null

function bump(rx: number, ry: number) {
  const t = makeCottonPaper(rx, ry)
  // 凹凸图按线性数据读取
  t.colorSpace = THREE.NoColorSpace
  return t
}

function getBookTextures(): BookTextures {
  if (!textureCache) {
    textureCache = {
      coverBump: bump(3, 4),
      pageBump: bump(6, 8),
      spineBump: bump(1, 6),
      cover: makeCoverTexture(),
      pageEdge: makePageEdgeTexture(STACK_H),
      spine: makeSpineTexture(),
      groove: makeGrooveTexture(),
    }
  }
  return textureCache
}

/**
 * 纸层几何：BoxGeometry 平移到位后，把四个侧面的 UV 改成
 * v = (y - STACK_Y0) / STACK_H（整叠共用一张纸口纹理，线条跨层连续），u = 沿边长度 / 0.2 m。
 */
function makeLayerGeometry(x0: number, x1: number, y0: number, h: number, zc: number, halfD: number) {
  const g = new THREE.BoxGeometry(x1 - x0, h, halfD * 2)
  g.translate((x0 + x1) / 2, y0 + h / 2, zc)
  const pos = g.attributes.position
  const uv = g.attributes.uv
  // 面顺序 +x, -x, +y, -y, +z, -z；每面 4 个顶点
  for (const face of [0, 1, 4, 5]) {
    for (let k = 0; k < 4; k++) {
      const i = face * 4 + k
      const along = face < 2 ? pos.getZ(i) : pos.getX(i)
      uv.setXY(i, along / 0.2, (pos.getY(i) - STACK_Y0) / STACK_H)
    }
  }
  uv.needsUpdate = true
  return g
}

type Layer = { geometry: THREE.BufferGeometry; colorIndex: number; tint: number }

function buildLayers(): Layer[] {
  const rnd = seededRandom(1414)
  // 每层高 0.0026–0.0034 内随机，再整体缩放到恰好填满 STACK_H
  const raw = Array.from({ length: LAYER_COUNT }, () => 0.0026 + rnd() * 0.0008)
  const k = STACK_H / raw.reduce((a, b) => a + b, 0)
  let y = STACK_Y0
  return raw.map((r, i) => {
    const h = r * k
    const front = LAYER_FRONT_X[i % 4] + (rnd() - 0.5) * 0.001
    const zc = (rnd() - 0.5) * 0.001
    const halfD = PAGE_HALF_D + (rnd() - 0.5) * 0.0008
    const geometry = makeLayerGeometry(PAGE_BACK_X, front, y, h, zc, halfD)
    y += h
    // ΔL 1–2%，正负随机
    const tint = 1 + (rnd() < 0.5 ? -1 : 1) * (0.01 + rnd() * 0.01)
    return { geometry, colorIndex: i % 4, tint }
  })
}

export type ClosedBookProps = {
  /** 封面绕书脊轴的翻开角（rad，0 = 合上）；由 OpenBook 每帧写入 */
  coverAngle?: MutableRefObject<number>
}

/**
 * 合上的书（封底、14 层纸页叠、暗缝、堵头布、封面 + 压印、压槽、书脊）。
 * BookModel 与 OpenBook 共用这一份实现；OpenBook 通过 coverAngle 让封面绕书脊转开。
 */
export function ClosedBook({ coverAngle }: ClosedBookProps) {
  const textures = useMemo(() => getBookTextures(), [])

  const geometries = useMemo(() => {
    // 书脊半圆柱：轴向 z，凸面朝 -x，开口朝 +x；贴图顶部落在 -z
    const spine = new THREE.CylinderGeometry(SPINE_R, SPINE_R, SPINE_H, SPINE_SEGMENTS, 1, true, Math.PI / 2, Math.PI)
    spine.rotateX(-Math.PI / 2)
    spine.rotateZ(-Math.PI / 2)

    const spineLining = new THREE.CylinderGeometry(
      SPINE_R - 0.0006,
      SPINE_R - 0.0006,
      SPINE_H - 0.0004,
      SPINE_SEGMENTS,
      1,
      true,
      Math.PI / 2,
      Math.PI,
    )
    spineLining.rotateX(-Math.PI / 2)
    spineLining.rotateZ(-Math.PI / 2)

    // 书脊两端的半圆封口（内衬色），朝外
    const spineCap = new THREE.CircleGeometry(SPINE_R - 0.0003, SPINE_SEGMENTS, Math.PI / 2, Math.PI)

    // 堵头布：竖向小圆棒，贴在纸页块靠书脊一侧的上下两端
    const headband = new THREE.CapsuleGeometry(0.0022, STACK_H - 0.0044, 4, 10)

    const sheetW = BOARD_W - 0.002
    const sheetD = BOARD_D - 0.002
    const coverPrint = new THREE.PlaneGeometry(sheetW, sheetD)
    const groove = new THREE.PlaneGeometry(GROOVE_W, sheetD)
    const jointLine = new THREE.PlaneGeometry(0.0008, SPINE_H)

    // 暗缝层：比纸层整体内收 3 mm，只露出一道深色缝
    const seam = new THREE.BoxGeometry(0.283 - PAGE_BACK_X, SEAM_H, (PAGE_HALF_D - 0.003) * 2)
    seam.translate((PAGE_BACK_X + 0.283) / 2, STACK_Y0 + STACK_H + SEAM_H / 2, 0)

    const layers = buildLayers()

    return { spine, spineLining, spineCap, headband, coverPrint, groove, jointLine, seam, layers }
  }, [])

  const materials = useMemo(() => {
    const coverParams: THREE.MeshPhysicalMaterialParameters = {
      roughness: 0.78,
      metalness: 0,
      sheen: 0.28,
      sheenRoughness: 0.76,
      sheenColor: new THREE.Color(SHEEN_COLOR),
      clearcoat: 0.07,
      clearcoatRoughness: 0.93,
      envMapIntensity: 0.16,
      bumpMap: textures.coverBump,
      bumpScale: 0.022,
    }
    const board = new THREE.MeshPhysicalMaterial({ ...coverParams, color: COTTON_BASE })
    // 印刷面：贴图自带 #F3EBD8 棉纸底，材质色取白，避免二次压暗
    const coverPrint = new THREE.MeshPhysicalMaterial({
      ...coverParams,
      color: '#FFFFFF',
      map: textures.cover,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })

    const pageParams: THREE.MeshPhysicalMaterialParameters = {
      roughness: 0.82,
      metalness: 0,
      sheen: 0.18,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color(SHEEN_COLOR),
      envMapIntensity: 0.16,
    }
    const paperFace = new THREE.MeshPhysicalMaterial({
      ...pageParams,
      color: PAGE_COLOR,
      bumpMap: textures.pageBump,
      bumpScale: 0.018,
    })
    // 每层一份纸口材质：4 档色阶循环 × 逐层 ΔL 1–2%
    const layerEdges = geometries.layers.map(
      (l) =>
        new THREE.MeshPhysicalMaterial({
          ...pageParams,
          map: textures.pageEdge,
          color: new THREE.Color(LAYER_COLORS[l.colorIndex]).multiplyScalar(l.tint),
        }),
    )
    // BoxGeometry 面顺序：+x, -x, +y, -y, +z, -z
    const layerFaces = layerEdges.map((edge) => [edge, edge, paperFace, paperFace, edge, edge])

    const seam = new THREE.MeshStandardMaterial({ color: '#2A231A', roughness: 1 })

    const spine = new THREE.MeshPhysicalMaterial({
      map: textures.spine,
      color: '#FFFFFF',
      roughness: 0.86,
      metalness: 0,
      sheen: 0.22,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color(SHEEN_COLOR),
      envMapIntensity: 0.16,
      bumpMap: textures.spineBump,
      bumpScale: 0.012,
    })
    const spineLining = new THREE.MeshStandardMaterial({ color: '#CFC6B5', roughness: 1, side: THREE.BackSide })
    const spineCap = new THREE.MeshStandardMaterial({ color: '#B9B09E', roughness: 1, side: THREE.DoubleSide })
    const headband = new THREE.MeshPhysicalMaterial({
      color: HEADBAND,
      roughness: 0.7,
      sheen: 0.5,
      sheenColor: new THREE.Color('#B0605A'),
      envMapIntensity: 0.16,
    })

    const groove = new THREE.MeshBasicMaterial({
      map: textures.groove,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    // 书脊与封面交界 1px 暗线
    const jointLine = new THREE.MeshBasicMaterial({
      color: '#0A0806',
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })

    return {
      board,
      coverPrint,
      paperFace,
      layerEdges,
      layerFaces,
      seam,
      spine,
      spineLining,
      spineCap,
      headband,
      groove,
      jointLine,
    }
  }, [textures, geometries])

  const coverPivot = useRef<THREE.Group>(null)
  const seam = useRef<THREE.Mesh>(null)
  useFrame(() => {
    if (!coverAngle) return
    const a = coverAngle.current
    if (coverPivot.current) coverPivot.current.rotation.z = a
    // 封面一抬起，暗缝层的顶面就会露成一块深色板：只在合上时显示
    if (seam.current) seam.current.visible = a < 1e-4
  })

  useEffect(() => {
    return () => {
      const { layers, ...geos } = geometries
      Object.values(geos).forEach((g) => g.dispose())
      layers.forEach((l) => l.geometry.dispose())
      const { layerEdges, layerFaces: _faces, ...mats } = materials
      void _faces
      layerEdges.forEach((m) => m.dispose())
      Object.values(mats).forEach((m) => m.dispose())
    }
  }, [geometries, materials])

  const headbandY = STACK_Y0 + STACK_H / 2
  const headbandX = PAGE_BACK_X - 0.0018

  return (
    <group rotation-x={TILT_X} position-y={LIFT_Y}>
      {/* 封底 */}
      <RoundedBox
        args={[BOARD_W, BOARD_T, BOARD_D]}
        radius={BOARD_RADIUS}
        smoothness={4}
        position={[0, BOARD_T / 2, 0]}
        material={materials.board}
        castShadow
        receiveShadow
      />

      {/* 纸页块：14 层薄片 */}
      {geometries.layers.map((l, i) => (
        <mesh key={i} geometry={l.geometry} material={materials.layerFaces[i]} receiveShadow />
      ))}

      {/* 封面下暗缝 */}
      <mesh ref={seam} geometry={geometries.seam} material={materials.seam} receiveShadow />

      {/* 堵头布（天头 / 地脚） */}
      {[-1, 1].map((s) => (
        <mesh
          key={'hb' + s}
          geometry={geometries.headband}
          material={materials.headband}
          position={[headbandX, headbandY, s * (PAGE_HALF_D - 0.0012)]}
          receiveShadow
        />
      ))}

      {/* 封面组：转轴在书脊轴线（x = SPINE_X）、封面中面高度 */}
      <group ref={coverPivot} position={[SPINE_X, COVER_Y, 0]}>
        <group position={[-SPINE_X, -COVER_Y, 0]}>
          <RoundedBox
            args={[BOARD_W, BOARD_T, BOARD_D]}
            radius={BOARD_RADIUS}
            smoothness={4}
            position={[0, COVER_Y, 0]}
            material={materials.board}
            castShadow
            receiveShadow
          />

          {/* 封面压凹印刷 */}
          <mesh
            geometry={geometries.coverPrint}
            material={materials.coverPrint}
            rotation-x={-Math.PI / 2}
            position={[0, COVER_TOP + 0.00005, 0]}
            receiveShadow
          />

          {/* 封面压槽（x = 书脊轴 + 0.009） */}
          <mesh
            geometry={geometries.groove}
            material={materials.groove}
            rotation-x={-Math.PI / 2}
            position={[GROOVE_X, COVER_TOP + 0.0001, 0]}
            renderOrder={1}
          />

          {/* 书脊与封面交界暗线 */}
          <mesh
            geometry={geometries.jointLine}
            material={materials.jointLine}
            rotation-x={-Math.PI / 2}
            position={[SPINE_X + 0.0005, COVER_TOP + 0.0001, 0]}
            renderOrder={2}
          />
        </group>
      </group>

      {/* 封底压槽（底面朝下） */}
      <mesh
        geometry={geometries.groove}
        material={materials.groove}
        rotation-x={Math.PI / 2}
        position={[GROOVE_X, -0.0001, 0]}
        renderOrder={1}
      />

      {/* 书脊 */}
      <mesh
        geometry={geometries.spine}
        material={materials.spine}
        position={[SPINE_X, SPINE_Y, 0]}
        castShadow
        receiveShadow
      />
      <mesh geometry={geometries.spineLining} material={materials.spineLining} position={[SPINE_X, SPINE_Y, 0]} />
      {[-1, 1].map((s) => (
        <mesh
          key={'cap' + s}
          geometry={geometries.spineCap}
          material={materials.spineCap}
          position={[SPINE_X, SPINE_Y, s * (SPINE_H / 2 - 0.0002)]}
        />
      ))}
    </group>
  )
}

export type BookModelProps = {
  onOpen?: () => void
}

/** 桌面上可点击的合上书 */
export function BookModel({ onOpen }: BookModelProps) {
  useEffect(() => () => {
    document.body.style.cursor = ''
  }, [])

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    onOpen?.()
  }
  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    document.body.style.cursor = 'pointer'
  }
  const handlePointerOut = () => {
    document.body.style.cursor = ''
  }

  return (
    <group onPointerDown={handlePointerDown} onPointerOver={handlePointerOver} onPointerOut={handlePointerOut}>
      <ClosedBook />
    </group>
  )
}

export default BookModel

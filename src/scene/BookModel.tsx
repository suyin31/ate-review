import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { RoundedBox } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import {
  makeCoverSheenTexture,
  makeCoverTexture,
  makePageEdgeTexture,
  makePaperGrain,
  makeSpineTexture,
} from './bookTextures.ts'

// ---- 尺寸（米） ----
const BOARD_W = 0.604
const BOARD_T = 0.0028
const BOARD_D = 0.844
// drei RoundedBox 的半径不能超过厚度的一半，否则挤出形状会翻转；0.003 夹到 0.0013
const BOARD_RADIUS = Math.min(0.003, BOARD_T / 2 - 0.0001)

const PAGE_W = 0.588
const PAGE_H = 0.046
const PAGE_D = 0.824
const PAGE_Y = 0.026

const SPINE_R = 0.0265
const SPINE_X = -0.3005
const SPINE_Y = 0.0265

const COVER_COLOR = '#EDE7DB'
const PAPER_COLOR = '#F4EFE4'

// ---- 纹理：模块级缓存 + 引用计数 ----
type BookTextures = {
  paperGrain: THREE.CanvasTexture
  cover: THREE.CanvasTexture
  coverSheen: THREE.CanvasTexture
  pageEdge: THREE.CanvasTexture
  spine: THREE.CanvasTexture
}

let textureCache: BookTextures | null = null
let textureUsers = 0

function getBookTextures(): BookTextures {
  if (!textureCache) {
    const paperGrain = makePaperGrain(256)
    paperGrain.repeat.set(6, 6)
    textureCache = {
      paperGrain,
      cover: makeCoverTexture(),
      coverSheen: makeCoverSheenTexture(),
      pageEdge: makePageEdgeTexture(),
      spine: makeSpineTexture(),
    }
  }
  return textureCache
}

function releaseBookTextures() {
  textureUsers = Math.max(0, textureUsers - 1)
  if (textureUsers === 0 && textureCache) {
    Object.values(textureCache).forEach((t) => t.dispose())
    textureCache = null
  }
}

export type BookModelProps = {
  onOpen?: () => void
}

export function BookModel({ onOpen }: BookModelProps) {
  const textures = useMemo(() => getBookTextures(), [])

  const geometries = useMemo(() => {
    const pages = new THREE.BoxGeometry(PAGE_W, PAGE_H, PAGE_D)

    // 书脊半圆柱：轴向 z，凸面朝 -x，开口朝 +x；贴图顶部落在 -z
    const spine = new THREE.CylinderGeometry(SPINE_R, SPINE_R, BOARD_D, 32, 1, true, Math.PI / 2, Math.PI)
    spine.rotateX(-Math.PI / 2)
    spine.rotateZ(-Math.PI / 2)

    const spineLining = new THREE.CylinderGeometry(
      SPINE_R - 0.0004,
      SPINE_R - 0.0004,
      BOARD_D - 0.001,
      32,
      1,
      true,
      Math.PI / 2,
      Math.PI,
    )
    spineLining.rotateX(-Math.PI / 2)
    spineLining.rotateZ(-Math.PI / 2)

    const groove = new THREE.BoxGeometry(0.004, 0.0016, BOARD_D)
    const coverPrint = new THREE.PlaneGeometry(0.588, 0.826)
    const stripX = new THREE.BoxGeometry(0.02, 0.0008, PAGE_D)
    const stripZ = new THREE.BoxGeometry(PAGE_W, 0.0008, 0.02)

    return { pages, spine, spineLining, groove, coverPrint, stripX, stripZ }
  }, [])

  const materials = useMemo(() => {
    const edge = new THREE.MeshStandardMaterial({ map: textures.pageEdge, roughness: 0.95, color: '#FFFFFF' })
    const paper = new THREE.MeshStandardMaterial({ color: PAPER_COLOR, roughness: 0.95 })
    // BoxGeometry 面顺序：+x, -x, +y, -y, +z, -z
    const pageFaces = [edge, edge, paper, paper, edge, edge]

    const board = new THREE.MeshPhysicalMaterial({
      color: COVER_COLOR,
      roughness: 0.86,
      metalness: 0,
      clearcoat: 0.05,
      clearcoatRoughness: 0.8,
      bumpMap: textures.paperGrain,
      bumpScale: 0.012,
    })

    // PlaneGeometry 旋转 -π/2 后本地 +y → 世界 -z，CanvasTexture 默认 flipY，
    // 因此贴图顶部自然落在 -z（远离读者）一侧，无需额外翻转。
    const coverPrint = new THREE.MeshStandardMaterial({
      map: textures.cover,
      transparent: true,
      roughness: 0.85,
    })

    // 封面斜向高光：白色 3% 渐变，透明混合，不写深度
    const coverSheen = new THREE.MeshBasicMaterial({
      map: textures.coverSheen,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })

    const spine = new THREE.MeshStandardMaterial({ map: textures.spine, roughness: 0.9 })
    const spineLining = new THREE.MeshBasicMaterial({ color: '#D9D1C2', side: THREE.BackSide })

    const groove = new THREE.MeshStandardMaterial({
      color: new THREE.Color(COVER_COLOR).multiplyScalar(0.92),
      roughness: 1,
    })

    const sheetA = new THREE.MeshStandardMaterial({ color: '#EFE9DC', roughness: 0.95 })
    const sheetB = new THREE.MeshStandardMaterial({ color: '#E7E0D2', roughness: 0.95 })

    return { edge, paper, pageFaces, board, coverPrint, coverSheen, spine, spineLining, groove, sheetA, sheetB }
  }, [textures])

  useEffect(() => {
    textureUsers += 1
    return () => {
      Object.values(geometries).forEach((g) => g.dispose())
      const { pageFaces: _faces, ...mats } = materials
      void _faces
      Object.values(mats).forEach((m) => m.dispose())
      releaseBookTextures()
      document.body.style.cursor = ''
    }
  }, [geometries, materials])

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

  const pageRightX = PAGE_W / 2
  const pageFrontZ = PAGE_D / 2
  const coverTopY = 0.0504 + BOARD_T / 2

  return (
    <group
      rotation-y={-0.06}
      onPointerDown={handlePointerDown}
      onPointerOver={handlePointerOver}
      onPointerOut={handlePointerOut}
    >
      {/* 封底 */}
      <RoundedBox
        args={[BOARD_W, BOARD_T, BOARD_D]}
        radius={BOARD_RADIUS}
        smoothness={4}
        position={[0, 0.0014, 0]}
        material={materials.board}
        castShadow
        receiveShadow
      />

      {/* 书页块 */}
      <mesh
        geometry={geometries.pages}
        material={materials.pageFaces}
        position={[0, PAGE_Y, 0]}
        castShadow
        receiveShadow
      />

      {/* 纸页不齐：书口 (+x) 两片 */}
      <mesh
        geometry={geometries.stripX}
        material={materials.sheetA}
        position={[pageRightX - 0.01 + 0.0003, 0.017, 0]}
      />
      <mesh
        geometry={geometries.stripX}
        material={materials.sheetB}
        position={[pageRightX - 0.01 + 0.0006, 0.034, 0]}
      />
      {/* 纸页不齐：下切口 (+z) 两片 */}
      <mesh
        geometry={geometries.stripZ}
        material={materials.sheetA}
        position={[0, 0.012, pageFrontZ - 0.01 + 0.0003]}
      />
      <mesh
        geometry={geometries.stripZ}
        material={materials.sheetB}
        position={[0, 0.039, pageFrontZ - 0.01 + 0.0006]}
      />

      {/* 封面 */}
      <RoundedBox
        args={[BOARD_W, BOARD_T, BOARD_D]}
        radius={BOARD_RADIUS}
        smoothness={4}
        position={[0, 0.0504, 0]}
        material={materials.board}
        castShadow
        receiveShadow
      />

      {/* 封面压印 */}
      <mesh
        geometry={geometries.coverPrint}
        material={materials.coverPrint}
        rotation-x={-Math.PI / 2}
        position={[0, 0.0519, 0]}
        receiveShadow
      />

      {/* 封面高光 */}
      <mesh
        geometry={geometries.coverPrint}
        material={materials.coverSheen}
        rotation-x={-Math.PI / 2}
        position={[0, 0.0521, 0]}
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

      {/* 书脊两侧凹槽 */}
      <mesh
        geometry={geometries.groove}
        material={materials.groove}
        position={[-0.296, coverTopY - 0.0006, 0]}
      />
      <mesh geometry={geometries.groove} material={materials.groove} position={[-0.296, 0.0006, 0]} />
    </group>
  )
}

export default BookModel

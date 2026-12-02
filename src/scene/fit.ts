import * as THREE from 'three'

/**
 * 让 halfW × halfD 的矩形在给定 fovY / aspect 下完整入画所需的相机距离。
 * d = max(halfD*m / tan(fovY/2), halfW*m / (tan(fovY/2)*aspect))，再按俯仰角 / cos(pitch) 修正。
 */
export function fitDistance(
  halfW: number,
  halfD: number,
  fovYDeg: number,
  aspect: number,
  margin = 1.09,
  pitchRad = 0,
): number {
  const t = Math.tan(THREE.MathUtils.degToRad(fovYDeg) / 2)
  const d = Math.max((halfD * margin) / t, (halfW * margin) / (t * aspect))
  return d / Math.max(0.2, Math.cos(pitchRad))
}

export type FitPose = { pos: [number, number, number]; look: [number, number, number]; fov: number }

export type FitBox = {
  /** 包围盒 x/z 范围（书本局部坐标，未旋转） */
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  maxY: number
  /** 书本组在世界中的偏移 */
  offset: [number, number, number]
  /** 需要同时满足的若干 yaw（含视差最坏情况） */
  yaws: number[]
}

const _cam = new THREE.PerspectiveCamera()
const _v = new THREE.Vector3()

/**
 * 由 fitDistance 求初值，再把包围盒 8 个角真实投影到 NDC，逐步加大距离，
 * 直到左右各留 ≥ sideMargin（视口宽度比例）、上下各留 ≥ vMargin。
 */
export function fitClosedPose(
  box: FitBox,
  aspect: number,
  fovY: number,
  pitchDeg: number,
  sideMargin = 0.07,
  vMargin = 0.1,
  lookShiftX = 0,
): FitPose {
  const pitch = THREE.MathUtils.degToRad(pitchDeg)
  const cx = (box.minX + box.maxX) / 2 + box.offset[0]
  const cz = (box.minZ + box.maxZ) / 2 + box.offset[2]
  const look = new THREE.Vector3(cx, box.maxY * 0.5, cz)
  const halfW = (box.maxX - box.minX) / 2
  const halfD = (box.maxZ - box.minZ) / 2
  // fitDistance 是保守上界（含 1/cos(pitch) 修正）；从其一半起步向外逐 1% 推，得到恰好满足余量的最近距离
  let d = 0.5 * fitDistance(halfW, halfD, fovY, aspect, 1.09, pitch)

  const xLimit = 1 - sideMargin * 2
  const yLimit = 1 - vMargin * 2
  const corners: THREE.Vector3[] = []
  for (const yaw of box.yaws) {
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    for (const x of [box.minX, box.maxX])
      for (const z of [box.minZ, box.maxZ])
        for (const y of [0, box.maxY]) {
          corners.push(new THREE.Vector3(x * c + z * s + box.offset[0], y + box.offset[1], -x * s + z * c + box.offset[2]))
        }
  }

  _cam.fov = fovY
  _cam.aspect = aspect
  _cam.near = 0.05
  _cam.far = 20
  _cam.updateProjectionMatrix()
  const place = (dist: number) => {
    _cam.position.set(look.x + lookShiftX, look.y + dist * Math.sin(pitch), look.z + dist * Math.cos(pitch))
    _cam.lookAt(look)
    _cam.updateMatrixWorld()
  }
  const fits = () =>
    corners.every((p) => {
      _v.copy(p).project(_cam)
      return Math.abs(_v.x) <= xLimit && Math.abs(_v.y) <= yLimit
    })

  for (let i = 0; i < 200; i++) {
    place(d)
    if (fits()) break
    d *= 1.01
  }
  return {
    pos: [_cam.position.x, _cam.position.y, _cam.position.z],
    look: [look.x, look.y, look.z],
    fov: fovY,
  }
}

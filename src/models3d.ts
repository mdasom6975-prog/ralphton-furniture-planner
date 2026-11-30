// 선택 6: 가구 종류별 간단한 3D 모델(기본 도형 조합).
// 로컬 좌표: 가로(width)는 x, 깊이(depth)는 z, 정면은 +z, 바닥은 y=0.
import * as THREE from 'three'
import type { CatalogItem, Fixture } from '../shared/types.ts'

type Mat = THREE.Material

function box(g: THREE.Group, mat: Mat, w: number, h: number, d: number, x = 0, y = h / 2, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 0.5), Math.max(h, 0.5), Math.max(d, 0.5)), mat)
  m.position.set(x, y, z)
  g.add(m)
  return m
}

function legs(g: THREE.Group, mat: Mat, w: number, d: number, h: number, t = 4) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, mat, t, h, t, sx * (w / 2 - t), h / 2, sz * (d / 2 - t))
}

function shade(color: THREE.Color, k: number) {
  return color.clone().multiplyScalar(k)
}

// 종류별 모델을 만든다. main은 가구 색 재질, 나머지는 같은 색을 조금 밝게·어둡게.
export function buildModel(c: CatalogItem, color: THREE.Color, emissive: THREE.Color | null): THREE.Group {
  const g = new THREE.Group()
  const mk = (col: THREE.Color) => {
    const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.75 })
    if (emissive) m.emissive = emissive
    return m
  }
  const main = mk(color)
  const dark = mk(shade(color, 0.7))
  const light = mk(shade(color, 1.25))
  const W = c.width
  const D = c.depth
  const H = Math.max(c.height, 1)
  switch (c.category) {
    case 'sofa': {
      const seat = H * 0.5
      box(g, main, W, seat, D)
      box(g, dark, W, H - seat, D * 0.25, 0, seat + (H - seat) / 2, -D / 2 + D * 0.125)
      for (const sx of [-1, 1]) box(g, dark, W * 0.08, H * 0.75, D, sx * (W / 2 - W * 0.04), (H * 0.75) / 2, 0)
      break
    }
    case 'bed': {
      box(g, dark, W, H * 0.35, D)
      box(g, mk(new THREE.Color('#f4f1ea')), W * 0.96, H * 0.25, D * 0.9, 0, H * 0.35 + H * 0.125, D * 0.04)
      box(g, main, W, H, D * 0.06, 0, H / 2, -D / 2 + D * 0.03)
      break
    }
    case 'crib': {
      box(g, light, W, H * 0.4, D, 0, H * 0.3)
      for (const sz of [-1, 1]) box(g, main, W, H, 3, 0, H / 2, sz * (D / 2 - 1.5))
      for (const sx of [-1, 1]) box(g, main, 3, H, D, sx * (W / 2 - 1.5), H / 2, 0)
      break
    }
    case 'desk':
    case 'table':
    case 'tv-stand': {
      if (c.category === 'tv-stand') {
        box(g, main, W, H, D)
        box(g, mk(new THREE.Color('#222')), W * 0.7, 70, 4, 0, H + 40, -D / 4)
      } else {
        box(g, main, W, 4, D, 0, H - 2)
        legs(g, dark, W, D, H - 4)
      }
      break
    }
    case 'chair': {
      const seat = Math.min(45, H * 0.55)
      box(g, main, W, 5, D, 0, seat)
      legs(g, dark, W, D, seat - 2.5, 3)
      box(g, main, W, H - seat, 4, 0, seat + (H - seat) / 2, -D / 2 + 2)
      break
    }
    case 'rug': {
      box(g, main, W, Math.max(H, 1), D)
      break
    }
    case 'plant': {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(W * 0.3, W * 0.22, H * 0.3, 16), mk(new THREE.Color('#a0522d')))
      pot.position.y = H * 0.15
      g.add(pot)
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(Math.min(W, D) * 0.5, 16, 12), main)
      leaf.position.y = H * 0.3 + (H * 0.7) / 2
      leaf.scale.y = (H * 0.7) / Math.min(W, D)
      g.add(leaf)
      break
    }
    case 'lamp': {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(W * 0.4, W * 0.45, 3, 16), dark)
      base.position.y = 1.5
      g.add(base)
      box(g, dark, 3, H * 0.8, 3, 0, H * 0.4)
      const s = new THREE.Mesh(new THREE.CylinderGeometry(W * 0.3, W * 0.5, H * 0.2, 16), mk(new THREE.Color('#fff4d6')))
      s.position.y = H * 0.9
      g.add(s)
      break
    }
    case 'wardrobe':
    case 'dresser':
    case 'fridge':
    case 'washer':
    case 'shelf':
    case 'changing-table': {
      box(g, main, W, H, D)
      // 정면 표시: 문짝 틈이나 서랍 선, 세탁기는 둥근 창
      if (c.category === 'washer') {
        const door = new THREE.Mesh(new THREE.CylinderGeometry(W * 0.3, W * 0.3, 2, 24), mk(new THREE.Color('#9fb8c8')))
        door.rotation.x = Math.PI / 2
        door.position.set(0, H * 0.45, D / 2 + 1)
        g.add(door)
      } else if (c.category === 'dresser' || c.category === 'changing-table') {
        for (let k = 1; k < 4; k++) box(g, dark, W * 0.95, 1, 1, 0, (H * k) / 4, D / 2 + 0.5)
      } else if (c.category === 'shelf') {
        for (let k = 1; k < 5; k++) box(g, dark, W * 0.95, 2, D * 0.9, 0, (H * k) / 5, 0.5)
      } else {
        box(g, dark, 1, H * 0.95, 1, 0, H / 2, D / 2 + 0.5)
      }
      break
    }
    default:
      box(g, main, W, H, D)
  }
  return g
}

// 붙박이 설비 3D 모델(흰색·회색). 로컬 좌표는 가구와 같다(정면 +z).
export function buildFixtureModel(fx: Fixture): THREE.Group {
  const g = new THREE.Group()
  const white = new THREE.MeshStandardMaterial({ color: '#f7f7f5', roughness: 0.4 })
  const grey = new THREE.MeshStandardMaterial({ color: '#c9ccd1', roughness: 0.5 })
  const dark = new THREE.MeshStandardMaterial({ color: '#3f3f46', roughness: 0.6 })
  const W = fx.width
  const D = fx.depth
  switch (fx.type) {
    case 'toilet': {
      const tank = Math.min(D * 0.3, 22)
      box(g, white, W, 75, tank, 0, 37.5, -D / 2 + tank / 2)
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(W * 0.42, W * 0.35, 40, 20), white)
      bowl.scale.z = (D - tank) / (W * 0.84)
      bowl.position.set(0, 20, -D / 2 + tank + (D - tank) / 2)
      g.add(bowl)
      break
    }
    case 'washbasin':
      box(g, grey, W * 0.3, 70, D * 0.3, 0, 35, -D / 4)
      box(g, white, W, 15, D, 0, 77.5)
      break
    case 'bathtub':
      box(g, white, W, 55, D)
      box(g, grey, W - 14, 2, D - 14, 0, 55)
      break
    case 'shower':
      box(g, grey, W, 5, D)
      for (const sx of [-1, 1]) box(g, new THREE.MeshStandardMaterial({ color: '#bfe3f5', transparent: true, opacity: 0.35 }), 2, 200, D, sx * (W / 2 - 1), 100, 0)
      break
    case 'counter':
      box(g, new THREE.MeshStandardMaterial({ color: '#8b6b53', roughness: 0.7 }), W, 86, D, 0, 43)
      box(g, grey, W, 4, D, 0, 88)
      break
    case 'kitchen-sink':
      box(g, grey, W, 90, D, 0, 45)
      box(g, new THREE.MeshStandardMaterial({ color: '#9aa7b4' }), W - 10, 2, D - 10, 0, 91)
      break
    case 'cooktop':
      box(g, grey, W, 90, D, 0, 45)
      box(g, dark, W - 4, 2, D - 4, 0, 91)
      break
  }
  return g
}

// 배치 회전(위에서 볼 때 시계 방향)을 three.js y축 회전으로. 0이면 정면 +z(도면 아래)
export function rotationToY(rotation: number): number {
  return (-rotation * Math.PI) / 180
}

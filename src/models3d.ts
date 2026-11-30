// 가구·설비 3D 모델(사용자 피드백 16:22 실사화). 기본 도형 + 둥근 상자 조합.
// 로컬 좌표: 가로(width)는 x, 깊이(depth)는 z, 정면은 +z, 바닥은 y=0.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { CatalogItem, Fixture } from '../shared/types.ts'
import { M } from './realism.ts'

type Mat = THREE.Material

// 둥근 모서리 상자. (x, y, z)는 상자 가운데.
function rbox(g: THREE.Group, mat: Mat, w: number, h: number, d: number, x = 0, y = h / 2, z = 0, r = 2) {
  const rad = Math.max(0.1, Math.min(r, w / 2 - 0.05, h / 2 - 0.05, d / 2 - 0.05))
  const m = new THREE.Mesh(new RoundedBoxGeometry(Math.max(w, 0.5), Math.max(h, 0.5), Math.max(d, 0.5), 3, rad), mat)
  m.position.set(x, y, z)
  g.add(m)
  return m
}

function box(g: THREE.Group, mat: Mat, w: number, h: number, d: number, x = 0, y = h / 2, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 0.3), Math.max(h, 0.3), Math.max(d, 0.3)), mat)
  m.position.set(x, y, z)
  g.add(m)
  return m
}

function cyl(g: THREE.Group, mat: Mat, rTop: number, rBot: number, h: number, x = 0, y = h / 2, z = 0, seg = 20) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat)
  m.position.set(x, y, z)
  g.add(m)
  return m
}

// 네 모서리 다리. inset은 가장자리에서 안쪽으로 들어간 거리.
function legs(g: THREE.Group, mat: Mat, w: number, d: number, h: number, t = 4, inset = 4, round = false) {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * (w / 2 - inset - t / 2)
      const z = sz * (d / 2 - inset - t / 2)
      if (round) cyl(g, mat, t / 2, t / 2.6, h, x, h / 2, z, 12)
      else box(g, mat, t, h, t, x, h / 2, z)
    }
  }
}

// 손잡이(세로 막대)
function handle(g: THREE.Group, x: number, y: number, z: number, len = 14, vertical = true) {
  const m = vertical ? box(g, M.metal(), 1.2, len, 1.6, x, y, z) : box(g, M.metal(), len, 1.2, 1.6, x, y, z)
  return m
}

const mix = (a: THREE.ColorRepresentation, b: THREE.ColorRepresentation, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t)

// 종류별 모델. 가구 색은 catalog 색을 바탕으로 쓴다.
export function buildModel(c: CatalogItem): THREE.Group {
  const g = new THREE.Group()
  const W = c.width
  const D = c.depth
  const H = Math.max(c.height, 1)
  const base = new THREE.Color(c.color)
  const darkWood = M.wood(mix(base, '#3b2a1e', 0.55))
  switch (c.category) {
    case 'sofa': {
      const fab = M.fabric(base)
      const fabDark = M.fabric(mix(base, '#000000', 0.15))
      const legH = 8
      legs(g, darkWood, W, D, legH, 4, 6, true)
      const arm = Math.min(W * 0.1, 22)
      rbox(g, fabDark, W, H * 0.25, D, 0, legH + (H * 0.25) / 2, 0, 3)
      const n = W >= 180 ? 3 : 2
      const cw = (W - arm * 2) / n
      const seatY = legH + H * 0.25
      for (let i = 0; i < n; i++) {
        const x = -W / 2 + arm + cw * (i + 0.5)
        rbox(g, fab, cw - 1.5, H * 0.16, D * 0.68, x, seatY + (H * 0.16) / 2, D * 0.13, 5)
        const back = rbox(g, fab, cw - 1.5, H * 0.45, D * 0.24, x, seatY + (H * 0.45) / 2 + 2, -D / 2 + D * 0.14, 6)
        back.rotation.x = -0.12
      }
      for (const sx of [-1, 1]) rbox(g, fab, arm, H * 0.62 - legH, D, sx * (W / 2 - arm / 2), legH + (H * 0.62 - legH) / 2, 0, 5)
      break
    }
    case 'bed': {
      const frame = M.wood(base)
      const legH = 8
      legs(g, darkWood, W, D, legH, 5, 3)
      rbox(g, frame, W, 22, D, 0, legH + 11, 0, 2)
      const mY = legH + 22
      rbox(g, M.fabric('#f5f3ef'), W - 6, 20, D - 8, 0, mY + 10, 2, 6)
      // 이불: 발 쪽 2/3를 덮는다
      rbox(g, M.fabric(mix(base, '#ffffff', 0.55)), W - 2, 6, D * 0.64, 0, mY + 21, D / 2 - D * 0.32 - 2, 3)
      const n = W >= 140 ? 2 : 1
      const pw = (W - 20) / n
      for (let i = 0; i < n; i++) rbox(g, M.fabric('#ffffff'), pw - 6, 11, 42, -W / 2 + 10 + pw * (i + 0.5), mY + 25, -D / 2 + 34, 5)
      rbox(g, frame, W, H, 7, 0, H / 2, -D / 2 + 3.5, 3)
      break
    }
    case 'crib': {
      const wood = M.wood(base)
      rbox(g, M.fabric('#f7f4ee'), W - 8, 10, D - 8, 0, H * 0.35, 0, 3)
      box(g, wood, W - 6, 3, D - 6, 0, H * 0.3, 0)
      for (const sz of [-1, 1]) {
        box(g, wood, W, 4, 4, 0, H - 2, sz * (D / 2 - 2))
        for (let x = -W / 2 + 6; x <= W / 2 - 6; x += 9) box(g, wood, 2, H * 0.65, 2, x, H * 0.35 + (H * 0.65) / 2, sz * (D / 2 - 2))
      }
      for (const sx of [-1, 1]) {
        box(g, wood, 5, H, 5, sx * (W / 2 - 2.5), H / 2, D / 2 - 2.5)
        box(g, wood, 5, H, 5, sx * (W / 2 - 2.5), H / 2, -D / 2 + 2.5)
        box(g, wood, 4, 4, D, sx * (W / 2 - 2), H - 2, 0)
        for (let z = -D / 2 + 8; z <= D / 2 - 8; z += 9) box(g, wood, 2, H * 0.65, 2, sx * (W / 2 - 2), H * 0.35 + (H * 0.65) / 2, z)
      }
      break
    }
    case 'wardrobe': {
      const body = M.wood(base)
      box(g, M.matte(mix(base, '#000000', 0.25)), W - 4, 6, D - 4, 0, 3, 0)
      rbox(g, body, W, H - 6, D, 0, 6 + (H - 6) / 2, 0, 1)
      const doors = W >= 90 ? 2 : 1
      for (let i = 1; i < doors; i++) box(g, M.matte(mix(base, '#000000', 0.35)), 0.6, H - 10, 0.6, -W / 2 + (W / doors) * i, 6 + (H - 6) / 2, D / 2 + 0.2)
      for (let i = 0; i < doors; i++) {
        const cx = -W / 2 + (W / doors) * (i + 0.5)
        handle(g, cx + (i % 2 === 0 ? 1 : -1) * (W / doors / 2 - 6), H * 0.5, D / 2 + 1, 24)
      }
      break
    }
    case 'dresser':
    case 'changing-table': {
      const body = M.wood(base)
      const legH = 6
      legs(g, darkWood, W, D, legH, 3, 2, true)
      const bodyH = c.category === 'changing-table' ? H * 0.72 - legH : H - legH
      rbox(g, body, W, bodyH, D, 0, legH + bodyH / 2, 0, 1)
      const rows = 3
      for (let i = 0; i < rows; i++) {
        const y = legH + (bodyH / rows) * (i + 0.5)
        rbox(g, M.wood(mix(base, '#ffffff', 0.08)), W - 4, bodyH / rows - 2.5, 1.5, 0, y, D / 2 + 0.4, 0.6)
        handle(g, 0, y, D / 2 + 1.6, 16, false)
      }
      if (c.category === 'changing-table') {
        rbox(g, M.fabric('#e7f0f4'), W - 4, 8, D - 4, 0, legH + bodyH + 4, 0, 3)
        for (const sx of [-1, 1]) box(g, body, 2, 10, D, sx * (W / 2 - 1), legH + bodyH + 5, 0)
        box(g, body, W, 10, 2, 0, legH + bodyH + 5, -D / 2 + 1)
      }
      break
    }
    case 'shelf': {
      const wood = M.wood(base)
      for (const sx of [-1, 1]) box(g, wood, 2, H, D, sx * (W / 2 - 1), H / 2, 0)
      box(g, wood, W, 2, D, 0, H - 1, 0)
      box(g, wood, W, 4, D, 0, 2, 0)
      box(g, M.wood(mix(base, '#000000', 0.2)), W - 4, H - 4, 1, 0, H / 2, -D / 2 + 0.5)
      const shelves = 5
      const colors = ['#8c3b2f', '#2f5d7c', '#c9a227', '#4e7d4a', '#6b4a7c', '#c46a3a', '#33475b']
      let k = 0
      for (let s = 0; s < shelves; s++) {
        const y0 = 4 + ((H - 6) / shelves) * s
        if (s > 0) box(g, wood, W - 4, 2, D - 2, 0, y0, 0)
        // 책
        let x = -W / 2 + 4
        while (x < W / 2 - 10) {
          const bw = 2.5 + ((k * 37) % 5)
          const bh = Math.min((H - 6) / shelves - 6, 18 + ((k * 13) % 9))
          box(g, M.matte(colors[k % colors.length], 0.8), bw, bh, D * 0.75, x + bw / 2, y0 + 1 + bh / 2, 0)
          x += bw + 0.6
          k++
          if (k % 7 === 0) x += 6
        }
      }
      break
    }
    case 'desk':
    case 'table': {
      const top = M.wood(base)
      rbox(g, top, W, 4, D, 0, H - 2, 0, 1)
      legs(g, darkWood, W, D, H - 4, 5, 4)
      if (c.category === 'desk') box(g, darkWood, W - 14, 10, 2, 0, H - 9, -D / 2 + 6)
      break
    }
    case 'chair': {
      const seatY = Math.min(45, H * 0.53)
      legs(g, darkWood, W, D, seatY - 2.5, 3, 3, true)
      rbox(g, M.fabric(base), W, 5, D, 0, seatY, 0, 2)
      const back = rbox(g, M.wood(base), W, H - seatY - 3, 3, 0, seatY + 2.5 + (H - seatY - 3) / 2, -D / 2 + 2, 1.5)
      back.rotation.x = -0.08
      break
    }
    case 'tv-stand': {
      const wood = M.wood(base)
      legs(g, darkWood, W, D, 6, 3, 4, true)
      rbox(g, wood, W, H - 6, D, 0, 6 + (H - 6) / 2, 0, 1)
      for (const sx of [-1, 1]) handle(g, sx * W * 0.25, 6 + (H - 6) / 2, D / 2 + 1, 18, false)
      box(g, M.matte(mix(base, '#000000', 0.35)), 0.6, H - 10, 0.6, 0, 6 + (H - 6) / 2, D / 2 + 0.2)
      // TV
      const tvW = Math.min(W * 0.75, 140)
      const tvH = tvW * 0.57
      box(g, M.matte('#222222', 0.4), 20, 2, 14, 0, H + 1, -D / 4)
      box(g, M.matte('#222222', 0.4), 4, 8, 3, 0, H + 6, -D / 4)
      rbox(g, M.matte('#111114', 0.2, 0.3), tvW, tvH, 3, 0, H + 10 + tvH / 2, -D / 4, 0.8)
      box(g, new THREE.MeshStandardMaterial({ color: '#0b0d12', roughness: 0.05, metalness: 0.5 }), tvW - 2, tvH - 2, 0.3, 0, H + 10 + tvH / 2, -D / 4 + 1.6)
      break
    }
    case 'fridge': {
      const body = M.matte(mix(base, '#ffffff', 0.2), 0.3, 0.35)
      rbox(g, body, W, H, D, 0, H / 2, 0, 2)
      box(g, M.matte('#8d9096', 0.4), 0.6, H - 6, 0.6, 0, H / 2 + 2, D / 2 + 0.2)
      for (const sx of [-1, 1]) handle(g, sx * 4, H * 0.62, D / 2 + 1.6, H * 0.35)
      box(g, M.matte('#555a60', 0.5), W - 4, 6, 1, 0, 3, D / 2 + 0.1)
      break
    }
    case 'washer': {
      const body = M.matte(mix(base, '#ffffff', 0.4), 0.35, 0.2)
      rbox(g, body, W, H, D, 0, H / 2, 0, 3)
      box(g, M.matte('#d9dcdf', 0.4), W - 6, 12, 1, 0, H - 9, D / 2 + 0.3)
      cyl(g, M.matte('#c9ccd1', 0.3, 0.6), W * 0.28, W * 0.28, 2, 0, H * 0.45, D / 2 + 1, 32).rotation.x = Math.PI / 2
      cyl(g, M.glass(), W * 0.22, W * 0.22, 2.5, 0, H * 0.45, D / 2 + 1.5, 32).rotation.x = Math.PI / 2
      break
    }
    case 'rug': {
      const m = box(g, M.rug(base), W, Math.max(H, 1), D)
      m.castShadow = false
      break
    }
    case 'plant': {
      const potH = H * 0.3
      cyl(g, M.matte('#b8653f', 0.8), W * 0.3, W * 0.22, potH, 0, potH / 2, 0, 24)
      cyl(g, M.matte('#3b2b20', 1), W * 0.28, W * 0.28, 1, 0, potH - 1, 0, 24)
      const leaf = M.matte(new THREE.Color(base).lerp(new THREE.Color('#2f6b35'), 0.5), 0.8)
      const r = Math.min(W, D) * 0.34
      const blobs = [[0, 0.55, 0, 1], [0.35, 0.42, 0.1, 0.75], [-0.3, 0.48, -0.15, 0.8], [0.05, 0.75, 0.2, 0.7], [-0.1, 0.85, -0.1, 0.6]]
      for (const [bx, by, bz, s] of blobs) {
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 1), leaf)
        m.position.set(bx * r * 1.4, potH + by * (H - potH), bz * r * 1.4)
        g.add(m)
      }
      box(g, M.matte('#4a3a2a', 1), 2, H * 0.4, 2, 0, potH + H * 0.2, 0)
      break
    }
    case 'lamp': {
      cyl(g, M.metal(), W * 0.4, W * 0.45, 2.5, 0, 1.25, 0, 24)
      cyl(g, M.metal(), 1.2, 1.2, H * 0.82, 0, H * 0.41, 0, 10)
      const shade = new THREE.MeshStandardMaterial({ color: '#fff3dc', emissive: '#ffd9a0', emissiveIntensity: 0.9, roughness: 0.9, side: THREE.DoubleSide })
      cyl(g, shade, W * 0.3, W * 0.48, H * 0.2, 0, H * 0.9, 0, 28).geometry = new THREE.CylinderGeometry(W * 0.3, W * 0.48, H * 0.2, 28, 1, true)
      break
    }
    case 'decor':
      buildDecor(g, c)
      break
    default:
      rbox(g, M.wood(base), W, H, D, 0, H / 2, 0, 2)
  }
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      if (c.category !== 'rug') o.castShadow = true
      o.receiveShadow = true
    }
  })
  return g
}

// 분위기 소품(사용자 피드백 16:37). 벽 소품은 정면(+z)을 향해 세워 그리고, 높이는 view3d가 정한다.
function buildDecor(g: THREE.Group, c: CatalogItem) {
  const W = c.width
  const D = c.depth
  const H = c.height
  const glow = (color: string, k = 1.2) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: k, roughness: 0.4 })
  switch (c.id) {
    case 'christmas-tree': {
      cyl(g, M.matte('#8b2b22', 0.7), W * 0.22, W * 0.25, 22, 0, 11, 0, 20)
      cyl(g, M.matte('#5a3b22', 1), 5, 5, 25, 0, 30, 0, 10)
      const green = M.matte('#2f6b3a', 0.85)
      const layers = 4
      for (let i = 0; i < layers; i++) {
        const r = (W / 2) * (1 - i * 0.2)
        const h = (H - 50) / layers + 18
        const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 18), green)
        cone.position.y = 40 + i * ((H - 60) / layers) + h / 2
        g.add(cone)
      }
      const colors = ['#e53935', '#fdd835', '#1e88e5', '#ffffff', '#ff7043']
      for (let k = 0; k < 26; k++) {
        const t = k / 26
        const y = 50 + t * (H - 70)
        const r = (W / 2) * (1 - t * 0.85) * 0.85
        const a = k * 2.4
        const ball = new THREE.Mesh(new THREE.SphereGeometry(2.6, 10, 8), glow(colors[k % colors.length], 0.6))
        ball.position.set(Math.cos(a) * r, y, Math.sin(a) * r)
        g.add(ball)
      }
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(7), glow('#ffd54f', 1.5))
      star.position.y = H - 4
      g.add(star)
      break
    }
    case 'gift-box': {
      rbox(g, M.matte(c.color, 0.6), W, H, D, 0, H / 2, 0, 1.5)
      box(g, M.matte('#f5d04c', 0.4, 0.3), W + 0.4, H + 0.4, 5, 0, H / 2, 0)
      box(g, M.matte('#f5d04c', 0.4, 0.3), 5, H + 0.4, D + 0.4, 0, H / 2, 0)
      const bow = new THREE.Mesh(new THREE.TorusGeometry(5, 1.5, 8, 16), M.matte('#f5d04c', 0.4, 0.3))
      bow.position.y = H + 3
      g.add(bow)
      break
    }
    case 'wreath': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(W * 0.36, W * 0.12, 12, 28), M.matte('#2e6b3b', 0.9))
      ring.position.set(0, H / 2, 0)
      g.add(ring)
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2
        const berry = new THREE.Mesh(new THREE.SphereGeometry(2, 8, 6), glow('#d32f2f', 0.3))
        berry.position.set(Math.cos(a) * W * 0.36, H / 2 + Math.sin(a) * W * 0.36, W * 0.1)
        g.add(berry)
      }
      box(g, M.matte('#c62828', 0.6), 12, 7, 3, 0, H / 2 - W * 0.36, W * 0.12)
      break
    }
    case 'string-lights': {
      const n = Math.max(6, Math.round(W / 14))
      for (let k = 0; k < n; k++) {
        const x = -W / 2 + (W * k) / (n - 1)
        const y = H - 6 - Math.sin((k / (n - 1)) * Math.PI) * (H - 12)
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), glow('#ffd27a', 2.2))
        bulb.position.set(x, y, 1)
        g.add(bulb)
      }
      break
    }
    case 'candle': {
      cyl(g, M.matte('#c9a227', 0.3, 0.8), W * 0.35, W * 0.4, 3, 0, 1.5, 0, 20)
      for (const x of [-W * 0.25, 0, W * 0.25]) {
        cyl(g, M.matte('#fbf4e6', 0.8), 2.2, 2.2, H * 0.6, x, 3 + H * 0.3, 0, 12)
        const flame = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), glow('#ffb74d', 2.5))
        flame.scale.y = 1.8
        flame.position.set(x, 3 + H * 0.6 + 3, 0)
        g.add(flame)
      }
      break
    }
    case 'palm': {
      cyl(g, M.matte('#d7c3a0', 0.8), W * 0.3, W * 0.25, 40, 0, 20, 0, 20)
      const trunk = cyl(g, M.matte('#7a5a3a', 1), 4, 6, H * 0.55, 0, 40 + H * 0.275, 0, 10)
      trunk.rotation.z = 0.06
      const leaf = M.matte('#3f8a4a', 0.8)
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2
        const frond = new THREE.Mesh(new THREE.ConeGeometry(7, W * 0.65, 4), leaf)
        frond.scale.z = 0.25
        frond.position.set(Math.cos(a) * W * 0.25, H * 0.85, Math.sin(a) * W * 0.25)
        frond.rotation.set(Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1)
        g.add(frond)
      }
      break
    }
    case 'monstera': {
      cyl(g, M.matte('#f2efe8', 0.6), W * 0.28, W * 0.22, 35, 0, 17.5, 0, 20)
      const leaf = M.matte('#2f7a3e', 0.7)
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2
        const blade = new THREE.Mesh(new THREE.CircleGeometry(W * 0.22, 14), leaf)
        blade.position.set(Math.cos(a) * W * 0.22, 35 + 25 + (k % 3) * 18, Math.sin(a) * W * 0.22)
        blade.rotation.set(-0.9, a, 0)
        ;(blade.material as THREE.Material).side = THREE.DoubleSide
        g.add(blade)
        box(g, leaf, 1.2, 30 + (k % 3) * 18, 1.2, Math.cos(a) * W * 0.11, 35 + 15 + (k % 3) * 9, Math.sin(a) * W * 0.11)
      }
      break
    }
    case 'rattan-basket':
      cyl(g, M.wood('#c49a5a'), W / 2, W / 2.3, H, 0, H / 2, 0, 24)
      cyl(g, M.wood('#a77d44'), W / 2 + 0.6, W / 2 + 0.6, 3, 0, H - 1.5, 0, 24)
      break
    case 'art-beach':
    case 'art-frame':
    case 'art-minimal': {
      box(g, M.matte(c.id === 'art-minimal' ? '#f3f1ec' : '#3b2b20', 0.5), W, H, D, 0, H / 2, 0)
      const canvas = document.createElement('canvas')
      canvas.width = 256
      canvas.height = Math.round(256 * (H / W))
      const x = canvas.getContext('2d')!
      if (c.id === 'art-beach') {
        const gr = x.createLinearGradient(0, 0, 0, canvas.height)
        gr.addColorStop(0, '#9ed8f0')
        gr.addColorStop(0.55, '#3f9fc6')
        gr.addColorStop(0.56, '#f0dcae')
        gr.addColorStop(1, '#e8cf98')
        x.fillStyle = gr
        x.fillRect(0, 0, 256, canvas.height)
        x.fillStyle = '#fff6c9'
        x.beginPath()
        x.arc(190, 40, 18, 0, Math.PI * 2)
        x.fill()
      } else if (c.id === 'art-frame') {
        x.fillStyle = '#e9e1d4'
        x.fillRect(0, 0, 256, canvas.height)
        const cols = ['#b5523b', '#2f4f6f', '#d9a441', '#6f7f5a']
        for (let k = 0; k < 7; k++) {
          x.fillStyle = cols[k % cols.length]
          x.globalAlpha = 0.75
          x.beginPath()
          x.arc(30 + k * 32, 40 + ((k * 53) % 100), 20 + ((k * 7) % 20), 0, Math.PI * 2)
          x.fill()
        }
      } else {
        x.fillStyle = '#fbfaf7'
        x.fillRect(0, 0, 256, canvas.height)
        x.strokeStyle = '#222'
        x.lineWidth = 4
        x.beginPath()
        x.moveTo(60, canvas.height * 0.7)
        x.bezierCurveTo(100, 40, 160, 260, 200, 60)
        x.stroke()
      }
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      box(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), W - 8, H - 8, 0.6, 0, H / 2, D / 2 + 0.1)
      break
    }
    case 'vase-flowers': {
      cyl(g, M.ceramic(), W * 0.22, W * 0.3, H * 0.45, 0, H * 0.225, 0, 18)
      const colors = ['#e88aa2', '#f6c344', '#ffffff', '#d9534f']
      for (let k = 0; k < 9; k++) {
        const a = k * 2.1
        const stem = box(g, M.matte('#4f7f3f', 0.8), 0.8, H * 0.4, 0.8, Math.cos(a) * 3, H * 0.62, Math.sin(a) * 3)
        stem.rotation.z = Math.cos(a) * 0.25
        const flower = new THREE.Mesh(new THREE.SphereGeometry(3.2, 10, 8), M.matte(colors[k % colors.length], 0.7))
        flower.position.set(Math.cos(a) * 7, H * 0.82 + (k % 3) * 3, Math.sin(a) * 7)
        g.add(flower)
      }
      break
    }
    case 'arc-lamp': {
      rbox(g, M.matte('#e9e6e0', 0.2), 32, 6, 32, 0, 3, -W * 0.3, 2)
      const arc = new THREE.Mesh(new THREE.TorusGeometry(H * 0.42, 1.3, 8, 40, Math.PI * 0.62), M.matte('#c9a227', 0.25, 0.9))
      arc.rotation.z = Math.PI * 0.19
      arc.position.set(H * 0.12, 6 + H * 0.38, -W * 0.3)
      g.add(arc)
      const shade = new THREE.Mesh(new THREE.SphereGeometry(16, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#c9a227', metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide }))
      shade.position.set(H * 0.42, H * 0.78, -W * 0.3)
      g.add(shade)
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(5, 10, 8), glow('#fff1cc', 2))
      bulb.position.set(H * 0.42, H * 0.76, -W * 0.3)
      g.add(bulb)
      break
    }
    case 'sculpture': {
      rbox(g, M.matte('#d9d4cc', 0.4), W * 0.7, 4, D * 0.7, 0, 2, 0, 1)
      const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(W * 0.22, 2.2, 64, 8, 2, 3), M.matte(c.color, 0.25, 0.7))
      knot.position.y = 4 + H * 0.45
      g.add(knot)
      break
    }
    default:
      rbox(g, M.matte(c.color), W, H, D, 0, H / 2, 0, 2)
  }
}

// 붙박이 설비: 도기(욕조·변기·세면대), 스테인리스(싱크), 상판
export function buildFixtureModel(fx: Fixture): THREE.Group {
  const g = new THREE.Group()
  const W = fx.width
  const D = fx.depth
  const cer = M.ceramic()
  switch (fx.type) {
    case 'toilet': {
      const tank = Math.min(D * 0.3, 22)
      rbox(g, cer, W * 0.9, 38, tank, 0, 40 + 19, -D / 2 + tank / 2, 3)
      const bowl = cyl(g, cer, W * 0.42, W * 0.3, 40, 0, 20, -D / 2 + tank + (D - tank) / 2, 28)
      bowl.scale.z = (D - tank) / (W * 0.84)
      const seat = cyl(g, M.ceramic(), W * 0.44, W * 0.44, 3, 0, 41.5, -D / 2 + tank + (D - tank) / 2, 28)
      seat.scale.z = (D - tank) / (W * 0.88)
      break
    }
    case 'washbasin': {
      cyl(g, cer, W * 0.12, W * 0.16, 66, 0, 33, -D * 0.15, 20)
      rbox(g, cer, W, 14, D, 0, 73, 0, 5)
      const sink = cyl(g, M.matte('#e6e9ec', 0.2), W * 0.32, W * 0.28, 1, 0, 80.2, D * 0.05, 28)
      sink.scale.z = (D * 0.6) / (W * 0.64)
      cyl(g, M.steel(), 1.5, 1.5, 14, 0, 87, -D / 2 + 6, 12)
      break
    }
    case 'bathtub': {
      rbox(g, cer, W, 55, D, 0, 27.5, 0, 4)
      rbox(g, M.matte('#e3e8ec', 0.15), W - 14, 2, D - 14, 0, 55.5, 0, 6)
      cyl(g, M.steel(), 1.5, 1.5, 12, -W / 2 + 8, 62, 0, 12)
      break
    }
    case 'shower': {
      box(g, cer, W, 6, D, 0, 3, 0)
      const glass = M.glass()
      box(g, glass, 1, 195, D, -W / 2 + 0.5, 103, 0)
      box(g, glass, W, 195, 1, 0, 103, D / 2 - 0.5)
      cyl(g, M.steel(), 1, 1, 190, W / 2 - 6, 95, -D / 2 + 6, 10)
      break
    }
    case 'counter':
      box(g, M.wood('#7d5a44'), W, 84, D - 4, 0, 42, -2)
      box(g, M.matte('#2b2b2b', 0.8), W, 8, D - 10, 0, 4, -3)
      rbox(g, M.matte('#e9e6e0', 0.25), W, 4, D, 0, 88, 0, 1)
      for (let x = -W / 2 + 30; x < W / 2; x += 60) handle(g, x, 76, D / 2 - 1.2, 16, false)
      break
    case 'kitchen-sink':
      // 상판 없이 따로 놓여도 떠 보이지 않게 아래 수납장을 함께 그린다
      box(g, M.wood('#7d5a44'), W, 88, D - 4, 0, 44, -2)
      rbox(g, M.steel(), W, 2, D, 0, 90.5, 0, 2)
      rbox(g, M.matte('#b7bcc2', 0.25, 0.8), W - 10, 1, D - 10, 0, 90.8, 0, 3)
      cyl(g, M.steel(), 1.5, 1.5, 26, 0, 103, -D / 2 + 5, 12)
      break
    case 'cooktop':
      box(g, M.wood('#7d5a44'), W, 88, D - 4, 0, 44, -2)
      rbox(g, new THREE.MeshStandardMaterial({ color: '#111114', roughness: 0.08, metalness: 0.4 }), W, 1.5, D, 0, 90.5, 0, 1)
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(Math.min(W, D) / 7, 0.6, 8, 32), M.matte('#6b6b70', 0.5))
        ring.rotation.x = Math.PI / 2
        ring.position.set((sx * W) / 4, 91.4, (sz * D) / 4)
        g.add(ring)
      }
      break
  }
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true
      o.receiveShadow = true
    }
  })
  return g
}

// 배치 회전(위에서 볼 때 시계 방향)을 three.js y축 회전으로. 0이면 정면 +z(도면 아래)
export function rotationToY(rotation: number): number {
  return (-rotation * Math.PI) / 180
}

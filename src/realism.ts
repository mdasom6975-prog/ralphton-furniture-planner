// 3D 실사화 재질(사용자 피드백 16:22). 그림 파일 없이 캔버스에 무늬를 그려 텍스처로 쓴다.
import * as THREE from 'three'

// 같은 무늬는 한 번만 만들어 재사용한다
const cache = new Map<string, THREE.Texture>()

// 0~1 사이 고정 난수(같은 무늬가 매번 같게 그려지도록)
function rng(seed: number) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}

function canvasTexture(key: string, size: number, draw: (g: CanvasRenderingContext2D, size: number) => void, repeatCm?: number) {
  const hit = cache.get(key)
  if (hit) return hit
  const c = document.createElement('canvas')
  c.width = c.height = size
  draw(c.getContext('2d')!, size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  // 바닥은 도면 좌표(cm)가 그대로 UV라, repeatCm마다 무늬 한 장이 깔리게 한다
  if (repeatCm) t.repeat.set(1 / repeatCm, 1 / repeatCm)
  cache.set(key, t)
  return t
}

// 나무 마루: 폭 15cm 판재가 엇갈려 깔린 모양 + 결
export function woodFloorTexture() {
  return canvasTexture('wood-floor', 1024, (g, n) => {
    const r = rng(7)
    const rows = 8 // 120cm / 15cm
    const h = n / rows
    // 바탕을 먼저 칠해 빈 곳(투명→검은 점)이 생기지 않게 한다
    g.fillStyle = 'rgb(196, 160, 112)'
    g.fillRect(0, 0, n, n)
    for (let i = 0; i < rows; i++) {
      // 판재는 왼쪽 밖에서 시작해 오른쪽 끝을 넘을 때까지 빈틈없이 잇는다
      for (let x = -r() * n * 0.75; x < n; x += n * 0.75) {
        const base = 150 + r() * 35
        g.fillStyle = `rgb(${base + 40}, ${base + 5}, ${base - 45})`
        g.fillRect(x, i * h, n * 0.75, h)
        // 나뭇결
        for (let s = 0; s < 18; s++) {
          g.strokeStyle = `rgba(90, 55, 25, ${0.05 + r() * 0.08})`
          g.lineWidth = 1 + r() * 2
          const y = i * h + r() * h
          g.beginPath()
          g.moveTo(x, y)
          g.bezierCurveTo(x + n * 0.25, y + (r() - 0.5) * 8, x + n * 0.5, y + (r() - 0.5) * 8, x + n * 0.75, y)
          g.stroke()
        }
        g.fillStyle = 'rgba(60, 35, 15, 0.55)'
        g.fillRect(x, i * h, 2, h)
      }
      g.fillStyle = 'rgba(60, 35, 15, 0.6)'
      g.fillRect(0, i * h, n, 2)
    }
  }, 120)
}

// 타일: 60cm 각 타일 + 줄눈
export function tileTexture() {
  return canvasTexture('tile', 512, (g, n) => {
    const r = rng(3)
    const k = 2
    const s = n / k
    g.fillStyle = '#b9b6ae'
    g.fillRect(0, 0, n, n)
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) {
        const v = 222 + r() * 12
        g.fillStyle = `rgb(${v}, ${v - 2}, ${v - 6})`
        g.fillRect(i * s + 3, j * s + 3, s - 6, s - 6)
        for (let d = 0; d < 400; d++) {
          g.fillStyle = `rgba(120,115,105,${r() * 0.08})`
          g.fillRect(i * s + r() * s, j * s + r() * s, 2, 2)
        }
      }
    }
  }, 120)
}

// 무광 벽지: 아주 옅은 잡티
export function wallTexture() {
  return canvasTexture('wall', 256, (g, n) => {
    const r = rng(11)
    g.fillStyle = '#f2efe9'
    g.fillRect(0, 0, n, n)
    for (let d = 0; d < 3000; d++) {
      g.fillStyle = `rgba(150,140,125,${r() * 0.05})`
      g.fillRect(r() * n, r() * n, 1.5, 1.5)
    }
  })
}

// 가구용 회색 무늬(재질 색으로 물들여 쓴다): 나뭇결, 천 결
export function grainTexture(kind: 'wood' | 'fabric') {
  return canvasTexture(`grain-${kind}`, 256, (g, n) => {
    const r = rng(kind === 'wood' ? 21 : 33)
    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, n, n)
    if (kind === 'wood') {
      for (let s = 0; s < 70; s++) {
        g.strokeStyle = `rgba(0,0,0,${0.03 + r() * 0.07})`
        g.lineWidth = 1 + r() * 2
        const y = r() * n
        g.beginPath()
        g.moveTo(0, y)
        g.bezierCurveTo(n * 0.3, y + (r() - 0.5) * 10, n * 0.6, y + (r() - 0.5) * 10, n, y)
        g.stroke()
      }
    } else {
      for (let y = 0; y < n; y += 2) {
        g.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.04})`
        g.fillRect(0, y, n, 1)
      }
      for (let x = 0; x < n; x += 2) {
        g.fillStyle = `rgba(0,0,0,${0.02 + r() * 0.03})`
        g.fillRect(x, 0, 1, n)
      }
    }
  })
}

// 러그 무늬: 테두리 두 줄 + 안쪽 마름모
export function rugTexture() {
  return canvasTexture('rug', 512, (g, n) => {
    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, n, n)
    g.strokeStyle = 'rgba(0,0,0,0.25)'
    g.lineWidth = 14
    g.strokeRect(24, 24, n - 48, n - 48)
    g.lineWidth = 4
    g.strokeRect(56, 56, n - 112, n - 112)
    g.fillStyle = 'rgba(0,0,0,0.12)'
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const cx = 120 + i * 90
        const cy = 120 + j * 90
        g.beginPath()
        g.moveTo(cx, cy - 26)
        g.lineTo(cx + 26, cy)
        g.lineTo(cx, cy + 26)
        g.lineTo(cx - 26, cy)
        g.closePath()
        g.fill()
      }
    }
  })
}

// --- 방별 마감 시안(사용자 피드백 16:37) ---

// 진한 월넛 마루: 마루 무늬를 어둡게
function walnutTexture() {
  return canvasTexture('walnut', 1024, (g, n) => {
    const r = rng(17)
    const rows = 8
    const h = n / rows
    g.fillStyle = 'rgb(96, 62, 40)'
    g.fillRect(0, 0, n, n)
    for (let i = 0; i < rows; i++) {
      for (let x = -r() * n * 0.75; x < n; x += n * 0.75) {
        const b = 70 + r() * 30
        g.fillStyle = `rgb(${b + 40}, ${b + 8}, ${b - 15})`
        g.fillRect(x, i * h, n * 0.75, h)
        for (let s = 0; s < 18; s++) {
          g.strokeStyle = `rgba(30, 15, 5, ${0.08 + r() * 0.1})`
          g.lineWidth = 1 + r() * 2
          const y = i * h + r() * h
          g.beginPath()
          g.moveTo(x, y)
          g.bezierCurveTo(x + n * 0.25, y + (r() - 0.5) * 8, x + n * 0.5, y + (r() - 0.5) * 8, x + n * 0.75, y)
          g.stroke()
        }
        g.fillStyle = 'rgba(20, 10, 5, 0.6)'
        g.fillRect(x, i * h, 2, h)
      }
      g.fillStyle = 'rgba(20, 10, 5, 0.6)'
      g.fillRect(0, i * h, n, 2)
    }
  }, 120)
}

// 헤링본: 45도로 엇갈린 짧은 판재
function herringboneTexture() {
  return canvasTexture('herringbone', 1024, (g, n) => {
    const r = rng(29)
    g.fillStyle = 'rgb(190, 150, 104)'
    g.fillRect(0, 0, n, n)
    const L = n / 4
    const W = L / 3
    g.lineWidth = 2
    for (let row = -2; row < 10; row++) {
      for (let col = -2; col < 10; col++) {
        const ox = col * L * 0.707 * 2
        const oy = row * W * 1.414 + (col % 2) * 0
        for (const dir of [1, -1]) {
          g.save()
          g.translate(ox + (dir === 1 ? 0 : L * 0.707), oy + row * 0)
          g.rotate((dir * Math.PI) / 4)
          const b = 160 + r() * 40
          g.fillStyle = `rgb(${b + 30}, ${b - 5}, ${b - 55})`
          g.fillRect(0, 0, L, W)
          g.strokeStyle = 'rgba(70, 40, 15, 0.45)'
          g.strokeRect(0, 0, L, W)
          g.restore()
        }
      }
    }
  }, 100)
}

// 베이지 장판: 은은한 종이결 + 넓은 판 이음
function jangpanTexture() {
  return canvasTexture('jangpan', 512, (g, n) => {
    const r = rng(41)
    g.fillStyle = '#e3cfa6'
    g.fillRect(0, 0, n, n)
    for (let d = 0; d < 6000; d++) {
      g.fillStyle = `rgba(150, 120, 70, ${r() * 0.06})`
      g.fillRect(r() * n, r() * n, 2, 1)
    }
    g.fillStyle = 'rgba(140, 110, 60, 0.18)'
    g.fillRect(0, n / 2, n, 2)
  }, 180)
}

// 대리석: 흰 바탕 + 회색 결
function marbleTexture() {
  return canvasTexture('marble', 1024, (g, n) => {
    const r = rng(53)
    g.fillStyle = '#f1eeea'
    g.fillRect(0, 0, n, n)
    for (let v = 0; v < 14; v++) {
      g.strokeStyle = `rgba(120, 118, 115, ${0.12 + r() * 0.2})`
      g.lineWidth = 1 + r() * 3
      let x = r() * n
      let y = 0
      g.beginPath()
      g.moveTo(x, y)
      while (y < n) {
        x += (r() - 0.45) * 60
        y += 30 + r() * 40
        g.lineTo(x, y)
      }
      g.stroke()
    }
    // 판 이음(120cm)
    g.fillStyle = 'rgba(160, 155, 150, 0.35)'
    g.fillRect(0, 0, n, 2)
    g.fillRect(0, 0, 2, n)
  }, 120)
}

// 줄무늬 벽지 / 우드 패널: 벽 길이마다 반복 횟수가 달라 벽 조각마다 복제해서 쓴다
function stripeTexture() {
  return canvasTexture('stripe', 256, (g, n) => {
    g.fillStyle = '#ece5d8'
    g.fillRect(0, 0, n, n)
    g.fillStyle = 'rgba(190, 170, 140, 0.35)'
    for (let x = 0; x < n; x += 64) g.fillRect(x, 0, 24, n)
  })
}

function woodPanelTexture() {
  return canvasTexture('wood-panel', 512, (g, n) => {
    const r = rng(61)
    for (let x = 0; x < n; x += n / 4) {
      const b = 130 + r() * 30
      g.fillStyle = `rgb(${b + 35}, ${b}, ${b - 40})`
      g.fillRect(x, 0, n / 4, n)
      for (let s = 0; s < 14; s++) {
        g.strokeStyle = `rgba(70, 40, 15, ${0.06 + r() * 0.08})`
        g.lineWidth = 1 + r()
        const xx = x + r() * (n / 4)
        g.beginPath()
        g.moveTo(xx, 0)
        g.bezierCurveTo(xx + 6, n * 0.3, xx - 6, n * 0.6, xx, n)
        g.stroke()
      }
      g.fillStyle = 'rgba(50, 30, 10, 0.5)'
      g.fillRect(x, 0, 2, n)
    }
  })
}

const PAINT: Record<string, string> = { white: '#ffffff', beige: '#efe1c8', gray: '#cfd0d2', sage: '#c7d3bc' }

// 바닥 마감 재질
export function floorMaterial(id: string): THREE.Material {
  switch (id) {
    case 'walnut':
      return new THREE.MeshStandardMaterial({ map: walnutTexture(), roughness: 0.5 })
    case 'herringbone':
      return new THREE.MeshStandardMaterial({ map: herringboneTexture(), roughness: 0.5 })
    case 'jangpan':
      return new THREE.MeshStandardMaterial({ map: jangpanTexture(), roughness: 0.4 })
    case 'tile-white':
      return new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.35 })
    case 'marble':
      return new THREE.MeshPhysicalMaterial({ map: marbleTexture(), roughness: 0.12, clearcoat: 0.6, clearcoatRoughness: 0.15 })
    default:
      return new THREE.MeshStandardMaterial({ map: woodFloorTexture(), roughness: 0.55 })
  }
}

// 벽 마감 재질. 길이(cm)·높이를 주면 무늬 반복을 벽 크기에 맞춘다.
export function wallMaterial(id: string, length = 100, height = 230): THREE.Material {
  if (id === 'stripe' || id === 'wood-panel') {
    const t = (id === 'stripe' ? stripeTexture() : woodPanelTexture()).clone()
    t.repeat.set(length / (id === 'stripe' ? 60 : 80), 1)
    t.needsUpdate = true
    return new THREE.MeshStandardMaterial({ map: t, roughness: id === 'stripe' ? 0.9 : 0.6 })
  }
  return new THREE.MeshStandardMaterial({ color: PAINT[id] ?? '#ffffff', map: wallTexture(), roughness: 0.95 })
}

// --- 재질 모음 ---
export const M = {
  wall: () => new THREE.MeshStandardMaterial({ color: '#ffffff', map: wallTexture(), roughness: 0.95 }),
  baseboard: () => new THREE.MeshStandardMaterial({ color: '#d8d2c6', roughness: 0.6 }),
  floor: (kind: 'wood' | 'tile') =>
    kind === 'wood'
      ? new THREE.MeshStandardMaterial({ map: woodFloorTexture(), roughness: 0.55, metalness: 0 })
      : new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.35, metalness: 0 }),
  frame: () => new THREE.MeshStandardMaterial({ color: '#f7f7f5', roughness: 0.4 }),
  glass: () => new THREE.MeshPhysicalMaterial({ color: '#d6ecf7', transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0, envMapIntensity: 1.2 }),
  door: () => new THREE.MeshStandardMaterial({ color: '#efe8dc', map: grainTexture('wood'), roughness: 0.6 }),
  metal: () => new THREE.MeshStandardMaterial({ color: '#c9ccd1', roughness: 0.25, metalness: 0.9 }),
  ceramic: () => new THREE.MeshPhysicalMaterial({ color: '#fbfbf9', roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.1 }),
  steel: () => new THREE.MeshStandardMaterial({ color: '#d4d7db', roughness: 0.2, metalness: 1 }),
  wood: (color: THREE.ColorRepresentation) => new THREE.MeshStandardMaterial({ color, map: grainTexture('wood'), roughness: 0.55 }),
  fabric: (color: THREE.ColorRepresentation) => new THREE.MeshStandardMaterial({ color, map: grainTexture('fabric'), roughness: 0.95 }),
  matte: (color: THREE.ColorRepresentation, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness }),
  rug: (color: THREE.ColorRepresentation) => new THREE.MeshStandardMaterial({ color, map: rugTexture(), roughness: 1 }),
}

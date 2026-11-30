// 전용면적 자동 계산(사용자 피드백 2026-11-30 16:11).
// 기준: 바깥벽 중심선으로 둘러싼 넓이 − 발코니(벽 중심선 기준). 5cm 격자로 잰다.
import type { LayoutItem, Plan, Point } from './types.ts'
import { PYEONG, pointInPolygon, scalePlan } from './geometry.ts'

export interface ExclusiveArea {
  /** 전용면적(㎡) = 전체 − 발코니 */
  exclusiveM2: number
  /** 바깥벽 중심선 안 전체 넓이(㎡) */
  totalM2: number
  /** 발코니 넓이(㎡, 벽 중심선 기준) */
  balconyM2: number
}

const isBalcony = (name: string) => name.includes('발코니')

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t))
}

function distToPolygon(p: Point, poly: Point[]): number {
  if (pointInPolygon(p, poly)) return 0
  let d = Infinity
  for (let i = 0; i < poly.length; i++) d = Math.min(d, distToSegment(p, poly[i], poly[(i + 1) % poly.length]))
  return d
}

export function exclusiveArea(plan: Plan, step = 5): ExclusiveArea {
  if (!plan.walls.length) return { exclusiveM2: 0, totalM2: 0, balconyM2: 0 }
  const pad = Math.max(...plan.walls.map((w) => w.thickness)) + step * 2
  const minX = Math.min(...plan.walls.flatMap((w) => [w.a.x, w.b.x])) - pad
  const minY = Math.min(...plan.walls.flatMap((w) => [w.a.y, w.b.y])) - pad
  const maxX = Math.max(...plan.walls.flatMap((w) => [w.a.x, w.b.x])) + pad
  const maxY = Math.max(...plan.walls.flatMap((w) => [w.a.y, w.b.y])) + pad
  const nx = Math.ceil((maxX - minX) / step)
  const ny = Math.ceil((maxY - minY) / step)
  const at = (i: number, j: number): Point => ({ x: minX + (i + 0.5) * step, y: minY + (j + 0.5) * step })
  const idx = (i: number, j: number) => j * nx + i

  // 1) 벽 띠(중심선 ± 두께/2) 칸 표시
  const wallOf: (number | null)[] = new Array(nx * ny).fill(null)
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = at(i, j)
      const k = plan.walls.findIndex((w) => distToSegment(p, w.a, w.b) <= w.thickness / 2)
      if (k >= 0) wallOf[idx(i, j)] = k
    }
  }
  // 2) 바깥에서 벽을 넘지 않고 닿는 칸 = 집 밖(문·창문은 벽 위에 있으므로 벽은 끊기지 않음)
  const outside = new Uint8Array(nx * ny)
  const stack: [number, number][] = [[0, 0]]
  outside[0] = 1
  while (stack.length) {
    const [i, j] = stack.pop()!
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di
      const b = j + dj
      if (a < 0 || b < 0 || a >= nx || b >= ny) continue
      const n = idx(a, b)
      if (outside[n] || wallOf[n] !== null) continue
      outside[n] = 1
      stack.push([a, b])
    }
  }
  const isOutsidePt = (p: Point) => {
    const i = Math.floor((p.x - minX) / step)
    const j = Math.floor((p.y - minY) / step)
    return i < 0 || j < 0 || i >= nx || j >= ny || outside[idx(i, j)] === 1
  }
  // 3) 바깥벽 띠 칸은 중심선 안쪽에 든 비율만큼만 센다(0~1). 칸이 중심선에 걸치면 일부만 들어가
  //    격자 오차 없이 넓이가 맞는다. 어느 쪽이 집 밖인지는 벽 양쪽으로 두께/2 넘어가 본다.
  const inside = (i: number, j: number): number => {
    const n = idx(i, j)
    if (outside[n]) return 0
    if (wallOf[n] === null) return 1
    const p = at(i, j)
    let weight = 1
    for (const w of plan.walls) {
      if (distToSegment(p, w.a, w.b) > w.thickness / 2) continue
      const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1
      const nrm = { x: -(w.b.y - w.a.y) / len, y: (w.b.x - w.a.x) / len }
      const off = w.thickness / 2 + step
      const outPlus = isOutsidePt({ x: p.x + nrm.x * off, y: p.y + nrm.y * off })
      const outMinus = isOutsidePt({ x: p.x - nrm.x * off, y: p.y - nrm.y * off })
      if (outPlus === outMinus) continue // 안쪽벽(양쪽 다 집 안) 또는 판단 불가
      // 중심선에서 집 안쪽으로 잰 거리(바깥쪽이면 음수)
      const signed = ((p.x - w.a.x) * nrm.x + (p.y - w.a.y) * nrm.y) * (outPlus ? -1 : 1)
      weight = Math.min(weight, Math.max(0, Math.min(1, 0.5 + signed / step)))
    }
    return weight
  }
  // 4) 집 안 칸을 가장 가까운 방에 나눠 주고, 발코니 몫을 센다(벽은 중심선에서 갈린다)
  let total = 0
  let balcony = 0
  const balconies = plan.rooms.filter((r) => isBalcony(r.name))
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const wgt = inside(i, j)
      if (!wgt) continue
      total += wgt
      if (!balconies.length) continue
      const p = at(i, j)
      let best = Infinity
      let bestIsBalcony = false
      for (const r of plan.rooms) {
        const d = distToPolygon(p, r.polygon)
        if (d < best) {
          best = d
          bestIsBalcony = isBalcony(r.name)
        }
      }
      if (bestIsBalcony) balcony += wgt
    }
  }
  const cell = (step * step) / 10000
  const totalM2 = +(total * cell).toFixed(2)
  const balconyM2 = +(balcony * cell).toFixed(2)
  return { totalM2, balconyM2, exclusiveM2: +(totalM2 - balconyM2).toFixed(2) }
}

export function formatExclusive(a: ExclusiveArea): string {
  const base = `전용면적 약 ${a.exclusiveM2.toFixed(1)}㎡ (${(a.exclusiveM2 / PYEONG).toFixed(1)}평)`
  return a.balconyM2 > 0 ? `${base} · 발코니 ${a.balconyM2.toFixed(1)}㎡ 제외` : base
}

// 전용면적이 target(㎡)이 되도록 도면 전체를 같은 비율로 늘리거나 줄인다. 가구 위치도 같이 옮긴다.
export function fitPlanToExclusive(plan: Plan, items: LayoutItem[], targetM2: number): { plan: Plan; items: LayoutItem[]; k: number } {
  if (!(targetM2 > 0) || !(exclusiveArea(plan).exclusiveM2 > 0)) return { plan, items, k: 1 }
  // 격자 측정 오차(약 ±0.3㎡)가 있어, 잰 값이 목표와 0.05㎡ 안이 될 때까지 몇 번 더 맞춘다
  let k = 1
  for (let n = 0; n < 4; n++) {
    const cur = exclusiveArea(scalePlan(plan, k)).exclusiveM2
    if (Math.abs(cur - targetM2) < 0.05) break
    k *= Math.sqrt(targetM2 / cur)
  }
  return { plan: scalePlan(plan, k), items: items.map((i) => ({ ...i, x: Math.round(i.x * k), y: Math.round(i.y * k) })), k }
}

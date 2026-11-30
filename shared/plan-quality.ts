// 변환 품질 검사와 다듬기(사용자 피드백 2026-11-30 15:10).
// 1) 방끼리 겹치는지 찾는다  2) 치수선 격자에 벽을 맞춘다  3) 방 꼭짓점을 가까운 벽 안쪽 면에 맞춘다.
import type { Plan, Point } from './types.ts'
import { pointInPolygon } from './geometry.ts'

export interface RoomOverlap {
  a: string
  b: string
  /** 겹친 넓이(㎡) */
  areaM2: number
}

function bbox(poly: Point[]) {
  return {
    minX: Math.min(...poly.map((p) => p.x)),
    maxX: Math.max(...poly.map((p) => p.x)),
    minY: Math.min(...poly.map((p) => p.y)),
    maxY: Math.max(...poly.map((p) => p.y)),
  }
}

// 방 두 개씩 겹친 넓이를 촘촘한 점 표본(step cm 간격)으로 잰다. minM2 이상만 돌려준다.
export function roomOverlaps(plan: Plan, minM2 = 0.3, step = 5): RoomOverlap[] {
  const out: RoomOverlap[] = []
  const rooms = plan.rooms.map((r) => ({ r, b: bbox(r.polygon) }))
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const A = rooms[i]
      const B = rooms[j]
      const minX = Math.max(A.b.minX, B.b.minX)
      const maxX = Math.min(A.b.maxX, B.b.maxX)
      const minY = Math.max(A.b.minY, B.b.minY)
      const maxY = Math.min(A.b.maxY, B.b.maxY)
      if (maxX - minX <= 0 || maxY - minY <= 0) continue
      let n = 0
      // 칸 가운데 점만 세서 맞닿은 경계는 겹침으로 치지 않는다
      for (let x = minX + step / 2; x < maxX; x += step) {
        for (let y = minY + step / 2; y < maxY; y += step) {
          const p = { x, y }
          if (pointInPolygon(p, A.r.polygon) && pointInPolygon(p, B.r.polygon)) n++
        }
      }
      const areaM2 = (n * step * step) / 10000
      if (areaM2 >= minM2) out.push({ a: A.r.name, b: B.r.name, areaM2: +areaM2.toFixed(2) })
    }
  }
  return out
}

function snapValue(v: number, targets: number[], tol: number): number {
  let best = v
  let d = tol
  for (const t of targets) {
    const e = Math.abs(t - v)
    if (e <= d) {
      d = e
      best = t
    }
  }
  return best
}

export interface Grid {
  x: number[]
  y: number[]
}

// 가로·세로 벽 끝점을 치수선 격자선(tol cm 이내)에 맞추고, 방 꼭짓점을 벽 안쪽 면(faceTol cm 이내)에 맞춘다.
export function snapPlan(plan: Plan, grid?: Grid | null, tol = 20, faceTol = 15): Plan {
  const gx = grid?.x?.filter((n) => Number.isFinite(n)) ?? []
  const gy = grid?.y?.filter((n) => Number.isFinite(n)) ?? []
  const walls = plan.walls.map((w) => {
    const vert = Math.abs(w.a.x - w.b.x) < 1
    const horiz = Math.abs(w.a.y - w.b.y) < 1
    let a = { ...w.a }
    let b = { ...w.b }
    if (vert) {
      const x = snapValue((a.x + b.x) / 2, gx, tol)
      a = { x, y: snapValue(a.y, gy, tol) }
      b = { x, y: snapValue(b.y, gy, tol) }
    } else if (horiz) {
      const y = snapValue((a.y + b.y) / 2, gy, tol)
      a = { x: snapValue(a.x, gx, tol), y }
      b = { x: snapValue(b.x, gx, tol), y }
    }
    return { ...w, a, b }
  })
  // 벽 안쪽 면 좌표: 세로 벽은 x ± 두께/2, 가로 벽은 y ± 두께/2
  const fx: number[] = []
  const fy: number[] = []
  for (const w of walls) {
    if (Math.abs(w.a.x - w.b.x) < 1) fx.push(w.a.x - w.thickness / 2, w.a.x + w.thickness / 2)
    if (Math.abs(w.a.y - w.b.y) < 1) fy.push(w.a.y - w.thickness / 2, w.a.y + w.thickness / 2)
  }
  const rooms = plan.rooms.map((r) => ({
    ...r,
    polygon: r.polygon.map((p) => ({ x: snapValue(p.x, fx, faceTol), y: snapValue(p.y, fy, faceTol) })),
  }))
  return { ...plan, walls, rooms }
}

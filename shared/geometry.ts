// 도면·가구 도형 계산. 단위는 cm, x는 오른쪽, y는 아래쪽.
import type { CatalogItem, LayoutItem, Opening, Plan, Point, Room, Wall } from './types.ts'

export const EPS = 1e-6
export const PYEONG = 3.3058

export interface Rect {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

// 다각형 넓이(cm²). 신발끈 공식.
export function polygonAreaCm2(poly: Point[]): number {
  let s = 0
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    s += p.x * q.y - q.x * p.y
  }
  return Math.abs(s) / 2
}

export function roomAreaM2(room: Room): number {
  return polygonAreaCm2(room.polygon) / 10000
}

export function toPyeong(m2: number): number {
  return m2 / PYEONG
}

// 화면 표기: "25.3㎡ · 7.6평"
export function formatArea(m2: number): string {
  return `${m2.toFixed(1)}㎡ · ${toPyeong(m2).toFixed(1)}평`
}

export function polygonCentroid(poly: Point[]): Point {
  let a = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    const f = p.x * q.y - q.x * p.y
    a += f
    cx += (p.x + q.x) * f
    cy += (p.y + q.y) * f
  }
  if (Math.abs(a) < EPS) {
    const n = poly.length || 1
    return { x: poly.reduce((s, p) => s + p.x, 0) / n, y: poly.reduce((s, p) => s + p.y, 0) / n }
  }
  return { x: cx / (3 * a), y: cy / (3 * a) }
}

// 가장 넓은 방의 가운데. 목록에서 클릭만 했을 때 가구를 놓는 자리다.
export function largestRoomCenter(plan: Plan): Point {
  let best: Room | null = null
  for (const r of plan.rooms) if (!best || roomAreaM2(r) > roomAreaM2(best)) best = r
  if (!best) return { x: 0, y: 0 }
  return polygonCentroid(best.polygon)
}

// 회전에 따른 바닥 직사각형 가로·세로.
export function footprintSize(cat: Pick<CatalogItem, 'width' | 'depth'>, rotation: number): { w: number; h: number } {
  return rotation === 90 || rotation === 270 ? { w: cat.depth, h: cat.width } : { w: cat.width, h: cat.depth }
}

export function footprintRect(item: Pick<LayoutItem, 'x' | 'y' | 'rotation'>, cat: Pick<CatalogItem, 'width' | 'depth'>): Rect {
  const { w, h } = footprintSize(cat, item.rotation)
  return { minX: item.x - w / 2, minY: item.y - h / 2, maxX: item.x + w / 2, maxY: item.y + h / 2 }
}

export function rectCorners(r: Rect): Point[] {
  return [
    { x: r.minX, y: r.minY },
    { x: r.maxX, y: r.minY },
    { x: r.maxX, y: r.maxY },
    { x: r.minX, y: r.maxY },
  ]
}

// 넓이가 0보다 큰 겹침만 겹침으로 본다(맞닿기만 하면 아님).
export function rectsOverlap(a: Rect, b: Rect): boolean {
  const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX)
  const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY)
  return ox > EPS && oy > EPS
}

// 회전에 따른 정면 방향. 0이면 아래(+y), 시계 방향으로 돈다.
export function frontDirection(rotation: number): Point {
  switch (rotation) {
    case 90:
      return { x: -1, y: 0 }
    case 180:
      return { x: 0, y: -1 }
    case 270:
      return { x: 1, y: 0 }
    default:
      return { x: 0, y: 1 }
  }
}

// 정면 변에 붙은 앞 공간 직사각형(깊이 depth cm).
export function frontZone(fp: Rect, rotation: number, depth: number): Rect {
  const d = frontDirection(rotation)
  if (d.y === 1) return { minX: fp.minX, maxX: fp.maxX, minY: fp.maxY, maxY: fp.maxY + depth }
  if (d.y === -1) return { minX: fp.minX, maxX: fp.maxX, minY: fp.minY - depth, maxY: fp.minY }
  if (d.x === 1) return { minX: fp.maxX, maxX: fp.maxX + depth, minY: fp.minY, maxY: fp.maxY }
  return { minX: fp.minX - depth, maxX: fp.minX, minY: fp.minY, maxY: fp.maxY }
}

function onSegment(p: Point, a: Point, b: Point): boolean {
  const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
  if (Math.abs(cross) > 1e-6) return false
  return (
    p.x >= Math.min(a.x, b.x) - EPS &&
    p.x <= Math.max(a.x, b.x) + EPS &&
    p.y >= Math.min(a.y, b.y) - EPS &&
    p.y <= Math.max(a.y, b.y) + EPS
  )
}

// 점이 다각형 안(경계 포함)에 있는지.
export function pointInPolygon(p: Point, poly: Point[]): boolean {
  for (let i = 0; i < poly.length; i++) if (onSegment(p, poly[i], poly[(i + 1) % poly.length])) return true
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

// 직사각형 전체가 다각형 안(경계 포함)에 들어가는지. 오목한 방도 꼭짓점 검사로 막는다.
export function rectInsidePolygon(r: Rect, poly: Point[]): boolean {
  if (!rectCorners(r).every((c) => pointInPolygon(c, poly))) return false
  return !poly.some((v) => v.x > r.minX + EPS && v.x < r.maxX - EPS && v.y > r.minY + EPS && v.y < r.maxY - EPS)
}

export function wallLength(w: Wall): number {
  return Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)
}

export function wallDir(w: Wall): Point {
  const len = wallLength(w) || 1
  return { x: (w.b.x - w.a.x) / len, y: (w.b.y - w.a.y) / len }
}

export function pointOnWall(w: Wall, t: number): Point {
  const d = wallDir(w)
  return { x: w.a.x + d.x * t, y: w.a.y + d.y * t }
}

// 벽에서 주어진 방(또는 아무 방) 쪽을 가리키는 법선을 찾는다.
export function normalToward(plan: Plan, w: Wall, t: number, roomId?: string): Point {
  const d = wallDir(w)
  const n1 = { x: -d.y, y: d.x }
  const n2 = { x: d.y, y: -d.x }
  const c = pointOnWall(w, t)
  const off = w.thickness / 2 + 2
  const rooms = roomId ? plan.rooms.filter((r) => r.id === roomId) : plan.rooms
  const hit = (n: Point) => rooms.some((r) => pointInPolygon({ x: c.x + n.x * off, y: c.y + n.y * off }, r.polygon))
  if (hit(n1)) return n1
  if (hit(n2)) return n2
  return n1
}

export interface DoorSwing {
  hinge: Point
  /** 경첩에서 개구부 반대쪽 끝을 향하는 단위 벡터 */
  along: Point
  /** 문이 열리는 방 쪽 단위 벡터 */
  into: Point
  radius: number
}

// 문이 열리는 사분원(경첩 중심, 반지름 = 문 폭).
export function doorSwing(plan: Plan, door: Opening & { type: 'door' }): DoorSwing | null {
  const wall = plan.walls.find((w) => w.id === door.wall)
  if (!wall) return null
  const d = wallDir(wall)
  const start = door.hinge === 'start'
  const hinge = pointOnWall(wall, start ? door.t - door.width / 2 : door.t + door.width / 2)
  const along = start ? d : { x: -d.x, y: -d.y }
  const into = normalToward(plan, wall, door.t, door.opensInto)
  return { hinge, along, into, radius: door.width }
}

// 사분원을 볼록 다각형으로 근사한다(호 위의 점 + 경첩).
export function swingPolygon(s: DoorSwing, segments = 48): Point[] {
  const pts: Point[] = [s.hinge]
  for (let i = 0; i <= segments; i++) {
    const a = ((Math.PI / 2) * i) / segments
    const c = Math.cos(a)
    const si = Math.sin(a)
    pts.push({
      x: s.hinge.x + s.radius * (s.along.x * c + s.into.x * si),
      y: s.hinge.y + s.radius * (s.along.y * c + s.into.y * si),
    })
  }
  return pts
}

// 볼록 다각형 두 개가 넓이 > 0으로 겹치는지(분리축 검사, 맞닿기는 겹침 아님).
export function convexOverlap(a: Point[], b: Point[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]
      const q = poly[(i + 1) % poly.length]
      const nx = -(q.y - p.y)
      const ny = q.x - p.x
      const len = Math.hypot(nx, ny)
      if (len < EPS) continue
      const proj = (pts: Point[]) => {
        let mn = Infinity
        let mx = -Infinity
        for (const v of pts) {
          const d = (v.x * nx + v.y * ny) / len
          if (d < mn) mn = d
          if (d > mx) mx = d
        }
        return [mn, mx]
      }
      const [amin, amax] = proj(a)
      const [bmin, bmax] = proj(b)
      if (Math.min(amax, bmax) - Math.max(amin, bmin) <= 1e-3) return false
    }
  }
  return true
}

// 창문 앞 구역: 창문 폭 × 벽 중심선에서 집 안쪽으로 depth cm.
export function windowZone(plan: Plan, win: Opening, depth = 60): Point[] | null {
  const wall = plan.walls.find((w) => w.id === win.wall)
  if (!wall) return null
  const d = wallDir(wall)
  const n = normalToward(plan, wall, win.t)
  const p1 = pointOnWall(wall, win.t - win.width / 2)
  const p2 = pointOnWall(wall, win.t + win.width / 2)
  void d
  return [p1, p2, { x: p2.x + n.x * depth, y: p2.y + n.y * depth }, { x: p1.x + n.x * depth, y: p1.y + n.y * depth }]
}

export function rectToPolygon(r: Rect): Point[] {
  return rectCorners(r)
}

// 도면 전체를 k배로 늘이거나 줄인다(좌표, 개구부 위치·폭, 벽 두께).
export function scalePlan(plan: Plan, k: number): Plan {
  const sp = (p: Point) => ({ x: p.x * k, y: p.y * k })
  return {
    ...plan,
    walls: plan.walls.map((w) => ({ ...w, a: sp(w.a), b: sp(w.b), thickness: w.thickness * k })),
    openings: plan.openings.map((o) => ({ ...o, t: o.t * k, width: o.width * k })),
    rooms: plan.rooms.map((r) => ({ ...r, polygon: r.polygon.map(sp) })),
    ...(plan.fixtures ? { fixtures: plan.fixtures.map((f) => ({ ...f, x: f.x * k, y: f.y * k, width: f.width * k, depth: f.depth * k })) } : {}),
  }
}

export function totalRoomAreaM2(plan: Plan): number {
  return plan.rooms.reduce((s, r) => s + roomAreaM2(r), 0)
}

// 입력한 전용면적에 방 면적 합이 맞도록 같은 비율로 보정한다.
export function scalePlanToArea(plan: Plan, targetM2: number): Plan {
  const cur = totalRoomAreaM2(plan)
  if (!(targetM2 > 0) || !(cur > 0)) return plan
  return scalePlan(plan, Math.sqrt(targetM2 / cur))
}

export function planBounds(plan: Plan): Rect {
  const r: Rect = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  const add = (p: Point, pad = 0) => {
    r.minX = Math.min(r.minX, p.x - pad)
    r.minY = Math.min(r.minY, p.y - pad)
    r.maxX = Math.max(r.maxX, p.x + pad)
    r.maxY = Math.max(r.maxY, p.y + pad)
  }
  for (const w of plan.walls) {
    add(w.a, w.thickness / 2)
    add(w.b, w.thickness / 2)
  }
  for (const room of plan.rooms) for (const p of room.polygon) add(p)
  if (!isFinite(r.minX)) return { minX: 0, minY: 0, maxX: 100, maxY: 100 }
  return r
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t))
}

// 도면 고치기: 점(cm)에서 tol 안의 가장 가까운 문·창문(벽 위 구간 + 문 여닫이 범위), 없으면 벽
export function nearestEditTarget(plan: Plan, p: Point, tol: number): { kind: 'wall' | 'opening'; id: string } | null {
  let best: { kind: 'wall' | 'opening'; id: string; d: number } | null = null
  for (const o of plan.openings) {
    const w = plan.walls.find((x) => x.id === o.wall)
    if (!w) continue
    let d = distToSegment(p, pointOnWall(w, o.t - o.width / 2), pointOnWall(w, o.t + o.width / 2)) - w.thickness / 2
    if (o.type === 'door') {
      const s = doorSwing(plan, o)
      if (s && convexOverlap(swingPolygon(s, 16), [p, { x: p.x + 0.01, y: p.y }, { x: p.x, y: p.y + 0.01 }])) d = 0
    }
    if (d <= tol && (!best || d < best.d)) best = { kind: 'opening', id: o.id, d }
  }
  if (best) return { kind: best.kind, id: best.id }
  for (const w of plan.walls) {
    const d = distToSegment(p, w.a, w.b) - w.thickness / 2
    if (d <= tol && (!best || d < best.d)) best = { kind: 'wall', id: w.id, d }
  }
  return best ? { kind: best.kind, id: best.id } : null
}

// 1인칭 걷기: 방 안이거나 문이 난 벽 틈이면 걸을 수 있다(벽·창문은 못 지나감)
export function canWalk(plan: Plan, p: Point): boolean {
  if (plan.rooms.some((r) => pointInPolygon(p, r.polygon))) return true
  for (const o of plan.openings) {
    if (o.type !== 'door') continue
    const w = plan.walls.find((x) => x.id === o.wall)
    if (!w) continue
    const d = wallDir(w)
    // 벽 좌표계로 바꿔 문 폭 × 벽 두께(+여유) 안인지 본다
    const rx = p.x - w.a.x
    const ry = p.y - w.a.y
    const along = rx * d.x + ry * d.y
    const across = -rx * d.y + ry * d.x
    if (Math.abs(along - o.t) <= o.width / 2 && Math.abs(across) <= w.thickness / 2 + 2) return true
  }
  return false
}

export interface ViewBox {
  x: number
  y: number
  w: number
  h: number
}

// 화면 좌표(px) → 도면 좌표(cm). SVG는 preserveAspectRatio="xMidYMid meet".
export function screenToPlan(vb: ViewBox, box: { left: number; top: number; width: number; height: number }, clientX: number, clientY: number): Point {
  const s = Math.min(box.width / vb.w, box.height / vb.h)
  const ox = (box.width - vb.w * s) / 2
  const oy = (box.height - vb.h * s) / 2
  return { x: vb.x + (clientX - box.left - ox) / s, y: vb.y + (clientY - box.top - oy) / s }
}

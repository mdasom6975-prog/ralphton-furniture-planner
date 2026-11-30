// 선택 5: 변환된 도면을 고친다(벽 길이, 문 위치). 가로·세로 벽만 다룬다.
import type { LayoutItem, Opening, Plan, Point } from './types.ts'
import { pointOnWall, wallDir, wallLength } from './geometry.ts'

export type EditResult = { ok: true; plan: Plan; items: LayoutItem[] } | { ok: false; error: string }

// 벽 길이를 바꾼다. 벽 가운데를 기준선으로 그보다 뒤(오른쪽·아래)에 있는 모든 점을 같은 만큼 민다.
// 그래서 연결된 벽·방·가구가 함께 움직이고 방 넓이가 그만큼 늘거나 준다.
export function setWallLength(plan: Plan, items: LayoutItem[], wallId: string, newLength: number): EditResult {
  const w = plan.walls.find((x) => x.id === wallId)
  if (!w) return { ok: false, error: '없는 벽입니다' }
  if (!(newLength > 0)) return { ok: false, error: '길이는 0보다 커야 합니다' }
  const horiz = Math.abs(w.a.y - w.b.y) < 1e-6
  const vert = Math.abs(w.a.x - w.b.x) < 1e-6
  if (!horiz && !vert) return { ok: false, error: '가로·세로 벽만 길이를 고칠 수 있습니다' }
  const delta = newLength - wallLength(w)
  // 문·창문이 벽 밖으로 나가지 않는지 먼저 본다
  const axis: 'x' | 'y' = horiz ? 'x' : 'y'
  const line = (w.a[axis] + w.b[axis]) / 2
  const shift = (p: Point): Point => (p[axis] > line + 1e-6 ? { ...p, [axis]: p[axis] + delta } : p)
  // 너무 줄여서 기준선을 넘어가는 점이 생기면 도면이 뒤집히므로 막는다
  const allPts = [...plan.walls.flatMap((x) => [x.a, x.b]), ...plan.rooms.flatMap((r) => r.polygon)]
  if (allPts.some((p) => p[axis] > line + 1e-6 && p[axis] + delta <= line + 1e-6)) {
    return { ok: false, error: '그만큼 줄이면 다른 벽과 겹칩니다' }
  }
  const walls = plan.walls.map((x) => ({ ...x, a: shift(x.a), b: shift(x.b) }))
  const openings: Opening[] = []
  for (const o of plan.openings) {
    const ow = plan.walls.find((x) => x.id === o.wall)
    const nw = walls.find((x) => x.id === o.wall)
    if (!ow || !nw) continue
    const c = shift(pointOnWall(ow, o.t))
    const t = Math.hypot(c.x - nw.a.x, c.y - nw.a.y)
    if (t - o.width / 2 < -1e-6 || t + o.width / 2 > wallLength(nw) + 1e-6) {
      return { ok: false, error: `문·창문(${o.id})이 벽 밖으로 나갑니다. 더 길게 하거나 문을 먼저 옮겨 주세요` }
    }
    openings.push({ ...o, t })
  }
  const rooms = plan.rooms.map((r) => ({ ...r, polygon: r.polygon.map(shift) }))
  const moved = items.map((i) => (i[axis] > line + 1e-6 ? { ...i, [axis]: i[axis] + delta } : i))
  // 설비도 가구처럼 기준선 뒤에 있으면 같이 민다
  const fixtures = plan.fixtures?.map((f) => (f[axis] > line + 1e-6 ? { ...f, [axis]: f[axis] + delta } : f))
  return { ok: true, plan: { ...plan, walls, openings, rooms, ...(fixtures ? { fixtures } : {}) }, items: moved }
}

// 문·창문을 벽을 따라 옮긴다(t = 벽 a 끝에서 중심까지 거리). 벽 밖으로는 못 나간다.
export function setOpeningPosition(plan: Plan, openingId: string, t: number): EditResult {
  const o = plan.openings.find((x) => x.id === openingId)
  if (!o) return { ok: false, error: '없는 문·창문입니다' }
  const w = plan.walls.find((x) => x.id === o.wall)!
  const len = wallLength(w)
  if (!Number.isFinite(t) || t - o.width / 2 < 0 || t + o.width / 2 > len) {
    return { ok: false, error: `위치는 ${Math.ceil(o.width / 2)} ~ ${Math.floor(len - o.width / 2)}cm 사이여야 합니다` }
  }
  return { ok: true, plan: { ...plan, openings: plan.openings.map((x) => (x.id === openingId ? { ...x, t } : x)) }, items: [] }
}

// 문 경첩을 반대쪽으로 바꾼다
export function flipHinge(plan: Plan, doorId: string): EditResult {
  const o = plan.openings.find((x) => x.id === doorId)
  if (!o || o.type !== 'door') return { ok: false, error: '없는 문입니다' }
  return {
    ok: true,
    plan: { ...plan, openings: plan.openings.map((x) => (x.id === doorId && x.type === 'door' ? { ...x, hinge: x.hinge === 'start' ? 'end' : 'start' } : x)) },
    items: [],
  }
}

export function wallAxisLabel(plan: Plan, wallId: string): string {
  const w = plan.walls.find((x) => x.id === wallId)
  if (!w) return ''
  const d = wallDir(w)
  return Math.abs(d.y) < 1e-6 ? '가로 벽' : Math.abs(d.x) < 1e-6 ? '세로 벽' : '기운 벽'
}

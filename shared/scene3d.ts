// 3D 장면에 놓을 상자들을 도면·배치에서 계산한다(three.js 없이 숫자만). 화면과 테스트가 같이 쓴다.
// 3D 좌표: x = 도면 x, z = 도면 y, y = 높이(cm).
import type { CatalogItem, LayoutItem, Plan } from './types.ts'
import { footprintRect, wallDir, wallLength } from './geometry.ts'

export const DOOR_HEIGHT = 210
export const SILL_HEIGHT = 90
export const WINDOW_TOP = 210

export interface WallPiece {
  wallId: string
  kind: 'wall' | 'glass'
  /** 상자 중심 */
  cx: number
  cy: number
  cz: number
  /** 벽 방향 길이, 높이, 두께 */
  length: number
  height: number
  thickness: number
  /** y축 회전(라디안) */
  angle: number
}

export interface WallInfo {
  id: string
  length: number
  thickness: number
  height: number
  pieces: WallPiece[]
}

// 벽 하나를 문·창문 자리에서 잘라 조각으로 나눈다. 문은 위쪽 인방만, 창문은 아래·위 벽과 유리.
export function buildWalls(plan: Plan): WallInfo[] {
  const H = plan.ceilingHeight
  return plan.walls.map((w) => {
    const len = wallLength(w)
    const d = wallDir(w)
    const angle = -Math.atan2(d.y, d.x)
    const piece = (from: number, to: number, y0: number, y1: number, kind: 'wall' | 'glass' = 'wall'): WallPiece => {
      const mid = (from + to) / 2
      return {
        wallId: w.id,
        kind,
        cx: w.a.x + d.x * mid,
        cz: w.a.y + d.y * mid,
        cy: (y0 + y1) / 2,
        length: to - from,
        height: y1 - y0,
        thickness: w.thickness,
        angle,
      }
    }
    const ops = plan.openings
      .filter((o) => o.wall === w.id)
      .map((o) => ({ o, s: Math.max(0, o.t - o.width / 2), e: Math.min(len, o.t + o.width / 2) }))
      .sort((p, q) => p.s - q.s)
    const pieces: WallPiece[] = []
    let cur = 0
    for (const { o, s, e } of ops) {
      if (s > cur) pieces.push(piece(cur, s, 0, H))
      const top = Math.min(DOOR_HEIGHT, H)
      if (o.type === 'door') {
        if (H > top) pieces.push(piece(s, e, top, H))
      } else {
        pieces.push(piece(s, e, 0, SILL_HEIGHT))
        pieces.push(piece(s, e, SILL_HEIGHT, Math.min(WINDOW_TOP, H), 'glass'))
        if (H > WINDOW_TOP) pieces.push(piece(s, e, WINDOW_TOP, H))
      }
      cur = Math.max(cur, e)
    }
    if (cur < len) pieces.push(piece(cur, len, 0, H))
    return { id: w.id, length: len, thickness: w.thickness, height: H, pieces }
  })
}

export interface FurnitureBox {
  id: string
  cx: number
  cz: number
  /** x 방향 폭, z 방향 깊이, 높이 */
  w: number
  d: number
  h: number
  color: string
  name: string
}

// 2D 바닥 직사각형과 같은 자리·같은 회전의 3D 상자
export function buildFurniture(items: LayoutItem[], lookup: (id: string) => CatalogItem | undefined): FurnitureBox[] {
  const out: FurnitureBox[] = []
  for (const it of items) {
    const c = lookup(it.catalogId)
    if (!c) continue
    const r = footprintRect(it, c)
    out.push({ id: it.id, cx: (r.minX + r.maxX) / 2, cz: (r.minY + r.maxY) / 2, w: r.maxX - r.minX, d: r.maxY - r.minY, h: c.height, color: c.color, name: c.name })
  }
  return out
}

// 필수 2·3: 2D 요소 개수, 화면→도면 좌표, 3D 벽과 가구 상자
import { describe, expect, it } from 'vitest'
import { buildFurniture, buildWalls } from '../shared/scene3d.ts'
import { canWalk, footprintRect, planBounds, screenToPlan, wallLength } from '../shared/geometry.ts'
import { planElementCounts } from '../src/view2d-model.ts'
import { catalog, examplePlan, lookupOf, mirroredPlan, sample, smallPlan } from './fixtures.ts'

describe('필수 2: 2D 도면 요소 개수', () => {
  it('예시: 벽 8, 문 5, 여닫이 5, 창문 5, 방 이름 5', () => {
    expect(planElementCounts(examplePlan())).toEqual({ wall: 8, door: 5, 'door-swing': 5, window: 5, 'room-label': 5 })
  })
  it('뒤집은 도면도 같은 개수', () => {
    expect(planElementCounts(mirroredPlan())).toEqual({ wall: 8, door: 5, 'door-swing': 5, window: 5, 'room-label': 5 })
  })
  it('작은 도면: 벽 4, 문 1, 창문 1, 방 이름 2', () => {
    expect(planElementCounts(smallPlan())).toEqual({ wall: 4, door: 1, 'door-swing': 1, window: 1, 'room-label': 2 })
  })
})

describe('확대해도 드래그 위치가 정확하다(화면 → cm)', () => {
  const box = { left: 100, top: 50, width: 800, height: 400 }
  it('여백 없이 꽉 찬 경우', () => {
    const p = screenToPlan({ x: 0, y: 0, w: 1100, h: 550 }, box, 100 + 400, 50 + 200)
    expect(p.x).toBeCloseTo(550)
    expect(p.y).toBeCloseTo(275)
  })
  it('확대(viewBox 축소)와 좌우 여백이 있는 경우', () => {
    // viewBox 200x200 → 400px 높이에 맞춰 2배, 가로 여백 200px
    const p = screenToPlan({ x: 300, y: 300, w: 200, h: 200 }, box, 100 + 200 + 100, 50 + 50)
    expect(p.x).toBeCloseTo(350)
    expect(p.y).toBeCloseTo(325)
  })
  it('도면 범위는 벽 두께까지 포함', () => {
    expect(planBounds(examplePlan())).toEqual({ minX: -10, minY: -10, maxX: 1110, maxY: 810 })
  })
})

describe('선택 6: 1인칭 걷기 가능한 자리', () => {
  it('방 안과 문 틈은 걸을 수 있고, 벽·창문·집 밖은 안 된다', () => {
    const p = examplePlan()
    expect(canWalk(p, { x: 570, y: 400 })).toBe(true) // 거실
    expect(canWalk(p, { x: 380, y: 330 })).toBe(true) // 작은방 1 문 틈(w-x380, t=330)
    expect(canWalk(p, { x: 380, y: 200 })).toBe(false) // 문 없는 벽
    expect(canWalk(p, { x: 530, y: 800 })).toBe(false) // 거실 창문
    expect(canWalk(p, { x: 1200, y: 400 })).toBe(false) // 집 밖
  })
})

describe('필수 3: 3D 벽', () => {
  it('예시 도면의 3D 벽은 8개이고 길이·두께·높이가 도면과 같다', () => {
    const plan = examplePlan()
    const walls = buildWalls(plan)
    expect(walls.length).toBe(8)
    walls.forEach((w, i) => {
      expect(w.length).toBeCloseTo(wallLength(plan.walls[i]))
      expect(w.thickness).toBe(plan.walls[i].thickness)
      expect(w.height).toBe(230)
      w.pieces.forEach((p) => expect(p.thickness).toBe(plan.walls[i].thickness))
    })
  })
  it('문·창문 자리는 바닥부터 막힌 조각이 없다(문은 뚫리고 창문은 유리)', () => {
    const plan = examplePlan()
    const walls = buildWalls(plan)
    for (const o of plan.openings) {
      const w = walls.find((x) => x.id === o.wall)!
      const pw = plan.walls.find((x) => x.id === o.wall)!
      // 개구부 중심 위치의 조각들
      const c = { x: pw.a.x + ((pw.b.x - pw.a.x) / wallLength(pw)) * o.t, z: pw.a.y + ((pw.b.y - pw.a.y) / wallLength(pw)) * o.t }
      const at = w.pieces.filter((p) => Math.abs(p.cx - c.x) < 1 && Math.abs(p.cz - c.z) < 1)
      if (o.type === 'door') expect(at.every((p) => p.cy - p.height / 2 >= 210 - 1e-6)).toBe(true)
      else expect(at.some((p) => p.kind === 'glass')).toBe(true)
    }
  })
  it('3D 가구 상자는 2D 바닥 직사각형과 같은 자리·크기다', () => {
    const cat = catalog()
    const items = sample('03').items
    const boxes = buildFurniture(items, lookupOf(cat))
    expect(boxes.length).toBe(items.length)
    for (const b of boxes) {
      const it = items.find((i) => i.id === b.id)!
      const r = footprintRect(it, cat.find((c) => c.id === it.catalogId)!)
      expect(b.cx).toBeCloseTo(it.x)
      expect(b.cz).toBeCloseTo(it.y)
      expect(b.w).toBeCloseTo(r.maxX - r.minX)
      expect(b.d).toBeCloseTo(r.maxY - r.minY)
    }
  })
})

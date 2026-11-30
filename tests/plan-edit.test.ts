// 선택 5: 2D에서 도면 고치기(벽 길이, 문 위치)
import { describe, expect, it } from 'vitest'
import { flipHinge, setOpeningPosition, setWallLength } from '../shared/plan-edit.ts'
import { nearestEditTarget, roomAreaM2, wallLength } from '../shared/geometry.ts'
import { checkLayout } from '../shared/rules.ts'
import { catalog, examplePlan, lookupOf, sample } from './fixtures.ts'

const area = (p: ReturnType<typeof examplePlan>, id: string) => +roomAreaM2(p.rooms.find((r) => r.id === id)!).toFixed(2)

describe('벽 길이 고치기', () => {
  it('작은방 사이 벽(380cm)을 400cm로 늘리면 작은방이 넓어지고 오른쪽이 함께 밀린다', () => {
    const p = examplePlan()
    const r = setWallLength(p, sample('01').items, 'w-rooms', 400)
    if (!r.ok) throw new Error(r.error)
    expect(wallLength(r.plan.walls.find((w) => w.id === 'w-rooms')!)).toBeCloseTo(400)
    expect(wallLength(r.plan.walls.find((w) => w.id === 'w-top')!)).toBeCloseTo(1120)
    // 작은방 1: 가로 364 → 384
    expect(area(r.plan, 'r-room1')).toBeCloseTo((384 * 404) / 10000, 2)
    // 거실은 넓이 그대로(통째로 이동)
    expect(area(r.plan, 'r-living')).toBe(area(p, 'r-living'))
    // 거실의 가구는 20cm 밀린다
    const before = sample('01').items.find((i) => i.x > 400)!
    expect(r.items.find((i) => i.id === before.id)!.x).toBe(before.x + 20)
  })
  it('문 자리는 벽을 따라 함께 움직이고, 문이 열리는 자리 규칙도 그대로 맞는다', () => {
    const p = examplePlan()
    const r = setWallLength(p, sample('02').items, 'w-rooms', 400)
    if (!r.ok) throw new Error(r.error)
    const res = checkLayout(r.plan, r.items, lookupOf(catalog()))
    // 모든 가구가 같이 움직였으므로 위반 개수는 그대로
    expect(res.violations.length).toBe(4)
  })
  it('문이 벽 밖으로 나갈 만큼 줄이면 막는다', () => {
    const r = setWallLength(examplePlan(), [], 'w-top', 600)
    expect(r.ok).toBe(false)
  })
})

describe('도면 고치기: 클릭한 자리에서 고칠 대상 찾기', () => {
  it('문 여닫이 범위 안을 누르면 그 문, 벽 근처면 벽, 멀면 없음', () => {
    const p = examplePlan()
    expect(nearestEditTarget(p, { x: 560, y: 60 }, 5)).toEqual({ kind: 'opening', id: 'd-entry' })
    expect(nearestEditTarget(p, { x: 200, y: 425 }, 5)).toEqual({ kind: 'wall', id: 'w-rooms' })
    expect(nearestEditTarget(p, { x: 200, y: 200 }, 5)).toBeNull()
  })
})

describe('문 위치 고치기', () => {
  it('벽 안에서는 옮겨지고, 벽 밖으로는 못 나간다', () => {
    const p = examplePlan()
    const ok = setOpeningPosition(p, 'd-entry', 500)
    expect(ok.ok && ok.plan.openings.find((o) => o.id === 'd-entry')!.t).toBe(500)
    expect(setOpeningPosition(p, 'd-entry', 20).ok).toBe(false)
    expect(setOpeningPosition(p, 'd-entry', 1090).ok).toBe(false)
  })
  it('문을 옮기면 막혔던 화분(sample-02 plant-1)의 R3 위반이 풀린다', () => {
    const p = examplePlan()
    const r = setOpeningPosition(p, 'd-entry', 700)
    if (!r.ok) throw new Error(r.error)
    const res = checkLayout(r.plan, sample('02').items, lookupOf(catalog()))
    expect(res.violations.some((v) => v.rule === 'R3' && v.items.includes('plant-1'))).toBe(false)
  })
  it('경첩 반대로', () => {
    const r = flipHinge(examplePlan(), 'd-master')
    expect(r.ok && r.plan.openings.find((o) => o.id === 'd-master')).toMatchObject({ hinge: 'start' })
  })
})

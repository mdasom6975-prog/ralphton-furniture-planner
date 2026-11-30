// 사용자 피드백 15:22: 평면도의 변기·세면대 등 붙박이 설비
import { describe, expect, it } from 'vitest'
import { validatePlan } from '../shared/validate.ts'
import { checkLayout } from '../shared/rules.ts'
import { scalePlan } from '../shared/geometry.ts'
import { setWallLength } from '../shared/plan-edit.ts'
import { planElementCounts, planParts } from '../src/view2d-model.ts'
import { catalog, lookupOf, smallPlan } from './fixtures.ts'
import type { Plan } from '../shared/types.ts'

// 작은 도면 침실(x 300~590)에 변기·세면대, 주방(x 10~300)에 상판·싱크·쿡탑
function withFixtures(): Plan {
  return {
    ...smallPlan(),
    fixtures: [
      { id: 't1', type: 'toilet', x: 500, y: 45, width: 40, depth: 70, rotation: 0 },
      { id: 'b1', type: 'washbasin', x: 420, y: 35, width: 50, depth: 45, rotation: 0 },
      { id: 'c1', type: 'counter', x: 150, y: 360, width: 240, depth: 60, rotation: 180 },
      { id: 's1', type: 'kitchen-sink', x: 100, y: 360, width: 60, depth: 45, rotation: 180 },
      { id: 'k1', type: 'cooktop', x: 200, y: 360, width: 60, depth: 50, rotation: 180 },
    ],
  }
}

describe('설비 형식', () => {
  it('맞는 설비는 남기고 틀린 항목(종류·크기 없음)은 버린다, 도면은 그대로', () => {
    const raw: any = { ...withFixtures(), fixtures: [...withFixtures().fixtures!, { type: 'spaceship', x: 1, y: 1, width: 1, depth: 1 }, { type: 'toilet', x: 1, y: 1 }] }
    const v = validatePlan(raw)
    expect(v.ok).toBe(true)
    expect(v.value!.fixtures!.map((f) => f.id)).toEqual(['t1', 'b1', 'c1', 's1', 'k1'])
  })
  it('예시처럼 fixtures가 없어도 된다', () => {
    const v = validatePlan(smallPlan())
    expect(v.ok).toBe(true)
    expect(v.value!.fixtures).toBeUndefined()
  })
})

describe('2D 설비 기호', () => {
  it('설비 5개가 그려지고 종류가 붙는다', () => {
    expect(planElementCounts(withFixtures()).fixture).toBe(5)
    const types = planParts(withFixtures()).filter((p) => p.kind === 'fixture').map((p) => p.svg.match(/data-type="([^"]+)"/)![1])
    expect(types).toEqual(['toilet', 'washbasin', 'counter', 'kitchen-sink', 'cooktop'])
  })
})

describe('설비와 겹치면 R1', () => {
  const lookup = lookupOf(catalog())
  it('변기 위에 의자를 두면 R1 설비와 겹침(변기)', () => {
    const res = checkLayout(withFixtures(), [{ id: 'c', catalogId: 'chair', x: 500, y: 60, rotation: 0 }], lookup)
    expect(res.violations.map((v) => v.text['c'])).toEqual(['R1 설비와 겹침(변기)'])
  })
  it('러그는 설비와 겹쳐도 위반 없음, 설비가 없는 곳은 위반 없음', () => {
    expect(checkLayout(withFixtures(), [{ id: 'r', catalogId: 'rug', x: 450, y: 120, rotation: 0 }], lookup).violations).toEqual([])
    expect(checkLayout(withFixtures(), [{ id: 'c', catalogId: 'chair', x: 450, y: 250, rotation: 0 }], lookup).violations).toEqual([])
  })
})

describe('축척·벽 길이 고치기 때 설비도 함께', () => {
  it('2배로 늘리면 설비 자리·크기도 2배', () => {
    const p = scalePlan(withFixtures(), 2)
    expect(p.fixtures![0]).toMatchObject({ x: 1000, y: 90, width: 80, depth: 140 })
  })
  it('위 벽을 600→650cm로 늘리면 기준선(300) 오른쪽 설비만 50cm 밀린다', () => {
    const r = setWallLength(withFixtures(), [], 'a', 650)
    if (!r.ok) throw new Error(r.error)
    expect(r.plan.fixtures!.map((f) => f.x)).toEqual([550, 470, 150, 100, 200])
  })
})

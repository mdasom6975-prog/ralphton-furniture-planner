// 사용자 피드백 16:11: 도면 기준 전용면적 자동 계산(벽 중심선, 발코니 제외)
import { describe, expect, it } from 'vitest'
import { exclusiveArea, fitPlanToExclusive, formatExclusive } from '../shared/area.ts'
import { scalePlan } from '../shared/geometry.ts'
import { examplePlan, mirroredPlan, smallPlan } from './fixtures.ts'

describe('전용면적 자동 계산', () => {
  it('예시 도면: 바깥벽 중심선 1100×800 = 88.0㎡', () => {
    const a = exclusiveArea(examplePlan())
    expect(Math.abs(a.exclusiveM2 - 88)).toBeLessThanOrEqual(0.3)
    expect(a.balconyM2).toBe(0)
  })
  it('작은 도면 600×400 = 24.0㎡, 뒤집은 도면도 88.0㎡', () => {
    expect(Math.abs(exclusiveArea(smallPlan()).exclusiveM2 - 24)).toBeLessThanOrEqual(0.3)
    expect(Math.abs(exclusiveArea(mirroredPlan()).exclusiveM2 - 88)).toBeLessThanOrEqual(0.3)
  })
  it('작은방 1을 발코니로 바꾸면 중심선 기준 380×420 = 15.96㎡를 뺀 72.0㎡', () => {
    const p = examplePlan()
    p.rooms.find((r) => r.id === 'r-room1')!.name = '발코니'
    const a = exclusiveArea(p)
    expect(Math.abs(a.balconyM2 - 15.96)).toBeLessThanOrEqual(0.3)
    expect(Math.abs(a.exclusiveM2 - 72.04)).toBeLessThanOrEqual(0.3)
    expect(formatExclusive(a)).toMatch(/^전용면적 약 72\.\d㎡ \(21\.\d평\) · 발코니 1[56]\.\d㎡ 제외$/)
  })
  it('도면을 0.5배로 줄이면 전용면적은 1/4', () => {
    expect(Math.abs(exclusiveArea(scalePlan(examplePlan(), 0.5)).exclusiveM2 - 22)).toBeLessThanOrEqual(0.3)
  })
})

describe('이 면적으로 크기 맞추기', () => {
  it('59.9㎡에 맞추면 계산값이 59.9가 되고 가구 위치도 같은 비율로 옮겨진다', () => {
    const r = fitPlanToExclusive(examplePlan(), [{ id: 'a', catalogId: 'chair', x: 500, y: 400, rotation: 0 }], 59.9)
    // 화면에 보이는 값(소수 첫째 자리)이 입력한 값과 같아야 한다
    expect(exclusiveArea(r.plan).exclusiveM2.toFixed(1)).toBe('59.9')
    expect(r.items[0].x).toBe(Math.round(500 * r.k))
    expect(r.k).toBeCloseTo(Math.sqrt(59.9 / 88), 2)
  })
})

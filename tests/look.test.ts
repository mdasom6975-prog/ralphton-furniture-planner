// 사용자 피드백 16:22: 3D 실사화의 바닥 재질·표시 판단
import { describe, expect, it } from 'vitest'
import { floorKind, marksFor } from '../shared/look.ts'
import { checkLayout } from '../shared/rules.ts'
import { catalog, examplePlan, lookupOf, sample } from './fixtures.ts'

describe('방 이름 → 바닥 재질', () => {
  it('욕실·화장실·현관·발코니·다용도실은 타일, 침실·거실·주방은 마루', () => {
    expect(['욕실', '공용 화장실', '현관', '발코니', '다용도실'].map(floorKind)).toEqual(['tile', 'tile', 'tile', 'tile', 'tile'])
    expect(['침실', '안방', '작은방 1', '거실·주방', '주방 및 식당'].map(floorKind)).toEqual(['wood', 'wood', 'wood', 'wood', 'wood'])
  })
})

describe('3D 표시 종류', () => {
  const check = checkLayout(examplePlan(), sample('02').items, lookupOf(catalog()))
  it('위반 가구는 빨강, 선택까지 하면 파랑도 함께', () => {
    expect(marksFor('desk-1', check, null)).toEqual(['violation'])
    expect(marksFor('desk-1', check, 'desk-1')).toEqual(['violation', 'selected'])
  })
  it('경고만 있으면 노랑, 아무것도 없으면 표시 없음', () => {
    const warnOnly = check.warnings.map((w) => w.item).find((id) => !check.violations.some((v) => v.items.includes(id)))!
    expect(marksFor(warnOnly, check, null)).toEqual(['warning'])
    const clean = sample('02').items.map((i) => i.id).find((id) => !check.violations.some((v) => v.items.includes(id)) && !check.warnings.some((w) => w.item === id))!
    expect(marksFor(clean, check, null)).toEqual([])
  })
})

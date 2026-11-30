// 필수 5: samples/ 배치 3개의 위반이 answers.json과 같은지, 다른 도면에서도 맞는지
import { describe, expect, it } from 'vitest'
import { checkLayout, OPTIONAL_RULES, REQUIRED_RULES } from '../shared/rules.ts'
import { answers, catalog, examplePlan, lookupOf, mirroredItems, mirroredPlan, normViolations, sample, smallPlan } from './fixtures.ts'

const cat = catalog()
const lookup = lookupOf(cat)
const ans = answers()

describe('필수 5: samples 위반 개수와 가구가 answers.json과 같다', () => {
  for (const n of ['01', '02', '03']) {
    it(`sample-${n} 필수 규칙(R1~R3)`, () => {
      const res = checkLayout(examplePlan(), sample(n).items, lookup, { rules: REQUIRED_RULES })
      const expected = ans[`sample-${n}.json`].violations.filter((v: any) => REQUIRED_RULES.includes(v.rule))
      expect(res.violations.length).toBe(ans[`sample-${n}.json`].required)
      expect(normViolations(res.violations)).toEqual(normViolations(expected))
    })
  }
})

describe('선택 규칙(R4, R5)도 answers.json과 같다', () => {
  for (const n of ['01', '02', '03']) {
    it(`sample-${n} 선택 규칙`, () => {
      const res = checkLayout(examplePlan(), sample(n).items, lookup, { rules: OPTIONAL_RULES })
      const expected = ans[`sample-${n}.json`].violations.filter((v: any) => OPTIONAL_RULES.includes(v.rule))
      expect(res.violations.length).toBe(ans[`sample-${n}.json`].optional)
      expect(normViolations(res.violations)).toEqual(normViolations(expected))
    })
  }
})

describe('하드코딩 막기: 뒤집은 도면에서도 위반 개수가 같다', () => {
  for (const n of ['01', '02', '03']) {
    it(`뒤집은 sample-${n}`, () => {
      const all = [...REQUIRED_RULES, ...OPTIONAL_RULES]
      const orig = checkLayout(examplePlan(), sample(n).items, lookup, { rules: all })
      const mir = checkLayout(mirroredPlan(), mirroredItems(sample(n).items), lookup, { rules: all })
      expect(normViolations(mir.violations)).toEqual(normViolations(orig.violations))
    })
  }
})

describe('작은 도면', () => {
  it('방 밖에 둔 가구 하나는 R2 위반 1개', () => {
    const res = checkLayout(smallPlan(), [{ id: 'x', catalogId: 'chair', x: 700, y: 100, rotation: 0 }], lookup)
    expect(normViolations(res.violations)).toEqual(['R2:x'])
  })
  it('방 안에 둔 가구는 위반 없음', () => {
    const res = checkLayout(smallPlan(), [{ id: 'x', catalogId: 'chair', x: 450, y: 200, rotation: 0 }], lookup)
    expect(res.violations).toEqual([])
  })
  it('두 방에 걸친 가구는 R2', () => {
    const res = checkLayout(smallPlan(), [{ id: 'x', catalogId: 'desk', x: 300, y: 200, rotation: 0 }], lookup)
    expect(normViolations(res.violations)).toEqual(['R2:x'])
  })
})

describe('W1 창문 가림 경고', () => {
  it('창문 앞 높은 가구는 경고, 위반에는 안 셈', () => {
    // 작은 도면 아래 벽(y=400) 창문 앞
    const res = checkLayout(smallPlan(), [{ id: 'w', catalogId: 'bookshelf', x: 340, y: 370, rotation: 0 }], lookup)
    expect(res.warnings.filter((w) => w.rule === 'W1').map((w) => w.item)).toEqual(['w'])
    expect(res.violations).toEqual([])
  })
  it('러그 같은 낮은 가구는 경고 없음', () => {
    const res = checkLayout(smallPlan(), [{ id: 'r', catalogId: 'rug', x: 450, y: 300, rotation: 0 }], lookup)
    expect(res.warnings).toEqual([])
  })
  it('예시 sample-01에는 answers 위반이 없고 경고는 따로 계산된다', () => {
    const res = checkLayout(examplePlan(), sample('01').items, lookup)
    expect(res.violations).toEqual([])
    expect(Array.isArray(res.warnings)).toBe(true)
  })
})

describe('W2 통로 폭 경고(선택 기능 2)', () => {
  const w2 = (items: any[]) => checkLayout(smallPlan(), items, lookup).warnings.filter((w) => w.rule === 'W2').map((w) => w.text)
  it('가구 사이 틈 40cm는 경고, 양쪽 가구 모두', () => {
    // 침실(x 300~590) 가운데에 의자 두 개, 가로 틈 40cm
    const items = [
      { id: 'a', catalogId: 'chair', x: 400, y: 200, rotation: 0 },
      { id: 'b', catalogId: 'chair', x: 490, y: 200, rotation: 0 },
    ]
    expect(w2(items)).toEqual(['W2 통로가 좁음(40cm)', 'W2 통로가 좁음(40cm)'])
  })
  it('벽에 딱 붙인 가구(틈 0)와 60cm 이상 떨어진 가구는 경고 없음', () => {
    expect(w2([{ id: 'a', catalogId: 'chair', x: 325, y: 200, rotation: 0 }])).toEqual([])
    expect(w2([{ id: 'a', catalogId: 'chair', x: 445, y: 200, rotation: 0 }])).toEqual([])
  })
  it('벽과 틈 30cm는 경고', () => {
    expect(w2([{ id: 'a', catalogId: 'chair', x: 355, y: 200, rotation: 0 }])).toEqual(['W2 통로가 좁음(30cm)'])
  })
  it('위반 개수(answers.json 비교)에는 영향이 없다', () => {
    const res = checkLayout(examplePlan(), sample('02').items, lookup)
    expect(res.violations.length).toBe(4)
  })
})

describe('툴팁 문구', () => {
  it('R1은 상대 가구 이름, R3는 문이 열리는 방 이름을 적는다', () => {
    const res = checkLayout(examplePlan(), sample('02').items, lookup)
    const r1 = res.violations.find((v) => v.rule === 'R1')!
    expect(r1.text['chair-1']).toBe('R1 가구끼리 겹침(책상과)')
    const r3 = res.violations.find((v) => v.rule === 'R3')!
    expect(r3.text['plant-1']).toBe('R3 문 여닫이 자리(거실·주방 문)')
  })
})

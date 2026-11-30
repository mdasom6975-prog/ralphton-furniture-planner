// 변환 품질(사용자 피드백 15:10): 방 겹침 검사, 격자·벽 면 맞추기, 겹치면 한 번 다시 받기
import { describe, expect, it } from 'vitest'
import { roomOverlaps, snapPlan } from '../shared/plan-quality.ts'
import { convertFloorplan } from '../server/claude.ts'
import { examplePlan, mirroredPlan, smallPlan } from './fixtures.ts'

describe('방 겹침 검사', () => {
  it('예시·뒤집은·작은 도면은 겹침 0', () => {
    expect(roomOverlaps(examplePlan())).toEqual([])
    expect(roomOverlaps(mirroredPlan())).toEqual([])
    expect(roomOverlaps(smallPlan())).toEqual([])
  })
  it('거실을 작은방 1 쪽으로 100cm 늘리면 겹침을 찾는다', () => {
    const p = examplePlan()
    const living = p.rooms.find((r) => r.id === 'r-living')!
    living.polygon = living.polygon.map((q) => (q.x < 400 ? { ...q, x: q.x - 100 } : q))
    const o = roomOverlaps(p)
    expect(o.map((x) => [x.a, x.b].sort().join('+')).sort()).toEqual(['거실·주방+작은방 1', '거실·주방+작은방 2'])
    // 작은방 1과는 88cm(374-286) × 404cm ≈ 3.56㎡ (5cm 표본이라 ±0.15㎡)
    expect(Math.abs(o.find((x) => x.a === '작은방 1' || x.b === '작은방 1')!.areaM2 - 3.56)).toBeLessThan(0.15)
  })
})

describe('격자·벽 면 맞추기', () => {
  it('어긋난 벽은 치수선 격자에, 방 꼭짓점은 벽 안쪽 면에 맞춘다', () => {
    const p = examplePlan()
    // 벽과 방을 조금씩 흐트러뜨린다
    const messy = {
      ...p,
      walls: p.walls.map((w) => ({ ...w, a: { x: w.a.x + 7, y: w.a.y - 6 }, b: { x: w.b.x + 7, y: w.b.y - 6 } })),
      rooms: p.rooms.map((r) => ({ ...r, polygon: r.polygon.map((q) => ({ x: q.x + 4, y: q.y - 4 })) })),
    }
    const fixed = snapPlan(messy, { x: [0, 380, 760, 1100], y: [0, 260, 420, 800] })
    expect(fixed.walls).toEqual(p.walls)
    expect(fixed.rooms).toEqual(p.rooms)
  })
  it('격자가 없어도 방 꼭짓점은 벽 면에 맞춘다', () => {
    const p = examplePlan()
    const messy = { ...p, rooms: p.rooms.map((r) => ({ ...r, polygon: r.polygon.map((q) => ({ x: q.x + 5, y: q.y + 5 })) })) }
    expect(snapPlan(messy).rooms).toEqual(p.rooms)
  })
})

function seqQuery(answers: string[], seen: any[]) {
  let k = 0
  return ((params: any) => {
    seen.push(params)
    const a = answers[Math.min(k++, answers.length - 1)]
    return (async function* () {
      yield { type: 'result', subtype: 'success', result: a }
    })()
  }) as any
}

describe('겹치면 Claude에게 한 번 다시 받는다(가짜 SDK)', () => {
  const overlapping = () => {
    const p = examplePlan()
    const living = p.rooms.find((r) => r.id === 'r-living')!
    living.polygon = living.polygon.map((q) => (q.x < 400 ? { ...q, x: q.x - 100 } : q))
    return p
  }
  it('두 번째 답이 겹치지 않으면 그것을 쓴다', async () => {
    const seen: any[] = []
    const plan = await convertFloorplan({ data: 'aGk=', mediaType: 'image/png' }, undefined, seqQuery([JSON.stringify(overlapping()), JSON.stringify(examplePlan())], seen))
    expect(seen.length).toBe(2)
    expect(roomOverlaps(plan)).toEqual([])
  })
  it('두 번째도 겹치면 형식 오류(bad-format)', async () => {
    const seen: any[] = []
    await expect(
      convertFloorplan({ data: 'aGk=', mediaType: 'image/png' }, undefined, seqQuery([JSON.stringify(overlapping())], seen)),
    ).rejects.toMatchObject({ code: 'bad-format' })
    expect(seen.length).toBe(2)
  })
  it('겹치지 않으면 한 번만 부른다', async () => {
    const seen: any[] = []
    await convertFloorplan({ data: 'aGk=', mediaType: 'image/png' }, undefined, seqQuery([JSON.stringify(examplePlan())], seen))
    expect(seen.length).toBe(1)
  })
})

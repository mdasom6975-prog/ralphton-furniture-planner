// 사용자 피드백 16:37: 방별 마감 시안, 분위기 연출, 소품
import { describe, expect, it } from 'vitest'
import { FLOORS, MOODS, WALLS, defaultFinish, finishOf, moodFinishes, moodRequest, roomAtSide } from '../shared/finishes.ts'
import { DECOR } from '../shared/decor.ts'
import { addVariant, createState, fromSaved, loadLayout, setAllRoomsFinish, setRoomFinish, startMoodVariant, switchVariant, toSaved } from '../shared/state.ts'
import { checkLayout } from '../shared/rules.ts'
import { arrange } from '../server/arrange.ts'
import { catalog, examplePlan, lookupOf, normViolations, sample } from './fixtures.ts'

const cat = [...catalog(), ...DECOR]
const lookup = lookupOf(cat)

describe('마감 시안', () => {
  it('바닥 6종·벽 6종, 장판 포함', () => {
    expect(Object.keys(FLOORS).length).toBe(6)
    expect(Object.keys(WALLS).length).toBe(6)
    expect(FLOORS.jangpan.name).toBe('베이지 장판')
  })
  it('기본 마감: 욕실은 흰 타일, 거실은 밝은 오크, 벽은 흰 페인트', () => {
    expect(defaultFinish('욕실')).toEqual({ floor: 'tile-white', wall: 'white' })
    expect(defaultFinish('거실·주방')).toEqual({ floor: 'oak', wall: 'white' })
  })
  it('방 하나 바꾸기, 모든 방에 적용', () => {
    const p = examplePlan()
    let s = createState(p)
    const base = (id: string) => finishOf(p, s.finishes, id)
    s = setRoomFinish(s, 'r-living', { floor: 'jangpan' }, base('r-living'))
    expect(finishOf(p, s.finishes, 'r-living')).toEqual({ floor: 'jangpan', wall: 'white' })
    expect(finishOf(p, s.finishes, 'r-bath').floor).toBe('tile-white')
    s = setAllRoomsFinish(s, { wall: 'sage' }, (id) => finishOf(p, s.finishes, id))
    expect(p.rooms.map((r) => finishOf(p, s.finishes, r.id).wall)).toEqual(['sage', 'sage', 'sage', 'sage', 'sage'])
    expect(finishOf(p, s.finishes, 'r-living').floor).toBe('jangpan')
  })
  it('마감은 배치안마다 따로 남고, 저장·불러오기에도 남는다', () => {
    const p = examplePlan()
    let s = createState(p)
    s = setRoomFinish(s, 'r-living', { floor: 'marble' }, finishOf(p, s.finishes, 'r-living'))
    s = addVariant(s)
    s = setRoomFinish(s, 'r-living', { floor: 'walnut' }, finishOf(p, s.finishes, 'r-living'))
    expect(switchVariant(s, 'v1').finishes['r-living'].floor).toBe('marble')
    const back = fromSaved(JSON.parse(JSON.stringify(toSaved(s))))
    expect(back.finishes['r-living'].floor).toBe('walnut')
    expect(switchVariant(back, 'v1').finishes['r-living'].floor).toBe('marble')
  })
  it('벽 면이 향하는 방: 작은방 사이 벽(y=420) 위쪽은 작은방 1, 아래쪽은 작은방 2, 바깥벽 바깥은 없음', () => {
    const p = examplePlan()
    expect(roomAtSide(p, 200, 420, 0, -1, 12)).toBe('r-room1')
    expect(roomAtSide(p, 200, 420, 0, 1, 12)).toBe('r-room2')
    expect(roomAtSide(p, 500, 0, 0, -1, 20)).toBeNull()
  })
})

describe('분위기', () => {
  it('5종이고 추천 소품은 모두 소품 목록에 있다', () => {
    expect(MOODS.map((m) => m.name)).toEqual(['휴양지 리조트', '겨울 크리스마스', '고급 호텔', '북유럽 미니멀', '모던 시크'])
    const ids = new Set(DECOR.map((d) => d.id))
    for (const m of MOODS) for (const d of m.decor) expect(ids.has(d)).toBe(true)
  })
  it('분위기 적용: 지금 배치는 남고, 분위기 이름의 빈 새 배치안에 마감·조명이 들어간다', () => {
    const p = examplePlan()
    let s = loadLayout(createState(p), p, 'example', sample('01').items)
    s = startMoodVariant(s, 'christmas')
    expect(s.variants.map((v) => v.name)).toEqual(['배치안 1', '겨울 크리스마스'])
    expect(s.items).toEqual([])
    expect(s.mood).toBe('christmas')
    expect(s.finishes).toEqual(moodFinishes(p, MOODS[1]))
    expect(s.finishes['r-living']).toEqual({ floor: 'walnut', wall: 'beige' })
    expect(s.finishes['r-bath']).toEqual({ floor: 'tile-white', wall: 'white' })
    expect(switchVariant(s, 'v1').items.length).toBe(sample('01').items.length)
    expect(switchVariant(s, 'v1').mood).toBeNull()
    // 같은 분위기를 또 적용하면 이름에 번호가 붙는다
    expect(startMoodVariant(s, 'christmas').variants.at(-1)!.name).toBe('겨울 크리스마스 2')
  })
})

describe('소품과 규칙', () => {
  it('벽 소품·가구 위 소품은 가구와 겹쳐도, 벽에 걸쳐도 위반 없음', () => {
    const items = [
      { id: 'sofa', catalogId: 'sofa-3', x: 570, y: 600, rotation: 0 as const },
      { id: 'w', catalogId: 'wreath', x: 570, y: 600, rotation: 0 as const },
      { id: 'c', catalogId: 'candle', x: 570, y: 600, rotation: 0 as const },
      { id: 'art', catalogId: 'art-frame', x: 760, y: 400, rotation: 90 as const }, // 벽 위
    ]
    expect(checkLayout(examplePlan(), items, lookup).violations).toEqual([])
  })
  it('바닥 소품(트리)은 가구와 겹치면 R1', () => {
    const items = [
      { id: 'sofa', catalogId: 'sofa-3', x: 570, y: 600, rotation: 0 as const },
      { id: 'tree', catalogId: 'christmas-tree', x: 570, y: 600, rotation: 0 as const },
    ]
    expect(normViolations(checkLayout(examplePlan(), items, lookup).violations)).toEqual(['R1:sofa,tree'])
  })
})

describe('분위기 배치 요청(가짜 SDK)', () => {
  it('소품 포함 목록이 Claude에게 가고, 벽 소품은 벽에 붙여도 빠지지 않는다', async () => {
    const seen: any[] = []
    const answer = { message: '크리스마스로 꾸몄어요', items: [
      { catalogId: 'christmas-tree', x: 700, y: 700, rotation: 0 },
      { catalogId: 'sofa-3', x: 570, y: 450, rotation: 0 },
      { catalogId: 'wreath', x: 392, y: 300, rotation: 270 },
    ] }
    const q = ((p: any) => {
      seen.push(p)
      return (async function* () { yield { type: 'result', subtype: 'success', result: JSON.stringify(answer) } })()
    }) as any
    const r = await arrange({ request: moodRequest(MOODS[1]), plan: examplePlan(), items: [], catalog: cat }, q)
    expect(String(seen[0].prompt)).toContain('christmas-tree')
    expect(String(seen[0].prompt)).toContain('겨울 크리스마스')
    expect(r.added.map((a) => a.catalogId)).toEqual(['christmas-tree', 'sofa-3', 'wreath'])
  })
})

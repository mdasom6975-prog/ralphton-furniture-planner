// 필수 4·5: 가구 추가·회전·삭제, 상품 사진(정답 대신 넣기), 저장·불러오기, 상태 변경 시나리오
import { describe, expect, it } from 'vitest'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { addCustom, addItem, addVariant, clearItems, createState, deleteItem, deleteVariant, evaluate, fromSaved, loadLayout, moveItem, rotateItem, selectItem, switchVariant, toSaved, totalPrice } from '../shared/state.ts'
import { largestRoomCenter } from '../shared/geometry.ts'
import { PRESETS } from '../shared/presets.ts'
import { route, type ApiDeps } from '../server/api.ts'
import { answers, catalog, examplePlan, normViolations, readJson, sample } from './fixtures.ts'

const cat = catalog()

describe('가구 추가·회전·삭제', () => {
  it('클릭으로 추가하면 가장 큰 방(거실·주방) 가운데에 놓이고 선택된다', () => {
    expect(largestRoomCenter(examplePlan())).toEqual({ x: 570, y: 400 })
    const s = addItem(createState(examplePlan()), 'sofa-3')
    expect(s.items).toEqual([{ id: 'sofa-3-1', catalogId: 'sofa-3', x: 570, y: 400, rotation: 0 }])
    expect(s.selectedId).toBe('sofa-3-1')
  })
  it('끌어다 놓으면 놓은 자리, 같은 가구는 id가 다르다', () => {
    let s = addItem(createState(examplePlan()), 'chair', { x: 100.4, y: 200.6 })
    s = addItem(s, 'chair', { x: 300, y: 200 })
    expect(s.items.map((i) => [i.id, i.x, i.y])).toEqual([['chair-1', 100, 201], ['chair-2', 300, 200]])
  })
  it('회전은 0→90→180→270→0', () => {
    let s = addItem(createState(examplePlan()), 'desk')
    const rots: number[] = []
    for (let k = 0; k < 4; k++) {
      s = rotateItem(s, 'desk-1')
      rots.push(s.items[0].rotation)
    }
    expect(rots).toEqual([90, 180, 270, 0])
  })
  it('삭제하면 목록과 선택에서 빠진다', () => {
    let s = addItem(createState(examplePlan()), 'desk')
    s = deleteItem(s, 'desk-1')
    expect(s.items).toEqual([])
    expect(s.selectedId).toBeNull()
    expect(selectItem(s, 'desk-1').selectedId).toBeNull()
  })
})

describe('가족 구성 프리셋', () => {
  it('5종이 있고 모든 id가 catalog.json에 있다', () => {
    expect(PRESETS.map((p) => p.name)).toEqual(['1인 가구', '2인 신혼부부', '2인 노부부', '3인 가구', '4인 가구'])
    const ids = new Set(cat.map((c) => c.id))
    for (const p of PRESETS) for (const id of p.items) expect(ids.has(id)).toBe(true)
  })
})

function fakeDeps(saveDir: string, answer?: string): ApiDeps {
  return {
    run: async () => ({ code: 0, stdout: JSON.stringify({ loggedIn: true, subscriptionType: 'max' }), stderr: '' }),
    launch: () => {},
    queryFn: answer
      ? ((() => (async function* () { yield { type: 'result', subtype: 'success', result: answer } })()) as any)
      : undefined,
    saveDir,
  }
}

describe('상품 사진 → 가구 (expected.json을 응답 대신)', () => {
  it('가구 3개가 이름·크기·가격대로 "내 가구"에 추가된다', async () => {
    const expected = readJson<Record<string, any>>('data/products/expected.json')
    let s = createState(examplePlan())
    for (const file of ['sofa.png', 'crib.png', 'wardrobe.png']) {
      const r = await route('POST', '/api/convert/product', { image: 'aGk=' }, fakeDeps('/tmp/x', '```json\n' + JSON.stringify(expected[file]) + '\n```'))
      expect(r.status).toBe(200)
      s = addCustom(s, (r.body as any).product).state
    }
    expect(s.custom.length).toBe(3)
    for (const file of ['sofa.png', 'crib.png', 'wardrobe.png']) {
      const e = expected[file]
      const got = s.custom.find((c) => c.name === e.name)!
      expect([got.category, got.width, got.depth, got.height, got.price]).toEqual([e.category, e.width, e.depth, e.height, e.price])
    }
  })
})

describe('저장·불러오기(서버 API 왕복, 임시 폴더)', () => {
  it('sample-03 배치와 내 가구 1개를 저장했다 불러오면 모두 같다', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'layout-'))
    let s = loadLayout(createState(examplePlan()), examplePlan(), 'example', sample('03').items)
    s = addCustom(s, { name: '내 소파', category: 'sofa', width: 200, depth: 90, height: 80, price: 500000 }).state
    s = addItem(s, s.custom[0].id, { x: 600, y: 700 })
    const put = await route('PUT', '/api/layout', toSaved(s), fakeDeps(dir))
    expect(put.status).toBe(200)
    const got = (await route('GET', '/api/layout', null, fakeDeps(dir))).body as any
    expect(got.warning).toBeUndefined()
    expect(got.file.layout.items.map((i: any) => [i.id, i.x, i.y, i.rotation])).toEqual(s.items.map((i) => [i.id, i.x, i.y, i.rotation]))
    expect(got.file.custom).toEqual(s.custom)
    expect(got.file.plan).toEqual(examplePlan())
  })
  it('파일이 없으면 예시 도면과 빈 배치', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'layout-'))
    const got = (await route('GET', '/api/layout', null, fakeDeps(dir))).body as any
    expect(got.file.plan.name).toBe('예시 아파트 (24평형)')
    expect(got.file.layout.items).toEqual([])
    expect(got.warning).toBeUndefined()
  })
  it('파일이 깨졌으면 예시 도면과 경고', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'layout-'))
    await writeFile(join(dir, 'layout.json'), '{ 깨진', 'utf8')
    const got = (await route('GET', '/api/layout', null, fakeDeps(dir))).body as any
    expect(got.file.layout.items).toEqual([])
    expect(got.warning).toBe('저장 파일을 읽지 못했습니다')
  })
})

describe('선택 3: 총 가격과 배치안 여러 개', () => {
  it('총 가격은 놓인 가구 가격의 합(내 가구 포함)', () => {
    let s = loadLayout(createState(examplePlan()), examplePlan(), 'example', sample('01').items)
    const sum = sample('01').items.reduce((a, i) => a + cat.find((c) => c.id === i.catalogId)!.price, 0)
    expect(totalPrice(s, cat)).toBe(sum)
    const added = addCustom(s, { name: 'x', category: 'generic', width: 10, depth: 10, height: 10, price: 12345 })
    s = addItem(added.state, added.item.id)
    expect(totalPrice(s, cat)).toBe(sum + 12345)
  })
  it('배치안을 복제·전환해도 각 배치가 따로 남고, 저장·불러오기에도 남는다', async () => {
    let s = loadLayout(createState(examplePlan()), examplePlan(), 'example', sample('02').items)
    s = addVariant(s)
    expect(s.variants.map((v) => v.name)).toEqual(['배치안 1', '배치안 2'])
    s = deleteItem(s, 'desk-1')
    s = switchVariant(s, 'v1')
    expect(s.items.some((i) => i.id === 'desk-1')).toBe(true)
    s = switchVariant(s, 'v2')
    expect(s.items.some((i) => i.id === 'desk-1')).toBe(false)
    const dir = await mkdtemp(join(tmpdir(), 'layout-'))
    await route('PUT', '/api/layout', toSaved(s), fakeDeps(dir))
    const back = fromSaved(((await route('GET', '/api/layout', null, fakeDeps(dir))).body as any).file)
    expect(back.activeVariant).toBe('v2')
    expect(back.items.length).toBe(sample('02').items.length - 1)
    expect(switchVariant(back, 'v1').items.length).toBe(sample('02').items.length)
    expect(deleteVariant(back).variants.length).toBe(1)
  })
})

describe('가구 초기화(사용자 피드백 16:16)', () => {
  it('지금 배치안의 가구만 모두 빠지고, 도면·내 가구·다른 배치안은 그대로', () => {
    let s = loadLayout(createState(examplePlan()), examplePlan(), 'example', sample('02').items)
    s = addCustom(s, { name: '내 소파', category: 'sofa', width: 200, depth: 90, height: 80, price: 1 }).state
    s = addVariant(s) // 배치안 2 = 복제본
    s = selectItem(s, 'desk-1')
    s = clearItems(s)
    expect(s.items).toEqual([])
    expect(s.selectedId).toBeNull()
    expect(s.custom.length).toBe(1)
    expect(s.plan).toEqual(examplePlan())
    expect(switchVariant(s, 'v1').items.length).toBe(sample('02').items.length)
  })
})

describe('필수 5: 상태 변경 시나리오(위반은 매번 다시 계산)', () => {
  const ids = (s: ReturnType<typeof createState>) => normViolations(evaluate(s, cat).violations)
  it('sample-02 → 옮기기 → 문 막기 → 삭제 → 내 가구', () => {
    // ① sample-02 불러오기
    let s = loadLayout(createState(examplePlan()), examplePlan(), 'example', sample('02').items)
    expect(ids(s)).toEqual(normViolations(answers()['sample-02.json'].violations))
    // ② desk-1을 빈 자리로 옮기면 desk-1이 얽힌 위반만 사라진다
    s = moveItem(s, 'desk-1', 200, 470)
    expect(ids(s)).toEqual(['R2:bed-2', 'R2:rug-3', 'R3:plant-1'])
    // ③ chair-1을 작은방 2 문 여닫이 자리로 옮기면 R3가 생긴다
    s = moveItem(s, 'chair-1', 340, 460)
    expect(ids(s)).toContain('R3:chair-1')
    // ④ plant-1을 삭제하면 그 위반이 사라진다
    s = deleteItem(s, 'plant-1')
    expect(ids(s)).not.toContain('R3:plant-1')
    // ⑤ catalog에 없는 내 가구도 그 크기대로 R1이 잡힌다
    const added = addCustom(s, { name: '큰 상자', category: 'generic', width: 100, depth: 100, height: 50, price: 1 })
    s = addItem(added.state, added.item.id, { x: 65, y: 685 })
    expect(ids(s)).toContain(`R1:bed-1,${s.selectedId}`)
  })
})

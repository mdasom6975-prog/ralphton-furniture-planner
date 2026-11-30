// 필수 1: 도면 면적·축척 보정·형식 검사·로그인·Agent SDK 호출(가짜 SDK)
import { describe, expect, it } from 'vitest'
import { formatArea, roomAreaM2, scalePlan, scalePlanToArea, totalRoomAreaM2 } from '../shared/geometry.ts'
import { extractJson, validatePlan } from '../shared/validate.ts'
import { LOGIN_ARGS, parseStatus } from '../server/auth.ts'
import { MODEL, convertFloorplan } from '../server/claude.ts'
import { route, type ApiDeps } from '../server/api.ts'
import { examplePlan, mirroredPlan, smallPlan } from './fixtures.ts'
import { exclusiveArea } from '../shared/area.ts'

describe('필수 1: 정답 plan.json으로 방 개수와 면적', () => {
  const plan = examplePlan()
  it('방 5개', () => expect(plan.rooms.length).toBe(5))
  it('방별 면적(㎡)', () => {
    const m = Object.fromEntries(plan.rooms.map((r) => [r.name, +roomAreaM2(r).toFixed(2)]))
    expect(m).toEqual({ '작은방 1': 14.71, '작은방 2': 13.25, '거실·주방': 28.7, 욕실: 7.91, 안방: 16.98 })
  })
  it('면적 표기 "㎡ · 평"', () => expect(formatArea(28.704)).toBe('28.7㎡ · 8.7평'))
  it('다른 도면에서도 면적이 맞다', () => {
    expect(mirroredPlan().rooms.map((r) => +roomAreaM2(r).toFixed(2))).toEqual(plan.rooms.map((r) => +roomAreaM2(r).toFixed(2)))
    expect(smallPlan().rooms.map((r) => +roomAreaM2(r).toFixed(2))).toEqual([11.02, 11.02])
  })
})

describe('전용면적으로 축척 보정', () => {
  it('0.5배로 줄인 도면에 원래 면적 합을 넣으면 원래 좌표로 돌아온다', () => {
    const plan = examplePlan()
    const back = scalePlanToArea(scalePlan(plan, 0.5), totalRoomAreaM2(plan))
    back.walls.forEach((w, i) => {
      expect(w.a.x).toBeCloseTo(plan.walls[i].a.x, 6)
      expect(w.b.y).toBeCloseTo(plan.walls[i].b.y, 6)
      expect(w.thickness).toBeCloseTo(plan.walls[i].thickness, 6)
    })
    back.openings.forEach((o, i) => expect(o.t).toBeCloseTo(plan.openings[i].t, 6))
    back.rooms.forEach((r, i) => r.polygon.forEach((p, j) => expect(p.x).toBeCloseTo(plan.rooms[i].polygon[j].x, 6)))
  })
})

describe('형식 검사', () => {
  it('정상 plan.json은 통과', () => expect(validatePlan(examplePlan()).ok).toBe(true))
  it('방을 비우면 실패', () => {
    const v = validatePlan({ ...examplePlan(), rooms: [] })
    expect(v.ok).toBe(false)
    expect(v.errors).toContain('방이 0개입니다')
  })
  it('벽이 0개면 실패', () => expect(validatePlan({ ...examplePlan(), walls: [] }).ok).toBe(false))
  it('없는 벽에 붙은 문은 실패', () => {
    const p = examplePlan()
    p.openings[0] = { ...p.openings[0], wall: 'nope' }
    expect(validatePlan(p).ok).toBe(false)
  })
})

describe('응답에서 JSON 꺼내기', () => {
  it('코드블록과 앞뒤 설명이 있어도 꺼낸다', () => {
    expect(extractJson('네, 변환했습니다.\n```json\n{"a":{"b":"}"}}\n```\n끝')).toEqual({ a: { b: '}' } })
    expect(extractJson('결과: {"x":1} 입니다')).toEqual({ x: 1 })
  })
})

describe('로그인', () => {
  it('status 결과를 화면 문구로 바꾼다', () => {
    expect(parseStatus({ code: 0, stdout: JSON.stringify({ loggedIn: true, subscriptionType: 'max', email: 'a@b.c' }), stderr: '' })).toEqual({
      state: 'logged-in',
      label: '로그인 됨',
      account: 'Claude Max',
      email: 'a@b.c',
    })
    expect(parseStatus({ code: 1, stdout: JSON.stringify({ loggedIn: false }), stderr: '' }).label).toBe('로그인 안 됨')
    expect(parseStatus({ code: null, stdout: '', stderr: '', notFound: true }).label).toBe('claude 명령을 찾을 수 없음')
  })
  it('연결 버튼 API는 정확히 claude auth login --claudeai를 띄운다', async () => {
    const launched: string[][] = []
    const deps = fakeDeps({ launch: (c, a) => launched.push([c, ...a]) })
    const r = await route('POST', '/api/auth/login', null, deps)
    expect(r.status).toBe(200)
    expect(launched).toEqual([['claude', ...LOGIN_ARGS]])
    expect(LOGIN_ARGS).toEqual(['auth', 'login', '--claudeai'])
  })
  it('로그인 안 됐으면 평면도 변환을 막고 안내한다(Claude를 부르지 않음)', async () => {
    let called = 0
    const deps = fakeDeps({ loggedIn: false, queryFn: (() => { called++; return (async function* () {})() }) as any })
    const r = await route('POST', '/api/convert/plan', { image: 'aGk=' }, deps)
    expect(r.status).toBe(401)
    expect((r.body as any).error.message).toBe('Claude 계정을 먼저 연결해 주세요')
    expect(called).toBe(0)
  })
})

// 가짜 SDK: 받은 옵션을 기록하고 정해진 문장을 돌려준다
function fakeQuery(answer: string, seen: any[] = []) {
  return ((params: any) => {
    seen.push(params.options)
    return (async function* () {
      yield { type: 'result', subtype: 'success', result: answer }
    })()
  }) as any
}

function fakeDeps(o: { loggedIn?: boolean; launch?: ApiDeps['launch']; queryFn?: any } = {}): ApiDeps {
  return {
    run: async () => ({ code: 0, stdout: JSON.stringify({ loggedIn: o.loggedIn ?? true, subscriptionType: 'max' }), stderr: '' }),
    launch: o.launch ?? (() => {}),
    queryFn: o.queryFn,
    saveDir: '/tmp/never-used',
  }
}

describe('Agent SDK 호출(가짜 SDK)', () => {
  it('모델 고정, 도구·사용자 설정 없이 부르고, 코드블록 응답도 형식 검사를 거쳐 도면이 된다', async () => {
    const seen: any[] = []
    const answer = '변환 결과입니다.\n```json\n' + JSON.stringify(examplePlan()) + '\n```'
    const plan = await convertFloorplan({ data: 'aGk=', mediaType: 'image/png' }, undefined, fakeQuery(answer, seen))
    expect(plan.rooms.length).toBe(5)
    expect(seen[0].model).toBe(MODEL)
    expect(MODEL).toBe('claude-sonnet-5-5')
    expect(seen[0].tools).toEqual([])
    expect(seen[0].settingSources).toEqual([])
  })
  // DoD 변경(16:11): 보정 기준이 "방 면적 합"에서 "전용면적(벽 중심선, 발코니 제외)"으로 바뀌어 이 테스트도 새 기준으로 고쳤다
  it('API 경로로 부르면 도면이 오고, 전용면적을 주면 그 전용면적에 맞게 보정된다(치수선 없는 경우)', async () => {
    const half = scalePlan(examplePlan(), 0.5)
    const deps = fakeDeps({ queryFn: fakeQuery(JSON.stringify(half)) })
    const r = await route('POST', '/api/convert/plan', { image: 'data:image/png;base64,aGk=', areaM2: 88 }, deps)
    expect(r.status).toBe(200)
    expect(Math.abs(exclusiveArea((r.body as any).plan).exclusiveM2 - 88)).toBeLessThanOrEqual(0.3)
    expect(totalRoomAreaM2((r.body as any).plan)).toBeCloseTo(totalRoomAreaM2(examplePlan()), 0)
  })
  it('치수선이 있다고 답하면(hasDimensions) 전용면적 입력으로 보정하지 않는다', async () => {
    const deps = fakeDeps({ queryFn: fakeQuery(JSON.stringify({ ...examplePlan(), hasDimensions: true })) })
    const r = await route('POST', '/api/convert/plan', { image: 'aGk=', areaM2: 40 }, deps)
    expect(Math.abs(exclusiveArea((r.body as any).plan).exclusiveM2 - 88)).toBeLessThanOrEqual(0.3)
  })
  it('형식이 틀린 응답은 422 bad-format', async () => {
    const deps = fakeDeps({ queryFn: fakeQuery(JSON.stringify({ ...examplePlan(), rooms: [] })) })
    const r = await route('POST', '/api/convert/plan', { image: 'aGk=' }, deps)
    expect(r.status).toBe(422)
    expect((r.body as any).error.code).toBe('bad-format')
  })
  it('SDK가 실패하면 502 call-failed', async () => {
    const deps = fakeDeps({
      queryFn: (() => (async function* () { throw new Error('boom') })()) as any,
    })
    const r = await route('POST', '/api/convert/plan', { image: 'aGk=' }, deps)
    expect(r.status).toBe(502)
    expect((r.body as any).error.code).toBe('call-failed')
  })
})

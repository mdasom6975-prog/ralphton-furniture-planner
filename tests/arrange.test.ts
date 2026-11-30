// 선택 4: 말로 배치 요청(가짜 SDK). 위반하는 새 가구는 한 번 다시 묻고, 그래도 남으면 뺀다.
import { describe, expect, it } from 'vitest'
import { route, type ApiDeps } from '../server/api.ts'
import { arrange } from '../server/arrange.ts'
import { MODEL } from '../server/claude.ts'
import { catalog, examplePlan } from './fixtures.ts'

// 호출마다 정해진 답을 차례로 돌려주는 가짜 SDK
function seqQuery(answers: object[], seen: any[] = []) {
  let k = 0
  return ((p: any) => {
    seen.push(p)
    const a = answers[Math.min(k++, answers.length - 1)]
    return (async function* () {
      yield { type: 'result', subtype: 'success', result: '```json\n' + JSON.stringify(a) + '\n```' }
    })()
  }) as any
}

const input = (request = '아기 방 꾸며 줘') => ({ request, plan: examplePlan(), items: [], catalog: catalog() })

describe('말로 배치 요청', () => {
  it('위반 없는 제안은 그대로 추가되고, 모델·도구 설정을 지킨다', async () => {
    const seen: any[] = []
    // 작은방 1(x 10~374, y 10~414) 위쪽 벽에 아기 침대
    const r = await arrange(input(), seqQuery([{ message: '작은방 1에 놓았어요', items: [{ catalogId: 'crib', x: 200, y: 45, rotation: 0 }] }], seen))
    expect(r.added).toEqual([{ catalogId: 'crib', x: 200, y: 45, rotation: 0 }])
    expect(r.dropped).toEqual([])
    expect(r.message).toBe('작은방 1에 놓았어요')
    expect(seen.length).toBe(1)
    expect(seen[0].options.model).toBe(MODEL)
    expect(seen[0].options.tools).toEqual([])
    expect(seen[0].options.settingSources).toEqual([])
  })
  it('첫 제안에 위반이 있으면 검사 결과를 알려 주고 한 번 다시 받는다', async () => {
    const seen: any[] = []
    const bad = { items: [{ catalogId: 'crib', x: 5, y: 45, rotation: 0 }] } // 방 밖(R2)
    const good = { items: [{ catalogId: 'crib', x: 200, y: 45, rotation: 0 }] }
    const r = await arrange(input(), seqQuery([bad, good], seen))
    expect(seen.length).toBe(2)
    expect(String(seen[1].prompt)).toContain('R2')
    expect(r.added.length).toBe(1)
    expect(r.dropped).toEqual([])
  })
  it('다시 받아도 위반이면 그 가구만 빼고 이유를 알려 준다', async () => {
    const bad = { items: [{ catalogId: 'crib', x: 200, y: 45, rotation: 0 }, { catalogId: 'wardrobe', x: 200, y: 45, rotation: 0 }] }
    const r = await arrange(input(), seqQuery([bad, bad]))
    expect(r.added.map((a) => a.catalogId)).toEqual(['crib'])
    expect(r.dropped.map((d) => d.catalogId)).toEqual(['wardrobe'])
    expect(r.dropped[0].reason).toContain('R1')
  })
  it('목록에 없는 가구 id는 무시한다', async () => {
    const r = await arrange(input(), seqQuery([{ items: [{ catalogId: 'spaceship', x: 200, y: 45, rotation: 0 }] }]))
    expect(r.added).toEqual([])
  })
  it('API: 로그인 안 됐으면 막는다', async () => {
    const deps: ApiDeps = { run: async () => ({ code: 1, stdout: '{"loggedIn":false}', stderr: '' }), launch: () => {}, saveDir: '/tmp/x' }
    const r = await route('POST', '/api/arrange', input(), deps)
    expect(r.status).toBe(401)
  })
})

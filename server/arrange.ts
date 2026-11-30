// 선택 4: "아기 방 꾸며 줘"처럼 말로 요청하면 Claude가 가구 자리를 정하고,
// 서버가 규칙(R1~R5)으로 검사해 위반하는 새 가구는 한 번 고쳐 달라고 한 뒤에도 남으면 뺀다.
import { query as sdkQuery } from '@anthropic-ai/claude-agent-sdk'
import { callOptions, ConvertError, type QueryFn } from './claude.ts'
import { extractJson } from '../shared/validate.ts'
import { checkLayout, OPTIONAL_RULES, REQUIRED_RULES } from '../shared/rules.ts'
import { roomAreaM2 } from '../shared/geometry.ts'
import type { CatalogItem, LayoutItem, Plan } from '../shared/types.ts'

export interface ArrangeInput {
  request: string
  plan: Plan
  items: LayoutItem[]
  catalog: CatalogItem[]
}

export interface ArrangeResult {
  added: Omit<LayoutItem, 'id'>[]
  dropped: { catalogId: string; reason: string }[]
  message: string
}

const SYSTEM = `너는 집 도면 위에 가구를 놓는 배치 도우미다. 설명 없이 JSON 객체 하나만 출력한다.
형식: {"message":사용자에게 한두 문장 설명,"items":[{"catalogId":목록 id,"x":중심 x cm,"y":중심 y cm,"rotation":0|90|180|270}]}
좌표: cm, x 오른쪽, y 아래쪽. 회전은 위에서 볼 때 시계 방향. 회전 0/180이면 바닥 크기가 width×depth, 90/270이면 depth×width. 회전 0은 정면이 아래(+y), 90은 왼쪽, 180은 위, 270은 오른쪽.
지켜야 할 규칙: R1 가구끼리, 또 가구와 붙박이 설비(fixtures: 변기·욕조·상판 등)가 겹치지 않기(높이 2cm 이하 러그는 예외), R2 가구 바닥 전체가 한 방 polygon 안, R3 문이 열리는 사분원(경첩 중심, 반지름 문 폭)과 겹치지 않기, R4 옷장·서랍장·냉장고·세탁기 정면 앞 60cm 비우기, R5 아기 침대는 창문 앞 60cm 구역 피하기.
새로 놓을 가구만 items에 적는다. 이미 놓인 가구는 옮기지 않는다. 목록에 있는 catalogId만 쓴다.`

function describe(input: ArrangeInput): string {
  const rooms = input.plan.rooms.map((r) => ({ id: r.id, name: r.name, areaM2: +roomAreaM2(r).toFixed(1), polygon: r.polygon }))
  const cat = input.catalog.map((c) => ({ id: c.id, name: c.name, category: c.category, width: c.width, depth: c.depth, height: c.height }))
  // 설비(변기·욕조 등)도 겹치면 안 되는 장애물로 알려 준다
  return JSON.stringify({ rooms, walls: input.plan.walls, openings: input.plan.openings, fixtures: input.plan.fixtures ?? [], placed: input.items, catalog: cat })
}

async function ask(queryFn: QueryFn, prompt: string): Promise<any> {
  let text: string | null = null
  try {
    for await (const m of queryFn({ prompt, options: callOptions(SYSTEM) as any })) {
      const msg = m as any
      if (msg.type === 'result' && msg.subtype === 'success') text = msg.result
    }
  } catch (e) {
    throw new ConvertError('call-failed', `Claude 호출 실패: ${(e as Error).message}`)
  }
  if (text === null) throw new ConvertError('call-failed', 'Claude 호출 실패: 결과 없음')
  try {
    const v = extractJson(text) as any
    if (!Array.isArray(v.items)) throw new Error('items가 없습니다')
    return v
  } catch (e) {
    throw new ConvertError('bad-format', `결과가 배치 형식에 맞지 않음: ${(e as Error).message}`)
  }
}

// 새 가구 후보 중 규칙을 어기는 것을 찾는다(기존 가구끼리의 위반은 따지지 않음).
export function checkNew(input: ArrangeInput, proposals: Omit<LayoutItem, 'id'>[]) {
  const lookup = (id: string) => input.catalog.find((c) => c.id === id)
  const valid = proposals.filter((p) => lookup(p.catalogId) && [0, 90, 180, 270].includes(p.rotation) && Number.isFinite(p.x) && Number.isFinite(p.y))
  const tagged = valid.map((p, k) => ({ ...p, id: `__new-${k}` }))
  const res = checkLayout(input.plan, [...input.items, ...tagged], lookup, { rules: [...REQUIRED_RULES, ...OPTIONAL_RULES], warnings: false })
  const bad = new Map<string, string[]>()
  for (const v of res.violations) {
    for (const id of v.items) if (id.startsWith('__new-')) bad.set(id, [...(bad.get(id) ?? []), v.text[id]])
  }
  return { tagged, bad, invalid: proposals.length - valid.length }
}

export async function arrange(input: ArrangeInput, queryFn: QueryFn = sdkQuery): Promise<ArrangeResult> {
  const base = `요청: ${input.request}\n도면과 가구 목록(JSON): ${describe(input)}`
  const first = await ask(queryFn, base)
  let proposals: Omit<LayoutItem, 'id'>[] = first.items
  let message: string = typeof first.message === 'string' ? first.message : ''
  let check = checkNew(input, proposals)
  // 위반이 있으면 어떤 가구가 무슨 규칙을 어겼는지 알려 주고 한 번 다시 받는다
  if (check.bad.size > 0) {
    const feedback = check.tagged
      .map((t, k) => `${k}: ${t.catalogId} (${t.x},${t.y},${t.rotation}) ${check.bad.has(t.id) ? '위반: ' + check.bad.get(t.id)!.join(', ') : '통과'}`)
      .join('\n')
    const second = await ask(queryFn, `${base}\n\n이전 제안의 검사 결과:\n${feedback}\n위반이 없도록 전체 items를 다시 제안해 줘.`)
    proposals = second.items
    if (typeof second.message === 'string') message = second.message
    check = checkNew(input, proposals)
  }
  // 그래도 남은 위반 가구는 뺀다. 새 가구끼리 겹치면 앞의 것을 남긴다.
  const added: Omit<LayoutItem, 'id'>[] = []
  const dropped: ArrangeResult['dropped'] = []
  for (const t of check.tagged) {
    if (check.bad.has(t.id)) {
      const trial = checkNew(input, [...added, { catalogId: t.catalogId, x: t.x, y: t.y, rotation: t.rotation }])
      const last = trial.tagged[trial.tagged.length - 1]
      if (trial.bad.has(last.id)) {
        dropped.push({ catalogId: t.catalogId, reason: trial.bad.get(last.id)!.join(', ') })
        continue
      }
    }
    added.push({ catalogId: t.catalogId, x: Math.round(t.x), y: Math.round(t.y), rotation: t.rotation })
  }
  return { added, dropped, message }
}

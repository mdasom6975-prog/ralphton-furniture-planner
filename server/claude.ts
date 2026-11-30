// Agent SDK로 평면도·상품 사진을 읽는다. 테스트에서는 queryFn을 가짜로 바꿔 끼운다.
import { query as sdkQuery } from '@anthropic-ai/claude-agent-sdk'
import { extractJson, validatePlan, validateProduct, type ProductInfo } from '../shared/validate.ts'
import { fitPlanToExclusive } from '../shared/area.ts'
import type { Plan } from '../shared/types.ts'
import { roomOverlaps, snapPlan, type RoomOverlap } from '../shared/plan-quality.ts'

export const MODEL = 'claude-sonnet-5-5'

export type QueryFn = typeof sdkQuery

export interface ImageInput {
  /** base64 (data: 접두어 없이) */
  data: string
  mediaType: string
}

export class ConvertError extends Error {
  constructor(public code: 'call-failed' | 'bad-format', message: string) {
    super(message)
  }
}

// 도구·사용자 설정(CLAUDE.md, 스킬)을 싣지 않는 가벼운 호출 옵션
export function callOptions(systemPrompt: string) {
  return {
    model: MODEL,
    tools: [] as string[],
    settingSources: [] as [],
    maxTurns: 1,
    persistSession: false,
    systemPrompt,
  }
}

const PLAN_PROMPT = `너는 아파트 평면도 이미지를 도면 JSON으로 바꾸는 변환기다. 설명 없이 JSON 객체 하나만 출력한다.
형식(단위 cm, x 오른쪽, y 아래쪽, 왼쪽 위 바깥벽 중심이 0,0):
{"name":string,"ceilingHeight":230,"hasDimensions":치수선이 있으면 true,
 "grid":{"x":[치수선 끝점들의 x(cm), 작은 것부터],"y":[치수선 끝점들의 y(cm)]},
 "walls":[{"id":string,"a":{"x":n,"y":n},"b":{"x":n,"y":n},"thickness":n}],
 "openings":[{"id":string,"type":"door","wall":벽id,"t":벽 a끝에서 개구부 중심까지 거리,"width":n,"hinge":"start"|"end","opensInto":방id},
             {"id":string,"type":"window","wall":벽id,"t":n,"width":n}],
 "rooms":[{"id":string,"name":방 이름(한국어, 그림에 적힌 대로),"polygon":[{"x":n,"y":n},...]}],
 "fixtures":[{"id":string,"type":"bathtub"|"toilet"|"washbasin"|"shower"|"counter"|"kitchen-sink"|"cooktop","x":중심 x,"y":중심 y,"width":정면 폭,"depth":깊이,"rotation":0|90|180|270}]}
순서대로 작업한다:
1. 치수선(mm)을 위·아래·왼쪽·오른쪽 모두 읽어 누적 위치를 구하고 cm로 바꿔 grid에 적는다. 위와 아래 치수선은 칸 나누기가 다를 수 있으니 둘 다 쓴다. 전체 가로·세로는 치수선 합계와 같아야 한다. 치수선이 없으면 문 폭(약 90cm)과 방 면적 표기로 크기를 추정하고 grid는 빈 배열로 둔다.
2. 바깥벽을 grid 바깥 끝에 놓는다(두께 20cm). 안쪽벽(두께 12cm)은 그림에서 치수선 눈금과 맞는 자리면 그 grid 값에, 아니면 가까운 두 grid 선 사이 비율로 위치를 정한다. 벽은 가로·세로로만 그리고 벽끼리 끝점이 정확히 만나게 한다.
3. 방은 그림의 이름표 하나당 하나다(발코니, 현관 포함). 이름표 글자가 없어도 욕조·변기·세면대 그림이 있는 칸은 "욕실" 방으로 만든다. polygon은 벽 두께를 뺀 실제 바닥 경계(벽 중심선 ± 두께/2)를 시계 방향으로 적는다. 방은 직사각형이 아니어도 된다: 벽을 따라 꺾인 공간은 L자 등 꺾인 polygon으로 만든다.
4. 벽 없이 이어진 한 공간에 이름표가 둘이면(예: 거실과 주방 및 식당) 두 이름표 사이를 곧은 선으로 나눠 두 방으로 만든다.
5. 방끼리 절대 겹치면 안 된다. 어떤 바닥 점도 두 방에 동시에 들어가면 안 된다. 이름표가 없는 붙박이장·설비 칸·창고는 방으로 만들지 않는다.
6. 문: 호(부채꼴)의 중심이 경첩이다. hinge는 경첩이 벽 a쪽 끝이면 start, b쪽 끝이면 end. opensInto는 호가 그려진 쪽 방. 문 폭은 호의 반지름이다.
7. 창문은 바깥벽의 얇은 이중선·밝은 선 구간이다. 모든 문과 창문은 실제로 있는 벽 위에 둔다.
8. 그림에 그려진 붙박이 설비를 fixtures에 모두 적는다: 욕조(bathtub), 변기(toilet), 세면대(washbasin), 샤워부스(shower), 주방 상판(counter), 상판 위 개수대(kitchen-sink), 가스레인지·쿡탑(cooktop). 그림 속 크기와 자리를 그대로 cm로 옮긴다. 회전은 가구와 같다: 0이면 정면(사람이 쓰는 쪽)이 아래(+y), 90이면 왼쪽, 180이면 위, 270이면 오른쪽. 변기·세면대·상판은 등이 벽에 붙고 정면이 방 쪽을 본다. 개수대·쿡탑은 상판 위에 겹쳐 놓아도 된다. 설비가 없으면 빈 배열.`

const PRODUCT_PROMPT = `너는 가구 상품 상세 페이지 캡처에서 가구 정보를 읽는 변환기다. 설명 없이 JSON 객체 하나만 출력한다.
형식: {"name":상품명,"category":"sofa"|"bed"|"crib"|"wardrobe"|"dresser"|"desk"|"chair"|"shelf"|"table"|"tv-stand"|"fridge"|"washer"|"rug"|"plant"|"lamp"|"changing-table"|"generic","width":정면 폭 cm,"depth":깊이 cm,"height":높이 cm,"price":원 단위 정수}
mm로 적혀 있으면 cm로 바꾼다. 가로가 정면 폭이다.`

async function callWithImage(queryFn: QueryFn, systemPrompt: string, image: ImageInput, text: string): Promise<string> {
  async function* messages() {
    yield {
      type: 'user' as const,
      parent_tool_use_id: null,
      message: {
        role: 'user' as const,
        content: [
          { type: 'image' as const, source: { type: 'base64' as const, media_type: image.mediaType as 'image/png', data: image.data } },
          { type: 'text' as const, text },
        ],
      },
    }
  }
  let result: string | null = null
  let errorText = ''
  try {
    for await (const msg of queryFn({ prompt: messages() as any, options: callOptions(systemPrompt) as any })) {
      const m = msg as any
      if (m.type === 'result') {
        if (m.subtype === 'success' && typeof m.result === 'string') result = m.result
        else errorText = m.subtype ?? 'error'
      }
    }
  } catch (e) {
    throw new ConvertError('call-failed', `Claude 호출 실패: ${(e as Error).message}`)
  }
  if (result === null) throw new ConvertError('call-failed', `Claude 호출 실패: ${errorText || '결과 없음'}`)
  return result
}

interface Parsed {
  plan: Plan
  raw: any
  overlaps: RoomOverlap[]
}

// 응답 → 형식 검사 → 격자·벽 면 맞추기 → 방 겹침 검사
function parsePlan(text: string): Parsed {
  let raw: any
  try {
    raw = extractJson(text)
  } catch (e) {
    throw new ConvertError('bad-format', `결과가 도면 형식에 맞지 않음: ${(e as Error).message}`)
  }
  const v = validatePlan(raw)
  if (!v.ok) throw new ConvertError('bad-format', `결과가 도면 형식에 맞지 않음: ${v.errors.join(', ')}`)
  const plan = snapPlan(v.value!, raw.grid)
  return { plan, raw, overlaps: roomOverlaps(plan) }
}

const overlapText = (o: RoomOverlap[]) => o.map((x) => `${x.a}와 ${x.b}가 ${x.areaM2}㎡ 겹침`).join(', ')

// 평면도 이미지 → 도면. 방이 겹치면 겹친 곳을 알려 주고 한 번 다시 받는다.
// 치수선이 없고 전용면적을 주면 방 면적 합이 그 값이 되게 보정한다(치수선이 있으면 치수선을 믿는다).
export async function convertFloorplan(image: ImageInput, areaM2: number | undefined, queryFn: QueryFn = sdkQuery): Promise<Plan> {
  let r = parsePlan(await callWithImage(queryFn, PLAN_PROMPT, image, '이 평면도를 도면 JSON으로 바꿔 줘.'))
  if (r.overlaps.length) {
    const ask = `이 평면도를 도면 JSON으로 바꿔 줘.\n이전 결과에서 방이 겹쳤다: ${overlapText(r.overlaps)}.\n` +
      `방끼리 겹치지 않게, 꺾인 공간은 L자 polygon으로 고친 전체 JSON을 다시 줘.\n이전 결과: ${JSON.stringify(r.raw)}`
    r = parsePlan(await callWithImage(queryFn, PLAN_PROMPT, image, ask))
    if (r.overlaps.length) throw new ConvertError('bad-format', `결과가 도면 형식에 맞지 않음: 방이 겹칩니다(${overlapText(r.overlaps)})`)
  }
  const useArea = areaM2 && areaM2 > 0 && r.raw.hasDimensions !== true
  // 보정 기준은 화면에 보이는 전용면적과 같다(벽 중심선, 발코니 제외)
  return useArea ? fitPlanToExclusive(r.plan, [], areaM2).plan : r.plan
}

// 상품 사진 → 가구 정보(이름·크기·가격·종류)
export async function readProduct(image: ImageInput, queryFn: QueryFn = sdkQuery): Promise<ProductInfo> {
  const text = await callWithImage(queryFn, PRODUCT_PROMPT, image, '이 상품의 가구 정보를 JSON으로 알려 줘.')
  let raw: unknown
  try {
    raw = extractJson(text)
  } catch (e) {
    throw new ConvertError('bad-format', `결과가 가구 형식에 맞지 않음: ${(e as Error).message}`)
  }
  const v = validateProduct(raw)
  if (!v.ok) throw new ConvertError('bad-format', `결과가 가구 형식에 맞지 않음: ${v.errors.join(', ')}`)
  return v.value!
}

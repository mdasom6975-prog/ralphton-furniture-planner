// Agent SDK로 평면도·상품 사진을 읽는다. 테스트에서는 queryFn을 가짜로 바꿔 끼운다.
import { query as sdkQuery } from '@anthropic-ai/claude-agent-sdk'
import { extractJson, validatePlan, validateProduct, type ProductInfo } from '../shared/validate.ts'
import { scalePlanToArea } from '../shared/geometry.ts'
import type { Plan } from '../shared/types.ts'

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
형식(단위 cm, x 오른쪽, y 아래쪽):
{"name":string,"ceilingHeight":230,
 "walls":[{"id":string,"a":{"x":n,"y":n},"b":{"x":n,"y":n},"thickness":n}],
 "openings":[{"id":string,"type":"door","wall":벽id,"t":벽 a끝에서 개구부 중심까지 거리,"width":n,"hinge":"start"|"end","opensInto":방id},
             {"id":string,"type":"window","wall":벽id,"t":n,"width":n}],
 "rooms":[{"id":string,"name":방 이름(한국어, 그림에 적힌 대로),"polygon":[{"x":n,"y":n},...]}]}
규칙:
- 벽은 중심선 a→b와 두께. 바깥벽 20cm, 안쪽벽 12cm 정도.
- 치수선(mm)이 있으면 벽 중심선 사이 거리로 써서 cm로 바꾼다. 없으면 문 폭(약 90cm)과 방 면적 표기로 크기를 추정한다.
- rooms.polygon은 벽 두께를 뺀 실제 바닥 경계를 시계 방향으로 적는다. 방은 그림의 방 이름 단위로 하나씩.
- hinge: 경첩이 벽 a쪽 끝이면 start, b쪽 끝이면 end. 점선 호의 중심이 경첩이다. opensInto는 문이 열려 들어가는 방.
- 모든 문과 창문은 반드시 실제로 있는 벽 위에 둔다.`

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

// 평면도 이미지 → 도면. 전용면적을 주면 방 면적 합이 그 값이 되게 보정한다.
export async function convertFloorplan(image: ImageInput, areaM2: number | undefined, queryFn: QueryFn = sdkQuery): Promise<Plan> {
  const text = await callWithImage(queryFn, PLAN_PROMPT, image, '이 평면도를 도면 JSON으로 바꿔 줘.')
  let raw: unknown
  try {
    raw = extractJson(text)
  } catch (e) {
    throw new ConvertError('bad-format', `결과가 도면 형식에 맞지 않음: ${(e as Error).message}`)
  }
  const v = validatePlan(raw)
  if (!v.ok) throw new ConvertError('bad-format', `결과가 도면 형식에 맞지 않음: ${v.errors.join(', ')}`)
  return areaM2 && areaM2 > 0 ? scalePlanToArea(v.value!, areaM2) : v.value!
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

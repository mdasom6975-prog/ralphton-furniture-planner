// Claude가 만든 JSON이 도면·가구 형식에 맞는지 검사하고, 응답 문장에서 JSON을 꺼낸다.
import type { CatalogItem, Fixture, FixtureType, FurnitureCategory, Plan } from './types.ts'

export interface ValidationResult<T> {
  ok: boolean
  value?: T
  errors: string[]
}

const CATEGORIES: FurnitureCategory[] = [
  'sofa', 'bed', 'crib', 'wardrobe', 'dresser', 'desk', 'chair', 'shelf', 'table',
  'tv-stand', 'fridge', 'washer', 'rug', 'plant', 'lamp', 'changing-table', 'generic',
]

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isPt = (v: any) => v && isNum(v.x) && isNum(v.y)

// 응답이 ```json 코드블록이거나 앞뒤에 설명이 붙어도 첫 JSON 객체를 꺼낸다.
export function extractJson(text: string): unknown {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = fence ? fence[1] : text
  const start = body.indexOf('{')
  if (start < 0) throw new Error('응답에 JSON이 없습니다')
  let depth = 0
  let inStr = false
  let esc = false
  for (let i = start; i < body.length; i++) {
    const ch = body[i]
    if (inStr) {
      if (esc) esc = false
      else if (ch === '\\') esc = true
      else if (ch === '"') inStr = false
      continue
    }
    if (ch === '"') inStr = true
    else if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) return JSON.parse(body.slice(start, i + 1))
    }
  }
  throw new Error('JSON이 닫히지 않았습니다')
}

// 도면 형식 검사. 벽·방이 하나도 없거나 필수 항목이 빠지면 실패.
export function validatePlan(v: any): ValidationResult<Plan> {
  const errors: string[] = []
  if (!v || typeof v !== 'object') return { ok: false, errors: ['도면이 객체가 아닙니다'] }
  if (!Array.isArray(v.walls) || v.walls.length === 0) errors.push('벽이 0개입니다')
  if (!Array.isArray(v.rooms) || v.rooms.length === 0) errors.push('방이 0개입니다')
  if (!Array.isArray(v.openings)) errors.push('openings가 없습니다')
  for (const w of v.walls ?? []) {
    if (typeof w?.id !== 'string' || !isPt(w.a) || !isPt(w.b) || !isNum(w.thickness)) {
      errors.push(`벽 형식 오류: ${JSON.stringify(w)?.slice(0, 80)}`)
      break
    }
  }
  const wallIds = new Set((v.walls ?? []).map((w: any) => w?.id))
  const roomIds = new Set((v.rooms ?? []).map((r: any) => r?.id))
  for (const r of v.rooms ?? []) {
    if (typeof r?.id !== 'string' || typeof r.name !== 'string' || !Array.isArray(r.polygon) || r.polygon.length < 3 || !r.polygon.every(isPt)) {
      errors.push(`방 형식 오류: ${r?.id ?? '?'}`)
      break
    }
  }
  for (const o of v.openings ?? []) {
    if (!o || (o.type !== 'door' && o.type !== 'window') || !wallIds.has(o.wall) || !isNum(o.t) || !isNum(o.width)) {
      errors.push(`문·창문 형식 오류: ${o?.id ?? '?'}`)
      break
    }
    if (o.type === 'door' && ((o.hinge !== 'start' && o.hinge !== 'end') || !roomIds.has(o.opensInto))) {
      errors.push(`문 형식 오류(hinge/opensInto): ${o.id}`)
      break
    }
  }
  if (errors.length) return { ok: false, errors }
  const plan: Plan = {
    name: typeof v.name === 'string' ? v.name : '올린 평면도',
    ceilingHeight: isNum(v.ceilingHeight) && v.ceilingHeight > 0 ? v.ceilingHeight : 230,
    walls: v.walls,
    openings: v.openings,
    rooms: v.rooms,
  }
  const fixtures = validFixtures(v.fixtures)
  if (fixtures.length) plan.fixtures = fixtures
  return { ok: true, value: plan, errors: [] }
}

export const FIXTURE_TYPES: FixtureType[] = ['bathtub', 'toilet', 'washbasin', 'shower', 'counter', 'kitchen-sink', 'cooktop']

// 설비 목록에서 형식이 맞는 것만 남긴다(틀린 항목은 버리고 도면은 그대로 쓴다).
export function validFixtures(list: unknown): Fixture[] {
  if (!Array.isArray(list)) return []
  const out: Fixture[] = []
  list.forEach((f: any, k) => {
    if (!f || !FIXTURE_TYPES.includes(f.type)) return
    if (![f.x, f.y, f.width, f.depth].every(isNum) || f.width <= 0 || f.depth <= 0) return
    const rotation = [0, 90, 180, 270].includes(f.rotation) ? f.rotation : 0
    out.push({ id: typeof f.id === 'string' && f.id ? f.id : `fx-${k + 1}`, type: f.type, x: f.x, y: f.y, width: f.width, depth: f.depth, rotation })
  })
  return out
}

export type ProductInfo = Omit<CatalogItem, 'id' | 'color'>

// 상품 사진에서 읽은 가구 형식 검사.
export function validateProduct(v: any): ValidationResult<ProductInfo> {
  const errors: string[] = []
  if (!v || typeof v !== 'object') return { ok: false, errors: ['가구 정보가 객체가 아닙니다'] }
  if (typeof v.name !== 'string' || !v.name.trim()) errors.push('이름이 없습니다')
  for (const k of ['width', 'depth', 'height', 'price'] as const) if (!isNum(v[k]) || v[k] <= 0) errors.push(`${k} 값이 없습니다`)
  if (errors.length) return { ok: false, errors }
  const category: FurnitureCategory = CATEGORIES.includes(v.category) ? v.category : 'generic'
  return { ok: true, value: { name: v.name, category, width: v.width, depth: v.depth, height: v.height, price: v.price }, errors: [] }
}

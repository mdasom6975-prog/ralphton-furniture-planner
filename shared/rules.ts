// 배치 규칙 검사(RULES.md). 위반(R1~R5)과 경고(W1 창문 가림)를 계산한다.
import type { CatalogItem, FixtureType, LayoutItem, Plan } from './types.ts'
import {
  convexOverlap,
  doorSwing,
  footprintRect,
  frontZone,
  rectInsidePolygon,
  rectToPolygon,
  rectsOverlap,
  swingPolygon,
  windowZone,
  type Rect,
} from './geometry.ts'

export type RuleId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5'
export type WarningId = 'W1' | 'W2'

export const RULE_NAMES: Record<RuleId | WarningId, string> = {
  R1: '가구끼리 겹침',
  R2: '방 밖으로 나감',
  R3: '문 여닫이 자리',
  R4: '앞 공간 막힘',
  R5: '아기 침대가 창문 앞',
  W1: '창문을 가림',
  W2: '통로가 좁음',
}

export const FIXTURE_NAMES: Record<FixtureType, string> = {
  bathtub: '욕조',
  toilet: '변기',
  washbasin: '세면대',
  shower: '샤워부스',
  counter: '주방 상판',
  'kitchen-sink': '주방 싱크',
  cooktop: '쿡탑',
}

const PASSAGE_MIN = 60

// 두 직사각형이 한 축으로 마주 볼 때(다른 축 투영이 겹칠 때) 사이 틈. 마주 보지 않으면 null.
export function facingGap(a: Rect, b: Rect): number | null {
  const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX)
  const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY)
  if (ox > 0 && oy <= 0) return -oy
  if (oy > 0 && ox <= 0) return -ox
  return null
}

// 가구와 방 벽(가로·세로 변) 사이 틈 중 가장 작은 값
function wallGap(r: Rect, poly: { x: number; y: number }[]): number | null {
  let best: number | null = null
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    let g: number | null = null
    if (Math.abs(p.x - q.x) < 1e-6) {
      // 세로 변: y 범위가 겹치면 x 방향 틈
      const lo = Math.min(p.y, q.y)
      const hi = Math.max(p.y, q.y)
      if (Math.min(hi, r.maxY) - Math.max(lo, r.minY) > 0) g = p.x >= r.maxX ? p.x - r.maxX : p.x <= r.minX ? r.minX - p.x : null
    } else if (Math.abs(p.y - q.y) < 1e-6) {
      const lo = Math.min(p.x, q.x)
      const hi = Math.max(p.x, q.x)
      if (Math.min(hi, r.maxX) - Math.max(lo, r.minX) > 0) g = p.y >= r.maxY ? p.y - r.maxY : p.y <= r.minY ? r.minY - p.y : null
    }
    if (g !== null && (best === null || g < best)) best = g
  }
  return best
}

export const REQUIRED_RULES: RuleId[] = ['R1', 'R2', 'R3']
export const OPTIONAL_RULES: RuleId[] = ['R4', 'R5']

export interface Violation {
  rule: RuleId
  items: string[]
  /** 가구별 툴팁 문구. 예: "R1 가구끼리 겹침(책상과)" */
  text: Record<string, string>
}

export interface Warning {
  rule: WarningId
  item: string
  text: string
}

export interface CheckResult {
  violations: Violation[]
  warnings: Warning[]
}

export interface CheckOptions {
  /** 검사할 규칙. 기본은 필수 R1~R3. */
  rules?: RuleId[]
  /** 경고(W1, W2)도 계산할지. 기본 true. */
  warnings?: boolean
  /** W2 통로 폭 경고를 계산할지. 기본 true. */
  passage?: boolean
}

export type CatalogLookup = (catalogId: string) => CatalogItem | undefined

const LOW_HEIGHT = 2
const FRONT_DEPTH = 60
const WINDOW_DEPTH = 60
const FRONT_CATEGORIES = new Set(['wardrobe', 'dresser', 'fridge', 'washer'])

interface Placed {
  item: LayoutItem
  cat: CatalogItem
  rect: Rect
  low: boolean
}

// 배치 하나를 검사해 위반과 경고를 돌려준다. 화면과 테스트가 같은 함수를 쓴다.
export function checkLayout(plan: Plan, items: LayoutItem[], lookup: CatalogLookup, opts: CheckOptions = {}): CheckResult {
  const rules = new Set(opts.rules ?? REQUIRED_RULES)
  const placed: Placed[] = []
  for (const item of items) {
    const cat = lookup(item.catalogId)
    if (!cat) continue
    // 벽에 거는 소품·가구 위 소품은 바닥을 차지하지 않으므로 모든 규칙·경고에서 뺀다(사용자 피드백 16:37)
    if (cat.decor === 'wall' || cat.decor === 'table') continue
    placed.push({ item, cat, rect: footprintRect(item, cat), low: cat.height <= LOW_HEIGHT })
  }
  const violations: Violation[] = []
  const warnings: Warning[] = []

  // R1: 낮은 가구를 뺀 두 가구의 바닥이 겹치면 한 쌍당 1개
  if (rules.has('R1')) {
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i]
        const b = placed[j]
        if (a.low || b.low) continue
        if (rectsOverlap(a.rect, b.rect)) {
          violations.push({
            rule: 'R1',
            items: [a.item.id, b.item.id],
            text: {
              [a.item.id]: `R1 ${RULE_NAMES.R1}(${b.cat.name}과)`,
              [b.item.id]: `R1 ${RULE_NAMES.R1}(${a.cat.name}과)`,
            },
          })
        }
      }
    }
  }

  // R1(설비): 낮은 가구를 뺀 가구가 붙박이 설비(변기·욕조 등)와 겹치면 위반. 설비 하나당 1개.
  if (rules.has('R1')) {
    for (const fx of plan.fixtures ?? []) {
      const fr = footprintRect(fx, fx)
      for (const p of placed) {
        if (p.low || !rectsOverlap(fr, p.rect)) continue
        violations.push({ rule: 'R1', items: [p.item.id], text: { [p.item.id]: `R1 설비와 겹침(${FIXTURE_NAMES[fx.type]})` } })
      }
    }
  }

  // R2: 바닥 전체가 어느 한 방 안에 있어야 한다(낮은 가구도 적용)
  if (rules.has('R2')) {
    for (const p of placed) {
      if (!plan.rooms.some((r) => rectInsidePolygon(p.rect, r.polygon))) {
        violations.push({ rule: 'R2', items: [p.item.id], text: { [p.item.id]: `R2 ${RULE_NAMES.R2}` } })
      }
    }
  }

  // R3: 문 여닫이 사분원과 겹치면 가구 하나당 1개
  if (rules.has('R3')) {
    const swings = plan.openings
      .filter((o): o is Extract<typeof o, { type: 'door' }> => o.type === 'door')
      .map((d) => ({ door: d, s: doorSwing(plan, d) }))
      .filter((x) => x.s)
      .map((x) => ({ door: x.door, poly: swingPolygon(x.s!) }))
    for (const p of placed) {
      if (p.low) continue
      const rp = rectToPolygon(p.rect)
      const hit = swings.find((s) => convexOverlap(rp, s.poly))
      if (hit) {
        const room = plan.rooms.find((r) => r.id === hit.door.opensInto)
        const label = room ? `${room.name} 문` : '문'
        violations.push({ rule: 'R3', items: [p.item.id], text: { [p.item.id]: `R3 ${RULE_NAMES.R3}(${label})` } })
      }
    }
  }

  // R4: 옷장·서랍장·냉장고·세탁기 정면 앞 60cm를 다른 가구가 막으면, 막힌 가구가 위반
  if (rules.has('R4')) {
    for (const p of placed) {
      if (!FRONT_CATEGORIES.has(p.cat.category)) continue
      const zone = frontZone(p.rect, p.item.rotation, FRONT_DEPTH)
      const blocker = placed.find((o) => o !== p && !o.low && rectsOverlap(zone, o.rect))
      if (blocker) {
        violations.push({ rule: 'R4', items: [p.item.id], text: { [p.item.id]: `R4 ${RULE_NAMES.R4}(${blocker.cat.name})` } })
      }
    }
  }

  const zones = plan.openings
    .filter((o) => o.type === 'window')
    .map((w) => windowZone(plan, w, WINDOW_DEPTH))
    .filter((z): z is NonNullable<typeof z> => !!z)

  // R5: 아기 침대가 창문 앞 구역과 겹치면 위반
  if (rules.has('R5')) {
    for (const p of placed) {
      if (p.cat.category !== 'crib') continue
      if (zones.some((z) => convexOverlap(rectToPolygon(p.rect), z))) {
        violations.push({ rule: 'R5', items: [p.item.id], text: { [p.item.id]: `R5 ${RULE_NAMES.R5}` } })
      }
    }
  }

  // W1: 낮은 가구를 뺀 가구가 창문 앞 구역과 겹치면 경고(위반 개수에는 안 셈)
  if (opts.warnings !== false) {
    for (const p of placed) {
      if (p.low) continue
      if (zones.some((z) => convexOverlap(rectToPolygon(p.rect), z))) {
        warnings.push({ rule: 'W1', item: p.item.id, text: `W1 ${RULE_NAMES.W1}` })
      }
    }
  }

  // W2: 가구-가구, 가구-벽 사이 틈이 0보다 크고 60cm 미만이면 경고(가장 좁은 곳 하나만)
  if (opts.warnings !== false && opts.passage !== false) {
    for (const p of placed) {
      if (p.low) continue
      let min: number | null = null
      for (const o of placed) {
        if (o === p || o.low) continue
        const g = facingGap(p.rect, o.rect)
        if (g !== null && g > 1e-6 && g < PASSAGE_MIN && (min === null || g < min)) min = g
      }
      const room = plan.rooms.find((r) => rectInsidePolygon(p.rect, r.polygon))
      if (room) {
        const g = wallGap(p.rect, room.polygon)
        if (g !== null && g > 1e-6 && g < PASSAGE_MIN && (min === null || g < min)) min = g
      }
      if (min !== null) warnings.push({ rule: 'W2', item: p.item.id, text: `W2 ${RULE_NAMES.W2}(${Math.round(min)}cm)` })
    }
  }

  return { violations, warnings }
}

// 가구 id별 위반 문구 목록
export function violationTextsByItem(res: CheckResult): Map<string, string[]> {
  const m = new Map<string, string[]>()
  for (const v of res.violations) {
    for (const id of v.items) {
      const arr = m.get(id) ?? []
      arr.push(v.text[id])
      m.set(id, arr)
    }
  }
  return m
}

export function warningTextsByItem(res: CheckResult): Map<string, string[]> {
  const m = new Map<string, string[]>()
  for (const w of res.warnings) {
    const arr = m.get(w.item) ?? []
    arr.push(w.text)
    m.set(w.item, arr)
  }
  return m
}

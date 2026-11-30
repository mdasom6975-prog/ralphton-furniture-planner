// 앱의 단일 상태(Source of Truth)와 상태를 바꾸는 순수 함수들.
// 화면(2D·3D·패널)은 이 상태를 읽어 그리기만 하고, 바꿀 때는 아래 함수만 쓴다.
import type { CatalogItem, LayoutItem, Plan } from './types.ts'
import { largestRoomCenter } from './geometry.ts'
import { checkLayout, OPTIONAL_RULES, REQUIRED_RULES, type CheckResult, type RuleId } from './rules.ts'
import type { ProductInfo } from './validate.ts'
import { moodFinishes, type MoodId, type RoomFinish, MOODS } from './finishes.ts'

export interface DesignState {
  plan: Plan
  /** 배치 파일의 plan 값(data/plans 폴더 이름 또는 'uploaded') */
  planKey: string
  items: LayoutItem[]
  /** 상품 사진으로 추가한 "내 가구" */
  custom: CatalogItem[]
  selectedId: string | null
  /** 같은 도면 위의 배치안들. 지금 보는 배치안의 가구는 items가 정본이다. */
  variants: Variant[]
  activeVariant: string
  /** 지금 배치안의 방별 마감(방 id → 바닥·벽). 고르지 않은 방은 기본 마감(사용자 피드백 16:37) */
  finishes: Record<string, RoomFinish>
  /** 지금 배치안의 분위기(조명 등). 없으면 기본 */
  mood: MoodId | null
}

export interface Variant {
  id: string
  name: string
  items: LayoutItem[]
  finishes?: Record<string, RoomFinish>
  mood?: MoodId | null
}

/** saves/layout.json에 쓰는 형식 */
export interface SavedFile {
  version: 1
  planKey: string
  plan: Plan
  layout: { plan: string; items: LayoutItem[] }
  custom: CatalogItem[]
  variants?: Variant[]
  activeVariant?: string
}

export function createState(plan: Plan, planKey = 'example', items: LayoutItem[] = [], custom: CatalogItem[] = []): DesignState {
  return { plan, planKey, items, custom, selectedId: null, variants: [{ id: 'v1', name: '배치안 1', items: [] }], activeVariant: 'v1', finishes: {}, mood: null }
}

// 지금 배치안의 가구·마감·분위기를 variants 목록에도 반영한 사본
function syncedVariants(s: DesignState): Variant[] {
  return s.variants.map((v) => (v.id === s.activeVariant ? { ...v, items: s.items, finishes: s.finishes, mood: s.mood } : v))
}

// 지금 배치를 복제해 새 배치안을 만들고 그쪽으로 바꾼다.
export function addVariant(s: DesignState): DesignState {
  let n = s.variants.length + 1
  const ids = new Set(s.variants.map((v) => v.id))
  while (ids.has(`v${n}`)) n++
  const v: Variant = { id: `v${n}`, name: `배치안 ${n}`, items: s.items.map((i) => ({ ...i })), finishes: { ...s.finishes }, mood: s.mood }
  return { ...s, variants: [...syncedVariants(s), v], activeVariant: v.id, items: v.items, selectedId: null }
}

// 분위기 적용: 지금 배치는 두고, 분위기 이름의 빈 새 배치안을 만들어 그 분위기의 마감·조명을 준다.
// 가구·소품은 그다음 Claude가 이 배치안에 놓는다(사용자 피드백 16:37).
export function startMoodVariant(s: DesignState, moodId: MoodId): DesignState {
  const mood = MOODS.find((m) => m.id === moodId)!
  let n = s.variants.length + 1
  const ids = new Set(s.variants.map((v) => v.id))
  while (ids.has(`v${n}`)) n++
  const names = new Set(s.variants.map((v) => v.name))
  let name = mood.name
  for (let k = 2; names.has(name); k++) name = `${mood.name} ${k}`
  const finishes = moodFinishes(s.plan, mood)
  const v: Variant = { id: `v${n}`, name, items: [], finishes, mood: moodId }
  return { ...s, variants: [...syncedVariants(s), v], activeVariant: v.id, items: [], finishes, mood: moodId, selectedId: null }
}

// 방 하나의 마감을 바꾼다
export function setRoomFinish(s: DesignState, roomId: string, patch: Partial<RoomFinish>, base: RoomFinish): DesignState {
  return { ...s, finishes: { ...s.finishes, [roomId]: { ...base, ...(s.finishes[roomId] ?? {}), ...patch } } }
}

// 모든 방에 같은 마감(바닥 또는 벽)을 준다
export function setAllRoomsFinish(s: DesignState, patch: Partial<RoomFinish>, baseOf: (roomId: string) => RoomFinish): DesignState {
  const finishes = { ...s.finishes }
  for (const r of s.plan.rooms) finishes[r.id] = { ...baseOf(r.id), ...(finishes[r.id] ?? {}), ...patch }
  return { ...s, finishes }
}

// 다른 배치안으로 바꾼다. 지금 배치는 원래 배치안에 남는다.
export function switchVariant(s: DesignState, id: string): DesignState {
  const target = s.variants.find((v) => v.id === id)
  if (!target || id === s.activeVariant) return s
  const variants = syncedVariants(s)
  const t = variants.find((v) => v.id === id)!
  return { ...s, variants, activeVariant: id, items: t.items, finishes: t.finishes ?? {}, mood: t.mood ?? null, selectedId: null }
}

// 지금 배치안을 지운다(하나만 남았으면 지우지 않음).
export function deleteVariant(s: DesignState): DesignState {
  if (s.variants.length <= 1) return s
  const rest = s.variants.filter((v) => v.id !== s.activeVariant)
  return { ...s, variants: rest, activeVariant: rest[0].id, items: rest[0].items, finishes: rest[0].finishes ?? {}, mood: rest[0].mood ?? null, selectedId: null }
}

// 놓인 가구의 총 가격
export function totalPrice(s: DesignState, catalog: CatalogItem[]): number {
  const get = makeLookup(catalog, s.custom)
  return s.items.reduce((sum, i) => sum + (get(i.catalogId)?.price ?? 0), 0)
}

export function makeLookup(catalog: CatalogItem[], custom: CatalogItem[]) {
  const m = new Map<string, CatalogItem>()
  for (const c of catalog) m.set(c.id, c)
  for (const c of custom) m.set(c.id, c)
  return (id: string) => m.get(id)
}

// 현재 상태에서 위반·경고를 다시 계산한다. 상태가 바뀔 때마다 부른다(필수 R1~R3 + 선택 R4·R5).
// passage가 false면 통로 폭 경고(W2)는 빼고 계산한다(화면의 "통로 폭 경고 보기"가 꺼졌을 때).
export function evaluate(state: DesignState, catalog: CatalogItem[], rules: RuleId[] = [...REQUIRED_RULES, ...OPTIONAL_RULES], passage = true): CheckResult {
  return checkLayout(state.plan, state.items, makeLookup(catalog, state.custom), { rules, passage })
}

function nextId(state: DesignState, catalogId: string): string {
  const base = catalogId.replace(/^custom-/, 'my-')
  let n = 1
  const used = new Set(state.items.map((i) => i.id))
  while (used.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}

// 가구 추가. at이 없으면 가장 큰 방 가운데에 놓는다. 새 가구는 선택된다.
export function addItem(state: DesignState, catalogId: string, at?: { x: number; y: number }, rotation: LayoutItem['rotation'] = 0): DesignState {
  const pos = at ?? largestRoomCenter(state.plan)
  const item: LayoutItem = { id: nextId(state, catalogId), catalogId, x: Math.round(pos.x), y: Math.round(pos.y), rotation }
  return { ...state, items: [...state.items, item], selectedId: item.id }
}

export function moveItem(state: DesignState, id: string, x: number, y: number): DesignState {
  return { ...state, items: state.items.map((i) => (i.id === id ? { ...i, x: Math.round(x), y: Math.round(y) } : i)) }
}

// 시계 방향 90도 회전(270 다음은 0)
export function rotateItem(state: DesignState, id: string): DesignState {
  return {
    ...state,
    items: state.items.map((i) => (i.id === id ? { ...i, rotation: (((i.rotation + 90) % 360) as LayoutItem['rotation']) } : i)),
  }
}

export function deleteItem(state: DesignState, id: string): DesignState {
  return { ...state, items: state.items.filter((i) => i.id !== id), selectedId: state.selectedId === id ? null : state.selectedId }
}

// 가구 초기화: 지금 배치안의 가구를 모두 뺀다(도면·내 가구·다른 배치안은 그대로)
export function clearItems(state: DesignState): DesignState {
  return { ...state, items: [], selectedId: null }
}

export function selectItem(state: DesignState, id: string | null): DesignState {
  return { ...state, selectedId: id && state.items.some((i) => i.id === id) ? id : null }
}

// 새 도면으로 바꾸면 배치를 비운다("내 가구"는 남기고, 배치안은 하나로 초기화).
export function setPlan(state: DesignState, plan: Plan, planKey: string): DesignState {
  return { ...state, plan, planKey, items: [], selectedId: null, variants: [{ id: 'v1', name: '배치안 1', items: [] }], activeVariant: 'v1', finishes: {}, mood: null }
}

// 도면 고치기: 도면을 바꾸되 배치는 유지한다(items를 주면 그것으로 바꾼다).
export function editPlan(state: DesignState, plan: Plan, items?: LayoutItem[]): DesignState {
  return { ...state, plan, items: items ?? state.items }
}

// 예시 배치 불러오기: 도면과 배치를 통째로 바꾼다(배치안도 하나로 초기화).
export function loadLayout(state: DesignState, plan: Plan, planKey: string, items: LayoutItem[]): DesignState {
  const copy = items.map((i) => ({ ...i }))
  return { ...state, plan, planKey, items: copy, selectedId: null, variants: [{ id: 'v1', name: '배치안 1', items: copy }], activeVariant: 'v1', finishes: {}, mood: null }
}

// 상품 사진에서 읽은 가구를 "내 가구"로 추가한다.
export function addCustom(state: DesignState, info: ProductInfo, color = '#9c7b5b'): { state: DesignState; item: CatalogItem } {
  let n = state.custom.length + 1
  const ids = new Set(state.custom.map((c) => c.id))
  while (ids.has(`custom-${n}`)) n++
  const item: CatalogItem = { id: `custom-${n}`, color, ...info }
  return { state: { ...state, custom: [item, ...state.custom] }, item }
}

export function toSaved(state: DesignState): SavedFile {
  return {
    version: 1,
    planKey: state.planKey,
    plan: state.plan,
    layout: { plan: state.planKey, items: state.items },
    custom: state.custom,
    variants: syncedVariants(state),
    activeVariant: state.activeVariant,
  }
}

export function fromSaved(f: SavedFile): DesignState {
  const s = createState(f.plan, f.planKey ?? f.layout?.plan ?? 'uploaded', f.layout?.items ?? [], f.custom ?? [])
  const variants = f.variants?.length ? f.variants : [{ id: 'v1', name: '배치안 1', items: s.items }]
  const active = variants.some((v) => v.id === f.activeVariant) ? f.activeVariant! : variants[0].id
  const av = variants.find((v) => v.id === active)!
  return { ...s, variants, activeVariant: active, finishes: av.finishes ?? {}, mood: av.mood ?? null }
}

// 앱의 단일 상태(Source of Truth)와 상태를 바꾸는 순수 함수들.
// 화면(2D·3D·패널)은 이 상태를 읽어 그리기만 하고, 바꿀 때는 아래 함수만 쓴다.
import type { CatalogItem, LayoutItem, Plan } from './types.ts'
import { largestRoomCenter } from './geometry.ts'
import { checkLayout, OPTIONAL_RULES, REQUIRED_RULES, type CheckResult, type RuleId } from './rules.ts'
import type { ProductInfo } from './validate.ts'

export interface DesignState {
  plan: Plan
  /** 배치 파일의 plan 값(data/plans 폴더 이름 또는 'uploaded') */
  planKey: string
  items: LayoutItem[]
  /** 상품 사진으로 추가한 "내 가구" */
  custom: CatalogItem[]
  selectedId: string | null
}

/** saves/layout.json에 쓰는 형식 */
export interface SavedFile {
  version: 1
  planKey: string
  plan: Plan
  layout: { plan: string; items: LayoutItem[] }
  custom: CatalogItem[]
}

export function createState(plan: Plan, planKey = 'example', items: LayoutItem[] = [], custom: CatalogItem[] = []): DesignState {
  return { plan, planKey, items, custom, selectedId: null }
}

export function makeLookup(catalog: CatalogItem[], custom: CatalogItem[]) {
  const m = new Map<string, CatalogItem>()
  for (const c of catalog) m.set(c.id, c)
  for (const c of custom) m.set(c.id, c)
  return (id: string) => m.get(id)
}

// 현재 상태에서 위반·경고를 다시 계산한다. 상태가 바뀔 때마다 부른다(필수 R1~R3 + 선택 R4·R5).
export function evaluate(state: DesignState, catalog: CatalogItem[], rules: RuleId[] = [...REQUIRED_RULES, ...OPTIONAL_RULES]): CheckResult {
  return checkLayout(state.plan, state.items, makeLookup(catalog, state.custom), { rules })
}

function nextId(state: DesignState, catalogId: string): string {
  const base = catalogId.replace(/^custom-/, 'my-')
  let n = 1
  const used = new Set(state.items.map((i) => i.id))
  while (used.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}

// 가구 추가. at이 없으면 가장 큰 방 가운데에 놓는다. 새 가구는 선택된다.
export function addItem(state: DesignState, catalogId: string, at?: { x: number; y: number }): DesignState {
  const pos = at ?? largestRoomCenter(state.plan)
  const item: LayoutItem = { id: nextId(state, catalogId), catalogId, x: Math.round(pos.x), y: Math.round(pos.y), rotation: 0 }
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

export function selectItem(state: DesignState, id: string | null): DesignState {
  return { ...state, selectedId: id && state.items.some((i) => i.id === id) ? id : null }
}

// 새 도면으로 바꾸면 배치를 비운다("내 가구"는 남긴다).
export function setPlan(state: DesignState, plan: Plan, planKey: string): DesignState {
  return { ...state, plan, planKey, items: [], selectedId: null }
}

// 예시 배치 불러오기: 도면과 배치를 통째로 바꾼다.
export function loadLayout(state: DesignState, plan: Plan, planKey: string, items: LayoutItem[]): DesignState {
  return { ...state, plan, planKey, items: items.map((i) => ({ ...i })), selectedId: null }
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
  }
}

export function fromSaved(f: SavedFile): DesignState {
  return createState(f.plan, f.planKey ?? f.layout?.plan ?? 'uploaded', f.layout?.items ?? [], f.custom ?? [])
}

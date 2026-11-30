// 앱 상태 한 곳(Source of Truth). 도면·배치(design)와 화면 상태(ui)를 함께 들고,
// 바꿀 때는 update()만 쓰고, 바뀌면 등록된 그리기 함수가 다시 그린다.
import type { CatalogItem, Plan } from '../shared/types.ts'
import { createState, evaluate, makeLookup, toSaved, type DesignState } from '../shared/state.ts'
import type { CheckResult } from '../shared/rules.ts'
import type { ProductInfo } from '../shared/validate.ts'
import catalogJson from '../data/catalog.json'
import examplePlanJson from '../data/plans/example/plan.json'
import { DECOR } from '../shared/decor.ts'

// 가구 목록 20종 + 분위기 소품(data/는 고치지 않고 코드의 목록을 붙인다)
export const CATALOG = [...(catalogJson as CatalogItem[]), ...DECOR]
export const EXAMPLE_PLAN = examplePlanJson as Plan

export interface AuthView {
  state: 'logged-in' | 'logged-out' | 'no-cli' | 'unknown'
  label: string
  account?: string
  email?: string
}

export interface ErrorView {
  code: string
  message: string
}

export interface UiState {
  auth: AuthView
  loginRequested: boolean
  planBusySince: number | null
  planError: ErrorView | null
  productBusy: boolean
  productError: ErrorView | null
  productDraft: ProductInfo | null
  presetId: string
  saveStatus: 'idle' | 'saving' | 'saved' | 'error'
  loadWarning: string | null
  /** 선택 5: 도면 고치기 모드와 고를 대상(벽·문·창문) */
  editMode: boolean
  editTarget: { kind: 'wall' | 'opening'; id: string } | null
  editError: string | null
  /** 통로 폭 경고(W2) 보기. 처음엔 꺼짐(사용자 피드백 15:47) */
  showPassage: boolean
  /** 마감을 고르려고 클릭한 방(사용자 피드백 16:37) */
  selectedRoom: string | null
}

export interface AppState {
  design: DesignState
  ui: UiState
  /** 현재 상태에서 다시 계산한 위반·경고 */
  check: CheckResult
}

const design0 = createState(EXAMPLE_PLAN)

export const app: AppState = {
  design: design0,
  ui: {
    auth: { state: 'unknown', label: '확인 중…' },
    loginRequested: false,
    planBusySince: null,
    planError: null,
    productBusy: false,
    productError: null,
    productDraft: null,
    presetId: 'all',
    saveStatus: 'idle',
    loadWarning: null,
    editMode: false,
    editTarget: null,
    editError: null,
    showPassage: false,
    selectedRoom: null,
  },
  check: evaluate(design0, CATALOG, undefined, false),
}

// 지금 상태로 위반·경고를 다시 계산(통로 폭 경고는 켜져 있을 때만)
function recheck() {
  app.check = evaluate(app.design, CATALOG, undefined, app.ui.showPassage)
}

type Renderer = () => void
const renderers: Renderer[] = []
export function onChange(r: Renderer) {
  renderers.push(r)
}

function renderAll() {
  for (const r of renderers) r()
}

export function lookup() {
  return makeLookup(CATALOG, app.design.custom)
}

// 도면·배치를 바꾼다. 위반을 다시 계산하고, save가 true면 서버에 자동 저장한다.
export function updateDesign(fn: (d: DesignState) => DesignState, opts: { save?: boolean } = { save: true }) {
  app.design = fn(app.design)
  recheck()
  renderAll()
  if (opts.save !== false) void save()
}

export function updateUi(patch: Partial<UiState>) {
  const passageChanged = 'showPassage' in patch && patch.showPassage !== app.ui.showPassage
  app.ui = { ...app.ui, ...patch }
  if (passageChanged) recheck()
  renderAll()
}

let saveSeq = 0
export async function save() {
  const my = ++saveSeq
  updateUi({ saveStatus: 'saving' })
  try {
    const r = await fetch('/api/layout', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(toSaved(app.design)) })
    if (!r.ok) throw new Error(String(r.status))
    if (my === saveSeq) updateUi({ saveStatus: 'saved' })
  } catch {
    // 실패하면 표시만 하고, 다음 변경 때 다시 저장한다
    if (my === saveSeq) updateUi({ saveStatus: 'error' })
  }
}

// 패널의 "1인칭 걷기" 버튼이 3D 화면의 걷기 모드를 켜고 끈다(3D가 등록한 함수를 부름)
let walkHandler: (() => void) | null = null
export function setWalkHandler(fn: () => void) {
  walkHandler = fn
}
export function toggleWalk() {
  walkHandler?.()
}

export function rerender() {
  renderAll()
}

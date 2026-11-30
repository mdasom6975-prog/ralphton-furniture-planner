// 앱 상태 한 곳(Source of Truth). 도면·배치(design)와 화면 상태(ui)를 함께 들고,
// 바꿀 때는 update()만 쓰고, 바뀌면 등록된 그리기 함수가 다시 그린다.
import type { CatalogItem, Plan } from '../shared/types.ts'
import { createState, evaluate, makeLookup, toSaved, type DesignState } from '../shared/state.ts'
import type { CheckResult } from '../shared/rules.ts'
import type { ProductInfo } from '../shared/validate.ts'
import catalogJson from '../data/catalog.json'
import examplePlanJson from '../data/plans/example/plan.json'

export const CATALOG = catalogJson as CatalogItem[]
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
  },
  check: evaluate(design0, CATALOG),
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
  app.check = evaluate(app.design, CATALOG)
  renderAll()
  if (opts.save !== false) void save()
}

export function updateUi(patch: Partial<UiState>) {
  app.ui = { ...app.ui, ...patch }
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

export function rerender() {
  renderAll()
}

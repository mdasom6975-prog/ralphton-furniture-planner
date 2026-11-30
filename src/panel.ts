// 왼쪽 컨트롤 패널. 사용 순서대로 위에서 아래: 로그인 → 평면도 → 가구 목록 → 상품 사진 → 놓인 가구 → 예시.
// 칸마다 HTML이 바뀔 때만 다시 그려서 입력 중인 칸이 지워지지 않게 한다.
import { app, CATALOG, EXAMPLE_PLAN, lookup, onChange, rerender, toggleWalk, updateDesign, updateUi, type ErrorView } from './store.ts'
import { esc } from './view2d-model.ts'
import { PRESETS } from '../shared/presets.ts'
import { setAllRoomsFinish, setRoomFinish, startMoodVariant } from '../shared/state.ts'
import { addCustom, addItem, addVariant, clearItems, deleteItem, deleteVariant, editPlan, loadLayout, rotateItem, selectItem, setPlan, switchVariant, totalPrice } from '../shared/state.ts'
import { RULE_NAMES, violationTextsByItem, warningTextsByItem } from '../shared/rules.ts'
import { validateProduct, type ProductInfo } from '../shared/validate.ts'
import { FLOORS, MOODS, WALLS, finishOf, moodById, moodRequest, type FloorId, type MoodId, type WallId } from '../shared/finishes.ts'
import { flipHinge, setOpeningPosition, setWallLength, wallAxisLabel, type EditResult } from '../shared/plan-edit.ts'
import { wallLength } from '../shared/geometry.ts'
import { exclusiveArea, fitPlanToExclusive, formatExclusive, type ExclusiveArea } from '../shared/area.ts'
import type { CatalogItem, FurnitureCategory, Layout } from '../shared/types.ts'
import sample01 from '../samples/sample-01.json'
import sample02 from '../samples/sample-02.json'
import sample03 from '../samples/sample-03.json'

const SAMPLES: Record<string, Layout> = { 'sample-01': sample01 as Layout, 'sample-02': sample02 as Layout, 'sample-03': sample03 as Layout }
const CATEGORY_LABELS: Record<FurnitureCategory, string> = {
  sofa: '소파', bed: '침대', crib: '아기 침대', wardrobe: '옷장', dresser: '서랍장', desk: '책상', chair: '의자',
  shelf: '책장·선반', table: '식탁·테이블', 'tv-stand': 'TV 거실장', fridge: '냉장고', washer: '세탁기', rug: '러그',
  plant: '화분', lamp: '조명', 'changing-table': '기저귀 갈이대', generic: '기타', decor: '소품',
}
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`

let lastPlanReq: { image: string; mediaType: string; areaM2: number | null } | null = null
// 전용면적 입력칸: 마지막으로 계산한 도면과 값, 사용자가 직접 고쳤는지
let areaPlan: unknown = null
let areaNow: ExclusiveArea | null = null
let areaDirty = false
let lastProductReq: { image: string; mediaType: string } | null = null

export function initPanel(root: HTMLElement) {
  root.innerHTML = `
<div id="sel-card"></div>
<div id="room-card"></div>
<section class="box"><h2>① Claude 계정</h2><div id="auth"></div></section>
<section class="box" id="plan-box"><h2>② 평면도</h2>
  <label class="field">평면도 캡처 <span class="muted">(이 칸이나 가운데 2D 칸에 이미지를 끌어다 놓아도 됩니다)</span><input type="file" id="plan-file" accept="image/*" /></label>
  <label class="field">전용면적(㎡) <input type="number" id="plan-area" min="0" step="0.1" placeholder="예: 59.9" data-kind="area-input" /></label>
  <div class="row"><button id="plan-go" class="primary">평면도 변환</button><button data-action="fit-area" title="입력한 전용면적에 맞게 도면 전체 크기를 늘리거나 줄입니다">이 면적으로 크기 맞추기</button></div>
  <div id="area-info" data-kind="area-info"></div>
  <div id="plan-status"></div>
</section>
<section class="box"><h2>③ 가구 목록</h2><div id="furniture"></div></section>
<section class="box"><h2>④ 상품 사진으로 추가</h2>
  <label class="field">상세 페이지 캡처 <input type="file" id="product-file" accept="image/*" /></label>
  <div id="product-status"></div>
  <div id="product-card"></div>
</section>
<section class="box"><h2>⑤ 놓인 가구</h2><div id="placed"></div></section>
<section class="box"><h2>⑥ 예시 불러오기</h2>
  <div class="row"><select id="sample-pick">${Object.keys(SAMPLES).map((k) => `<option value="${k}">${k}</option>`).join('')}</select><button id="sample-go">불러오기</button></div>
</section>
<section class="box"><h2>분위기 연출</h2>
  <div class="muted">분위기를 고르면 새 배치안을 만들어 마감·조명을 바꾸고, Claude가 가구와 소품을 배치합니다. 방 마감은 2D에서 방을 클릭해 바꿀 수 있습니다.</div>
  <div id="moods"></div>
  <div id="mood-status"></div>
</section>
<details class="box extras" id="extras"><summary>추가 기능</summary>
  <div class="extra"><h3>배치안·총 가격</h3><div id="variants"></div></div>
  <div class="extra"><h3>도면 고치기</h3><div id="plan-edit"></div></div>
  <div class="extra"><h3>말로 배치 요청 (Claude)</h3>
    <textarea id="arrange-text" rows="2" placeholder="예: 아기 방 꾸며 줘"></textarea>
    <button id="arrange-go" class="primary">배치 요청</button>
    <div id="arrange-status"></div>
  </div>
  <div class="extra"><h3>3D 1인칭 걷기</h3><button data-action="walk" data-kind="walk-toggle" id="walk-btn">1인칭 걷기 (F)</button></div>
  <div class="extra"><label class="check"><input type="checkbox" id="passage-toggle" /> 통로 폭 경고 보기 (60cm 미만, 노란 테두리)</label></div>
</details>
<div id="save-status"></div>`

  const cache = new Map<string, string>()
  const set = (id: string, html: string) => {
    if (cache.get(id) === html) return
    cache.set(id, html)
    root.querySelector(`#${id}`)!.innerHTML = html
  }

  function render() {
    const { design: d, ui } = app
    const get = lookup()
    const vText = violationTextsByItem(app.check)
    const wText = warningTextsByItem(app.check)

    // 선택한 가구 정보 카드(패널 맨 위)
    const sel = d.items.find((i) => i.id === d.selectedId)
    const sc = sel && get(sel.catalogId)
    set(
      'sel-card',
      sel && sc
        ? `<div class="box sel"><div class="sel-head"><span class="swatch" style="background:${esc(sc.color)}"></span><b>${esc(sc.name)}</b></div>
<div class="kv">크기 <b>${sc.width}×${sc.depth}×${sc.height} cm</b> (W×D×H)</div>
<div class="kv">가격 <b>${won(sc.price)}</b></div>
<div class="kv">회전 <b>${sel.rotation}°</b> · 위치 (${sel.x}, ${sel.y})</div>
${ruleLines(vText.get(sel.id), wText.get(sel.id))}
<div class="row"><button data-action="rotate">90° 회전 (R)</button><button data-action="delete" class="danger">삭제 (Delete)</button><button data-action="deselect">닫기 (Esc)</button></div></div>`
        : '',
    )

    // 방 마감 카드: 2D에서 방을 클릭했을 때(가구를 고른 동안은 숨김)
    set('room-card', ui.selectedRoom && !sel ? roomCardHtml(ui.selectedRoom) : '')

    // 분위기 연출 칸
    set('moods', MOODS.map((m) => `<div class="mood${d.mood === m.id ? ' on' : ''}" data-kind="mood-card">
<div class="mood-swatch"><span style="background:${FLOORS[m.dry.floor].swatch}"></span><span style="background:${WALLS[m.dry.wall].swatch}"></span><span style="background:${m.light.background}"></span></div>
<div class="mood-text"><b>${esc(m.name)}</b><div class="muted">${esc(m.summary)}</div></div>
<button data-action="mood-apply" data-mood="${m.id}"${moodView.busySince ? ' disabled' : ''}>적용</button></div>`).join(''))
    set('mood-status', arrangeStatusHtml(moodView, 'mood-retry'))

    // ① 로그인
    const a = ui.auth
    const dot = a.state === 'logged-in' ? 'on' : a.state === 'unknown' ? 'wait' : 'off'
    set(
      'auth',
      `<div class="auth-row"><span class="dot ${dot}"></span><b data-kind="auth-label">${esc(a.label)}</b>${a.account ? ` · ${esc(a.account)}` : ''}</div>
${a.email ? `<div class="muted">${esc(a.email)}</div>` : ''}
${a.state === 'no-cli' ? '<div class="err">Claude Code(claude 명령)가 설치되어 있어야 합니다.</div>' : ''}
<button data-action="login" class="${a.state === 'logged-in' ? '' : 'primary'}">${a.state === 'logged-in' ? '다시 연결' : 'Claude 계정 연결'}</button>
${ui.loginRequested && a.state !== 'logged-in' ? '<div class="muted">브라우저에 뜬 Claude 로그인 창에서 로그인을 마쳐 주세요. 상태는 자동으로 바뀝니다.</div>' : ''}`,
    )

    // ② 전용면적: 도면이 바뀌면 계산값을 보여 주고 입력칸도 자동으로 채운다(사용자 피드백 16:11)
    if (areaPlan !== d.plan) {
      areaPlan = d.plan
      areaNow = exclusiveArea(d.plan)
      const input = root.querySelector<HTMLInputElement>('#plan-area')!
      input.value = areaNow.exclusiveM2 > 0 ? areaNow.exclusiveM2.toFixed(1) : ''
      areaDirty = false
    }
    set('area-info', areaNow && areaNow.exclusiveM2 > 0 ? `<div class="area-info">${esc(formatExclusive(areaNow))}</div>` : '')

    // ② 평면도 상태
    set(
      'plan-status',
      `${ui.planBusySince ? `<div class="busy">평면도 분석 중… ${Math.floor((Date.now() - ui.planBusySince) / 1000)}초</div>` : ''}
${errorBox(ui.planError, 'plan-retry')}
<div class="muted">현재 도면: <b>${esc(d.plan.name)}</b> · 방 ${d.plan.rooms.length}개</div>`,
    )

    // ② 도면 고치기(선택 5)
    set('plan-edit', planEditHtml())

    // ③ 가구 목록: 가족 구성 선택 + 내 가구 + 목록
    const preset = PRESETS.find((p) => p.id === ui.presetId)
    let listHtml = ''
    if (d.custom.length) listHtml += `<div class="group">내 가구</div>${d.custom.map((c) => catRow(c)).join('')}`
    if (preset) {
      const counts = new Map<string, number>()
      for (const id of preset.items) counts.set(id, (counts.get(id) ?? 0) + 1)
      listHtml += `<div class="group">${esc(preset.name)} 추천</div>${[...counts].map(([id, n]) => {
        const c = CATALOG.find((x) => x.id === id)
        return c ? catRow(c, n) : ''
      }).join('')}`
    } else {
      const furn = CATALOG.filter((c) => c.category !== 'decor')
      const decor = CATALOG.filter((c) => c.category === 'decor')
      listHtml += `<div class="group">전체 가구 (${furn.length}종)</div>${furn.map((c) => catRow(c)).join('')}`
      listHtml += `<div class="group">분위기 소품 (${decor.length}종)</div>${decor.map((c) => catRow(c)).join('')}`
    }
    set(
      'furniture',
      `<label class="field">가족 구성 <select id="preset-pick"><option value="all"${ui.presetId === 'all' ? ' selected' : ''}>전체 목록</option>${PRESETS.map((p) => `<option value="${p.id}"${ui.presetId === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
<div class="muted">항목을 도면으로 끌어다 놓거나, 클릭하면 가장 큰 방 가운데에 놓입니다.</div>
<div class="cat-list">${listHtml}</div>`,
    )

    // ④ 상품 사진
    set('product-status', `${ui.productBusy ? '<div class="busy">상품 사진 분석 중…</div>' : ''}${errorBox(ui.productError, 'product-retry')}`)
    set('product-card', ui.productDraft ? productCard(ui.productDraft) : '')

    // 추가 기능: 배치안·총 가격(선택 3)
    set(
      'variants',
      `<div class="row variants"><select id="variant-pick" data-kind="variant-pick">${d.variants.map((v) => `<option value="${esc(v.id)}"${v.id === d.activeVariant ? ' selected' : ''}>${esc(v.name)}</option>`).join('')}</select>
<button data-action="variant-add" title="지금 배치를 복제해 새 배치안을 만듭니다">새 배치안</button><button data-action="variant-del"${d.variants.length <= 1 ? ' disabled' : ''}>삭제</button></div>
<div class="total" data-kind="total-price">가구 ${d.items.length}개 · 합계 <b>${won(totalPrice(d, CATALOG))}</b></div>`,
    )
    // 추가 기능: 통로 폭 경고 체크박스는 상태를 따라간다
    const pt = root.querySelector<HTMLInputElement>('#passage-toggle')!
    if (pt.checked !== ui.showPassage) pt.checked = ui.showPassage

    // ⑤ 놓인 가구 + 위반 요약
    const badCount = app.check.violations.length
    const warnCount = app.check.warnings.length
    set(
      'placed',
      `<div class="row summary-row"><div class="summary ${badCount ? 'has-bad' : ''}" data-kind="violation-summary">위반 ${badCount}건 · 경고 ${warnCount}건</div><button data-action="clear-items" data-kind="clear-items" class="danger"${d.items.length ? '' : ' disabled'}>가구 모두 빼기</button></div>
<div class="placed-list">${d.items.length ? d.items.map((it) => {
        const c = get(it.catalogId)
        const bad = vText.has(it.id)
        const warn = !bad && wText.has(it.id)
        return `<div class="placed${d.selectedId === it.id ? ' on' : ''}" data-select="${esc(it.id)}" data-kind="placed-item"${bad ? ' data-violation="true"' : ''}>
<span class="swatch" style="background:${esc(c?.color ?? '#999')}"></span><span class="name">${bad ? '<span class="warn-icon">⚠</span> ' : warn ? '<span class="caution-icon">△</span> ' : ''}${esc(c?.name ?? it.catalogId)}</span><span class="muted">${esc(it.id)}</span></div>`
      }).join('') : '<div class="muted">아직 놓인 가구가 없습니다.</div>'}</div>`,
    )

    // 말로 배치 요청 결과
    set('arrange-status', arrangeStatusHtml(arrangeView, 'arrange-retry'))

    const saveLabel = { idle: '', saving: '저장 중…', saved: '자동 저장됨 (saves/layout.json)', error: '저장 실패 — 다음 변경 때 다시 저장합니다' }[ui.saveStatus]
    set('save-status', `${ui.loadWarning ? `<div class="err">${esc(ui.loadWarning)}</div>` : ''}<div class="${ui.saveStatus === 'error' ? 'err' : 'muted'}">${saveLabel}</div>`)
  }
  onChange(render)

  // --- 이벤트(위임) ---
  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement
    const act = t.closest<HTMLElement>('[data-action]')?.dataset.action
    const sel = app.design.selectedId
    if (act === 'rotate' && sel) updateDesign((d) => rotateItem(d, sel))
    if (act === 'delete' && sel) updateDesign((d) => deleteItem(d, sel))
    if (act === 'deselect') updateDesign((d) => selectItem(d, null), { save: false })
    if (act === 'login') void login()
    if (act === 'plan-retry' && lastPlanReq) void convertPlan(lastPlanReq)
    if (act === 'product-retry' && lastProductReq) void readProductImage(lastProductReq)
    if (act === 'product-add') addDraft(root)
    if (act === 'product-cancel') updateUi({ productDraft: null })
    if (act === 'edit-toggle') updateUi({ editMode: !app.ui.editMode, editTarget: null, editError: null })
    if (act === 'edit-apply') applyEdit(root)
    if (act === 'edit-flip' && app.ui.editTarget) applyResult(flipHinge(app.design.plan, app.ui.editTarget.id))
    if (act === 'walk') toggleWalk()
    // 방 마감: 견본을 누르면 그 방, '모든 방에 적용'이면 모든 방
    const roomId = app.ui.selectedRoom
    const fin = t.closest<HTMLElement>('[data-floor], [data-wall]')
    if (roomId && fin && act === 'finish') {
      const patch = fin.dataset.floor ? { floor: fin.dataset.floor as FloorId } : { wall: fin.dataset.wall as WallId }
      updateDesign((d) => setRoomFinish(d, roomId, patch, finishOf(d.plan, d.finishes, roomId)))
    }
    if (roomId && (act === 'finish-all-floor' || act === 'finish-all-wall')) {
      const cur = finishOf(app.design.plan, app.design.finishes, roomId)
      const patch = act === 'finish-all-floor' ? { floor: cur.floor } : { wall: cur.wall }
      updateDesign((d) => setAllRoomsFinish(d, patch, (id) => finishOf(d.plan, d.finishes, id)))
    }
    if (act === 'room-close') updateUi({ selectedRoom: null })
    // 분위기 적용: 새 배치안 → 마감·조명 → Claude가 가구·소품 배치
    const moodId = t.closest<HTMLElement>('[data-mood]')?.dataset.mood as MoodId | undefined
    if (act === 'mood-apply' && moodId) void applyMood(moodId)
    if (act === 'mood-retry' && moodView.lastRequest) void runArrange(moodView.lastRequest, moodView)
    if (act === 'fit-area') fitArea(root)
    // 가구 초기화: 확인 뒤 지금 배치안의 가구만 모두 뺀다
    const n = app.design.items.length
    if (act === 'clear-items' && n && confirm(`놓인 가구 ${n}개를 모두 뺄까요?`)) updateDesign((d) => clearItems(d))
    if (act === 'variant-add') updateDesign((d) => addVariant(d))
    if (act === 'variant-del' && confirm('지금 배치안을 삭제할까요?')) updateDesign((d) => deleteVariant(d))
    const cat = t.closest<HTMLElement>('[data-catalog-id]')?.dataset.catalogId
    if (cat) updateDesign((d) => addItem(d, cat))
    const pick = t.closest<HTMLElement>('[data-select]')?.dataset.select
    if (pick) updateDesign((d) => selectItem(d, pick), { save: false })
    if (t.id === 'plan-go') void startPlan(root)
    if (t.id === 'arrange-go') void requestArrange(root.querySelector<HTMLTextAreaElement>('#arrange-text')!.value)
    if (act === 'arrange-retry' && arrangeView.lastRequest) void runArrange(arrangeView.lastRequest, arrangeView)
    if (t.id === 'sample-go') {
      const name = root.querySelector<HTMLSelectElement>('#sample-pick')!.value
      if (confirm('현재 작업을 덮어씁니다. 예시 도면과 배치로 바꿀까요?')) {
        updateDesign((d) => loadLayout(d, EXAMPLE_PLAN, 'example', SAMPLES[name].items))
      }
    }
  })
  root.addEventListener('input', (e) => {
    if ((e.target as HTMLElement).id === 'plan-area') areaDirty = true
  })
  root.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement
    if (t.id === 'preset-pick') updateUi({ presetId: t.value })
    if (t.id === 'variant-pick') updateDesign((d) => switchVariant(d, t.value))
    if (t.id === 'passage-toggle') updateUi({ showPassage: t.checked })
    if (t.id === 'product-file' && t.files?.[0]) {
      void readFile(t.files[0]).then((img) => readProductImage(img))
      t.value = ''
    }
  })
  root.addEventListener('dragstart', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-catalog-id]')
    if (!el || !e.dataTransfer) return
    e.dataTransfer.setData('text/catalog-id', el.dataset.catalogId!)
    e.dataTransfer.effectAllowed = 'copy'
  })

  render()
}

function planEditHtml() {
  const { ui, design: d } = app
  if (!ui.editMode) return `<button data-action="edit-toggle" class="edit-toggle">도면 고치기</button>`
  const t = ui.editTarget
  let body = '<div class="muted">2D 도면에서 고칠 벽이나 문·창문을 클릭하세요.</div>'
  if (t?.kind === 'wall') {
    const w = d.plan.walls.find((x) => x.id === t.id)
    if (w) {
      body = `<div><b>${esc(wallAxisLabel(d.plan, w.id))}</b> <span class="muted">${esc(w.id)}</span></div>
<label class="field">벽 길이(cm, 중심선 기준) <input id="edit-length" type="number" value="${Math.round(wallLength(w))}" /></label>
<div class="muted">늘리거나 줄이면 벽 가운데보다 오른쪽·아래에 있는 벽·방·가구가 함께 밀립니다.</div>
<button data-action="edit-apply" class="primary">적용</button>`
    }
  } else if (t?.kind === 'opening') {
    const o = d.plan.openings.find((x) => x.id === t.id)
    const w = o && d.plan.walls.find((x) => x.id === o.wall)
    if (o && w) {
      body = `<div><b>${o.type === 'door' ? '문' : '창문'}</b> <span class="muted">${esc(o.id)} · 폭 ${Math.round(o.width)}cm</span></div>
<label class="field">위치(벽 시작점에서 중심까지 cm, ${Math.ceil(o.width / 2)}~${Math.floor(wallLength(w) - o.width / 2)}) <input id="edit-t" type="number" value="${Math.round(o.t)}" /></label>
<div class="row"><button data-action="edit-apply" class="primary">적용</button>${o.type === 'door' ? '<button data-action="edit-flip">경첩 반대로</button>' : ''}</div>`
    }
  }
  return `<div class="edit-box"><div class="row" style="margin:0 0 6px"><b style="flex:1">도면 고치기 중</b><button data-action="edit-toggle">끝내기</button></div>${body}${ui.editError ? `<div class="err">${esc(ui.editError)}</div>` : ''}</div>`
}

function applyResult(r: EditResult) {
  if (!r.ok) return updateUi({ editError: r.error })
  const items = r.items.length ? r.items : undefined
  updateUi({ editError: null })
  updateDesign((d) => editPlan(d, r.plan, items))
}

function applyEdit(root: HTMLElement) {
  const t = app.ui.editTarget
  if (!t) return
  if (t.kind === 'wall') {
    const v = Number(root.querySelector<HTMLInputElement>('#edit-length')?.value)
    applyResult(setWallLength(app.design.plan, app.design.items, t.id, v))
  } else {
    const v = Number(root.querySelector<HTMLInputElement>('#edit-t')?.value)
    applyResult(setOpeningPosition(app.design.plan, t.id, v))
  }
}

function ruleLines(v?: string[], w?: string[]) {
  if (!v?.length && !w?.length) return '<div class="ok">규칙 위반 없음</div>'
  return `<div class="rules">${(v ?? []).map((t) => `<div class="bad">⚠ ${esc(t)}</div>`).join('')}${(w ?? []).map((t) => `<div class="caution">△ ${esc(t)}</div>`).join('')}</div>`
}

function catRow(c: CatalogItem, count?: number) {
  return `<div class="cat-item" draggable="true" data-catalog-id="${esc(c.id)}" title="클릭: 가장 큰 방에 놓기 · 끌기: 원하는 자리에 놓기">
<span class="swatch" style="background:${esc(c.color)}"></span><span class="name">${esc(c.name)}${count && count > 1 ? ` <b>×${count}</b>` : ''}</span>
<span class="muted">${c.width}×${c.depth}</span></div>`
}

function errorBox(err: ErrorView | null, retry: string) {
  if (!err) return ''
  const title =
    err.code === 'not-logged-in' ? '로그인 안 됨' : err.code === 'bad-format' ? '결과 형식 오류' : err.code === 'bad-request' ? '입력 확인' : 'Claude 호출 실패'
  // 로그인 안 됨·입력 문제는 같은 요청을 다시 보내도 안 되므로 '다시 시도'를 띄우지 않는다
  const canRetry = err.code !== 'not-logged-in' && err.code !== 'bad-request'
  return `<div class="errbox"><b>${title}</b><div>${esc(err.message)}</div>${canRetry ? `<button data-action="${retry}">다시 시도</button>` : ''}</div>`
}

function productCard(p: ProductInfo) {
  const cats = Object.entries(CATEGORY_LABELS).map(([k, v]) => `<option value="${k}"${k === p.category ? ' selected' : ''}>${v}</option>`).join('')
  return `<div class="draft"><div class="muted">읽은 내용을 확인하고 고친 뒤 추가하세요.</div>
<label class="field">이름 <input id="pd-name" value="${esc(p.name)}" /></label>
<label class="field">종류 <select id="pd-category">${cats}</select></label>
<div class="row3"><label class="field">폭 W <input id="pd-width" type="number" value="${p.width}" /></label><label class="field">깊이 D <input id="pd-depth" type="number" value="${p.depth}" /></label><label class="field">높이 H <input id="pd-height" type="number" value="${p.height}" /></label></div>
<label class="field">가격(원) <input id="pd-price" type="number" value="${p.price}" /></label>
<div class="row"><button data-action="product-add" class="primary">목록에 추가</button><button data-action="product-cancel">취소</button></div></div>`
}

function addDraft(root: HTMLElement) {
  const v = (id: string) => root.querySelector<HTMLInputElement>(`#${id}`)!.value
  const r = validateProduct({
    name: v('pd-name'),
    category: v('pd-category'),
    width: Number(v('pd-width')),
    depth: Number(v('pd-depth')),
    height: Number(v('pd-height')),
    price: Number(v('pd-price')),
  })
  if (!r.ok) {
    updateUi({ productError: { code: 'bad-format', message: r.errors.join(', ') } })
    return
  }
  const color = ['#8b6b53', '#6d8b74', '#7a6f9b', '#b07d62', '#5f7f99'][app.design.custom.length % 5]
  updateDesign((d) => addCustom(d, r.value!, color).state)
  updateUi({ productDraft: null, productError: null, presetId: app.ui.presetId })
}

function readFile(file: File): Promise<{ image: string; mediaType: string }> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve({ image: String(fr.result), mediaType: file.type || 'image/png' })
    fr.onerror = () => reject(fr.error)
    fr.readAsDataURL(file)
  })
}

async function startPlan(root: HTMLElement) {
  const input = root.querySelector<HTMLInputElement>('#plan-file')!
  const file = input.files?.[0]
  if (!file) {
    updateUi({ planError: { code: 'bad-request', message: '평면도 이미지를 먼저 골라 주세요' } })
    return
  }
  const img = await readFile(file)
  await convertPlan({ ...img, areaM2: typedArea(root) })
}

// 사용자가 직접 고친 전용면적만 보정에 쓴다(자동으로 채운 값은 지금 도면의 값이라 새 평면도에 쓰면 안 됨)
function typedArea(root: HTMLElement): number | null {
  const v = Number(root.querySelector<HTMLInputElement>('#plan-area')!.value)
  return areaDirty && v > 0 ? v : null
}

// 끌어다 놓은 평면도 이미지를 바로 변환한다(사용자 피드백 16:11)
export async function convertPlanFile(file: File) {
  if (!file.type.startsWith('image/')) {
    updateUi({ planError: { code: 'bad-request', message: '이미지 파일만 올릴 수 있습니다' } })
    return
  }
  if (app.design.items.length && !confirm('새 평면도로 바꾸면 지금 배치가 비워집니다. 계속할까요?')) return
  const root = document.querySelector<HTMLElement>('#panel')!
  const img = await readFile(file)
  await convertPlan({ ...img, areaM2: typedArea(root) })
}

// "이 면적으로 크기 맞추기": 도면 전체(가구 위치 포함)를 입력한 전용면적에 맞춘다
function fitArea(root: HTMLElement) {
  const v = Number(root.querySelector<HTMLInputElement>('#plan-area')!.value)
  if (!(v > 0)) {
    updateUi({ planError: { code: 'bad-request', message: '맞출 전용면적(㎡)을 입력해 주세요' } })
    return
  }
  updateUi({ planError: null })
  updateDesign((d) => {
    const r = fitPlanToExclusive(d.plan, d.items, v)
    return editPlan(d, r.plan, r.items)
  })
}

// 평면도 변환. 실패하면 원인을 보여 주고 이전 도면·배치는 그대로 둔다.
async function convertPlan(req: { image: string; mediaType: string; areaM2: number | null }) {
  lastPlanReq = req
  updateUi({ planBusySince: Date.now(), planError: null })
  const tick = setInterval(() => updateUi({}), 1000)
  try {
    const r = await fetch('/api/convert/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req) })
    const body = await r.json()
    if (!r.ok) throw body.error as ErrorView
    updateDesign((d) => setPlan(d, body.plan, 'uploaded'))
    updateUi({ planBusySince: null })
  } catch (e) {
    const err = (e as ErrorView)?.code ? (e as ErrorView) : { code: 'call-failed', message: String((e as Error)?.message ?? e) }
    updateUi({ planBusySince: null, planError: err })
  } finally {
    clearInterval(tick)
  }
}

async function readProductImage(req: { image: string; mediaType: string }) {
  lastProductReq = req
  updateUi({ productBusy: true, productError: null, productDraft: null })
  try {
    const r = await fetch('/api/convert/product', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req) })
    const body = await r.json()
    if (!r.ok) throw body.error as ErrorView
    updateUi({ productBusy: false, productDraft: body.product })
  } catch (e) {
    const err = (e as ErrorView)?.code ? (e as ErrorView) : { code: 'call-failed', message: String((e as Error)?.message ?? e) }
    updateUi({ productBusy: false, productError: err })
  }
}

// Claude 배치 요청의 화면 상태(말로 배치 요청 칸, 분위기 연출 칸이 따로 하나씩 가진다)
interface ArrangeView {
  busySince: number | null
  error: ErrorView | null
  message: string
  dropped: { catalogId: string; reason: string }[]
  lastRequest: string
  busyText: string
}
const newView = (busyText: string): ArrangeView => ({ busySince: null, error: null, message: '', dropped: [], lastRequest: '', busyText })
const arrangeView = newView('Claude가 배치하는 중…')
const moodView = newView('Claude가 분위기에 맞게 꾸미는 중…')

function arrangeStatusHtml(v: ArrangeView, retry: string) {
  if (v.busySince) return `<div class="busy">${esc(v.busyText)} ${Math.floor((Date.now() - v.busySince) / 1000)}초</div>`
  return `${errorBox(v.error, retry)}${v.message ? `<div class="ok" data-kind="arrange-result">${esc(v.message)}</div>` : ''}${v.dropped.length ? `<div class="caution">규칙 위반으로 뺀 것: ${v.dropped.map((x) => `${esc(CATALOG.find((c) => c.id === x.catalogId)?.name ?? x.catalogId)}(${esc(x.reason)})`).join(', ')}</div>` : ''}`
}

async function requestArrange(text: string) {
  if (!text.trim()) {
    Object.assign(arrangeView, { error: { code: 'bad-request', message: '요청 문장을 적어 주세요' }, message: '', dropped: [] })
    return rerender()
  }
  await runArrange(text, arrangeView)
}

// Claude에게 배치를 부탁하고, 규칙을 통과한 가구만 요청을 보낸 배치안에 더한다.
async function runArrange(text: string, view: ArrangeView) {
  Object.assign(view, { busySince: Date.now(), error: null, message: '', dropped: [], lastRequest: text })
  rerender()
  const tick = setInterval(rerender, 1000)
  const variantId = app.design.activeVariant
  try {
    const d = app.design
    const r = await fetch('/api/arrange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request: text, plan: d.plan, items: d.items, catalog: [...CATALOG, ...d.custom] }),
    })
    const body = await r.json()
    if (!r.ok) throw body.error as ErrorView
    // 기다리는 동안 다른 배치안으로 옮겼으면 요청한 배치안으로 돌아가서 더한다
    updateDesign((s) => {
      const base = s.activeVariant === variantId ? s : switchVariant(s, variantId)
      return (body.added as { catalogId: string; x: number; y: number; rotation: 0 | 90 | 180 | 270 }[]).reduce((acc, a) => addItem(acc, a.catalogId, { x: a.x, y: a.y }, a.rotation), base)
    })
    Object.assign(view, { busySince: null, message: `${body.message || '배치했습니다.'} (${body.added.length}개 추가)`, dropped: body.dropped })
  } catch (e) {
    const err = (e as ErrorView)?.code ? (e as ErrorView) : { code: 'call-failed', message: String((e as Error)?.message ?? e) }
    Object.assign(view, { busySince: null, error: err })
  } finally {
    clearInterval(tick)
    rerender()
  }
}

// 분위기 적용: 확인 → 분위기 이름의 빈 새 배치안 + 마감·조명 → Claude가 가구·소품 배치(사용자 피드백 16:37)
async function applyMood(id: MoodId) {
  const mood = moodById(id)!
  if (!confirm(`'${mood.name}' 분위기를 적용할까요?\n지금 배치는 그대로 두고 새 배치안을 만든 뒤, Claude가 가구와 소품을 배치합니다(30초~1분).`)) return
  updateUi({ selectedRoom: null })
  updateDesign((d) => startMoodVariant(d, id))
  await runArrange(moodRequest(mood), moodView)
}

// 방 마감 카드: 바닥 6종, 벽 6종 견본
function roomCardHtml(roomId: string) {
  const d = app.design
  const room = d.plan.rooms.find((r) => r.id === roomId)
  if (!room) return ''
  const f = finishOf(d.plan, d.finishes, roomId)
  const sw = (kind: 'floor' | 'wall', id: string, name: string, color: string, on: boolean) =>
    `<button class="swatch-btn${on ? ' on' : ''}" data-action="finish" data-${kind}="${id}" title="${esc(name)}" data-kind="finish-${kind}"><span class="chip" style="background:${color}"></span><span>${esc(name)}</span></button>`
  return `<div class="box sel room-card" data-kind="room-card"><div class="sel-head"><b>방 마감 · ${esc(room.name)}</b></div>
<div class="kv">바닥</div><div class="swatches">${Object.entries(FLOORS).map(([id, v]) => sw('floor', id, v.name, v.swatch, f.floor === id)).join('')}</div>
<div class="kv">벽</div><div class="swatches">${Object.entries(WALLS).map(([id, v]) => sw('wall', id, v.name, v.swatch, f.wall === id)).join('')}</div>
<div class="row"><button data-action="finish-all-floor">이 바닥을 모든 방에</button><button data-action="finish-all-wall">이 벽을 모든 방에</button><button data-action="room-close">닫기 (Esc)</button></div></div>`
}

async function login() {
  await fetch('/api/auth/login', { method: 'POST' })
  updateUi({ loginRequested: true })
}

export async function refreshAuth() {
  try {
    const r = await fetch('/api/auth/status')
    const s = await r.json()
    const a = app.ui.auth
    if (a.state !== s.state || a.email !== s.email || a.account !== s.account) updateUi({ auth: s })
  } catch {
    // 서버가 잠깐 안 될 때는 다음 확인을 기다린다
  }
}

void RULE_NAMES

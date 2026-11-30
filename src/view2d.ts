// 가운데 2D 평면도(SVG). 상태를 읽어 그리고, 드래그·확대·끌어다 놓기는 상태를 바꾸는 함수로만 처리한다.
import { app, lookup, onChange, save, updateDesign, updateUi } from './store.ts'
import { esc, furniturePart, planParts } from './view2d-model.ts'
import { nearestEditTarget, planBounds, pointInPolygon, screenToPlan, type ViewBox } from '../shared/geometry.ts'
import { FLOORS, finishOf } from '../shared/finishes.ts'
import { addItem, moveItem, selectItem } from '../shared/state.ts'
import { violationTextsByItem, warningTextsByItem } from '../shared/rules.ts'
import type { Plan } from '../shared/types.ts'

const NS = 'http://www.w3.org/2000/svg'

export function initView2d(host: HTMLElement, tooltip: HTMLElement) {
  host.innerHTML = `<svg data-kind="plan2d" preserveAspectRatio="xMidYMid meet"><g id="plan-layer"></g><g id="furn-layer"></g></svg>
<div class="hint2d">드래그: 가구 이동 · 빈 곳 드래그: 화면 이동 · 휠: 확대/축소 · R: 회전 · Delete: 삭제</div>`
  const svg = host.querySelector('svg')!
  const planLayer = svg.querySelector<SVGGElement>('#plan-layer')!
  const furnLayer = svg.querySelector<SVGGElement>('#furn-layer')!
  let vb: ViewBox = { x: 0, y: 0, w: 100, h: 100 }
  let drawnPlan: Plan | null = null

  // 도면 전체가 들어오게 축척을 맞춘다
  const fit = (plan: Plan) => {
    const b = planBounds(plan)
    const pad = 40
    vb = { x: b.minX - pad, y: b.minY - pad, w: b.maxX - b.minX + pad * 2, h: b.maxY - b.minY + pad * 2 }
    applyVb()
  }
  const applyVb = () => svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`)
  const toPlan = (e: { clientX: number; clientY: number }) => screenToPlan(vb, svg.getBoundingClientRect(), e.clientX, e.clientY)

  function render() {
    const d = app.design
    if (drawnPlan !== d.plan) {
      planLayer.innerHTML = planParts(d.plan).map((p) => p.svg).join('')
      // 도면을 고치는 중에는 화면을 다시 맞추지 않는다(보던 자리 유지)
      if (!drawnPlan || !app.ui.editMode) fit(d.plan)
      drawnPlan = d.plan
    }
    // 방 바닥색은 고른 마감을 따르고, 마감을 고르는 방은 파란 테두리
    planLayer.querySelectorAll<SVGPolygonElement>('[data-kind="room"]').forEach((el) => {
      const id = el.getAttribute('data-room')!
      el.setAttribute('fill', FLOORS[finishOf(d.plan, d.finishes, id).floor].plan2d)
      const on = app.ui.selectedRoom === id
      el.setAttribute('stroke', on ? '#2f6fed' : 'none')
      el.setAttribute('stroke-width', on ? '6' : '0')
      el.setAttribute('stroke-dasharray', on ? '14 8' : '')
    })
    const marks = {
      violation: new Set(app.check.violations.flatMap((v) => v.items)),
      warning: new Set(app.check.warnings.map((w) => w.item)),
      selected: d.selectedId,
    }
    const get = lookup()
    // 낮은 가구(러그)를 먼저 그려 다른 가구 아래에 깔리게 한다
    const items = [...d.items].sort((a, b) => (get(a.catalogId)?.height ?? 0) - (get(b.catalogId)?.height ?? 0))
    furnLayer.innerHTML = items
      .map((it) => {
        const c = get(it.catalogId)
        return c ? furniturePart(it, c, marks) : ''
      })
      .join('')
    // 도면 고치기 모드: 가구는 흐리게, 고른 벽·문은 파랗게
    svg.classList.toggle('editing', app.ui.editMode)
    planLayer.querySelectorAll('.edit-on').forEach((e) => e.classList.remove('edit-on'))
    const t = app.ui.editTarget
    if (app.ui.editMode && t) {
      const sel = t.kind === 'wall' ? `[data-wall="${CSS.escape(t.id)}"]` : `[data-kind="door"][data-id="${CSS.escape(t.id)}"], [data-kind="window"][data-id="${CSS.escape(t.id)}"], [data-kind="door-swing"][data-id="${CSS.escape(t.id)}"]`
      planLayer.querySelectorAll(sel).forEach((e) => e.classList.add('edit-on'))
    }
  }
  onChange(render)

  // --- 드래그(가구 이동)와 화면 이동 ---
  type Drag = { kind: 'item'; id: string; dx: number; dy: number; moved: boolean; sx: number; sy: number } | { kind: 'pan'; sx: number; sy: number; vb0: ViewBox; moved: boolean }
  let drag: Drag | null = null

  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    // 도면 고치기 모드에서는 벽·문·창문을 고른다
    if (app.ui.editMode) {
      // 선이 가늘어 정확히 맞히기 어려우므로 화면 12px 안의 가장 가까운 문·창문, 없으면 벽을 고른다
      const r = svg.getBoundingClientRect()
      const tol = 12 / Math.min(r.width / vb.w, r.height / vb.h)
      const hit = nearestEditTarget(app.design.plan, toPlan(e), tol)
      if (hit) {
        updateUi({ editTarget: hit, editError: null })
        return
      }
    }
    const g = (e.target as Element).closest('[data-kind="furniture"]')
    svg.setPointerCapture(e.pointerId)
    if (g) {
      const id = g.getAttribute('data-id')!
      const it = app.design.items.find((i) => i.id === id)
      if (!it) return
      const p = toPlan(e)
      drag = { kind: 'item', id, dx: it.x - p.x, dy: it.y - p.y, moved: false, sx: e.clientX, sy: e.clientY }
      if (app.ui.selectedRoom) updateUi({ selectedRoom: null })
      if (app.design.selectedId !== id) updateDesign((d) => selectItem(d, id), { save: false })
    } else {
      drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, vb0: { ...vb }, moved: false }
    }
  })

  svg.addEventListener('pointermove', (e) => {
    if (!drag) {
      showTooltip(e)
      return
    }
    if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 3) drag.moved = true
    if (!drag.moved) return
    hideTooltip()
    if (drag.kind === 'item') {
      const p = toPlan(e)
      const d = drag
      updateDesign((s) => moveItem(s, d.id, p.x + d.dx, p.y + d.dy), { save: false })
    } else {
      const r = svg.getBoundingClientRect()
      const s = Math.min(r.width / drag.vb0.w, r.height / drag.vb0.h)
      vb = { ...drag.vb0, x: drag.vb0.x - (e.clientX - drag.sx) / s, y: drag.vb0.y - (e.clientY - drag.sy) / s }
      applyVb()
    }
  })

  const end = () => {
    if (!drag) return
    const d = drag
    drag = null
    // 가구를 놓았을 때만 저장한다(드래그 중에는 저장하지 않음)
    if (d.kind === 'item' && d.moved) void save()
    // 빈 곳을 끌지 않고 누르면: 가구 선택을 풀고, 그 자리의 방을 마감 고르기 대상으로 고른다(사용자 피드백 16:37)
    if (d.kind === 'pan' && !d.moved && !app.ui.editMode) {
      if (app.design.selectedId) updateDesign((s) => selectItem(s, null), { save: false })
      const p = screenToPlan(vb, svg.getBoundingClientRect(), d.sx, d.sy)
      const room = app.design.plan.rooms.find((r) => pointInPolygon(p, r.polygon))
      updateUi({ selectedRoom: room?.id ?? null })
    }
  }
  svg.addEventListener('pointerup', end)
  svg.addEventListener('pointercancel', end)
  svg.addEventListener('pointerleave', hideTooltip)

  // 휠: 마우스 위치를 중심으로 확대·축소
  svg.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      const p = toPlan(e)
      const k = Math.exp(e.deltaY * 0.0015)
      const w = Math.min(Math.max(vb.w * k, 100), 20000)
      const ratio = w / vb.w
      vb = { x: p.x - (p.x - vb.x) * ratio, y: p.y - (p.y - vb.y) * ratio, w, h: vb.h * ratio }
      applyVb()
    },
    { passive: false },
  )

  // 왼쪽 목록에서 끌어다 놓기
  svg.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types.includes('text/catalog-id')) e.preventDefault()
  })
  svg.addEventListener('drop', (e) => {
    const id = e.dataTransfer?.getData('text/catalog-id')
    if (!id) return
    e.preventDefault()
    const p = toPlan(e)
    updateDesign((s) => addItem(s, id, p))
  })

  // 툴팁: 위반·경고 문구
  function showTooltip(e: PointerEvent) {
    const g = (e.target as Element).closest('[data-kind="furniture"]')
    if (!g) return hideTooltip()
    const id = g.getAttribute('data-id')!
    const it = app.design.items.find((i) => i.id === id)
    const c = it && lookup()(it.catalogId)
    if (!c) return hideTooltip()
    const v = violationTextsByItem(app.check).get(id) ?? []
    const w = warningTextsByItem(app.check).get(id) ?? []
    const lines = [...v.map((t) => `<div class="tt-bad">⚠ ${esc(t)}</div>`), ...w.map((t) => `<div class="tt-warn">△ ${esc(t)}</div>`)]
    tooltip.innerHTML = `<div class="tt-title">${esc(c.name)}</div>${lines.length ? lines.join('') : '<div class="tt-ok">규칙 위반 없음</div>'}`
    tooltip.style.display = 'block'
    tooltip.style.left = `${e.clientX + 14}px`
    tooltip.style.top = `${e.clientY + 14}px`
  }
  function hideTooltip() {
    tooltip.style.display = 'none'
  }

  void NS
  render()
}

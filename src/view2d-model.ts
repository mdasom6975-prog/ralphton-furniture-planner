// 2D 도면 SVG를 문자열로 만든다. 화면과 테스트(요소 개수)가 같은 함수를 쓴다.
import type { CatalogItem, Fixture, LayoutItem, Plan } from '../shared/types.ts'
import {
  doorSwing,
  footprintRect,
  formatArea,
  frontDirection,
  planBounds,
  pointOnWall,
  polygonCentroid,
  roomAreaM2,
  wallDir,
  wallLength,
} from '../shared/geometry.ts'

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const f = (n: number) => +n.toFixed(2)

export interface Part {
  kind: 'room' | 'wall' | 'door' | 'door-swing' | 'window' | 'room-label' | 'fixture'
  svg: string
}

// 설비 기호. 가운데 (0,0), 가로 W(정면 폭)·세로 D, 정면은 +y(아래). 회전은 가구와 같다.
export function fixtureSvg(fx: Fixture): string {
  const W = fx.width
  const D = fx.depth
  const x0 = -W / 2
  const y0 = -D / 2
  const line = 'fill="#ffffff" stroke="#6b7280" stroke-width="1.5"'
  let body = ''
  switch (fx.type) {
    case 'toilet': {
      // 뒤쪽 물탱크 + 앞쪽 둥근 변좌
      const tank = Math.min(D * 0.3, 22)
      body = `<rect x="${f(x0)}" y="${f(y0)}" width="${f(W)}" height="${f(tank)}" rx="3" ${line} />
<ellipse cx="0" cy="${f(y0 + tank + (D - tank) / 2)}" rx="${f(W * 0.42)}" ry="${f((D - tank) / 2)}" ${line} />`
      break
    }
    case 'washbasin':
      body = `<rect x="${f(x0)}" y="${f(y0)}" width="${f(W)}" height="${f(D)}" rx="6" ${line} /><ellipse cx="0" cy="${f(D * 0.05)}" rx="${f(W * 0.32)}" ry="${f(D * 0.3)}" ${line} />`
      break
    case 'bathtub':
      body = `<rect x="${f(x0)}" y="${f(y0)}" width="${f(W)}" height="${f(D)}" rx="4" ${line} /><rect x="${f(x0 + 7)}" y="${f(y0 + 7)}" width="${f(W - 14)}" height="${f(D - 14)}" rx="${f(Math.min(W, D) / 3)}" ${line} />`
      break
    case 'shower':
      body = `<rect x="${f(x0)}" y="${f(y0)}" width="${f(W)}" height="${f(D)}" ${line} /><line x1="${f(x0)}" y1="${f(y0)}" x2="${f(-x0)}" y2="${f(-y0)}" stroke="#9ca3af" /><line x1="${f(-x0)}" y1="${f(y0)}" x2="${f(x0)}" y2="${f(-y0)}" stroke="#9ca3af" />`
      break
    case 'counter':
      body = `<rect x="${f(x0)}" y="${f(y0)}" width="${f(W)}" height="${f(D)}" fill="#e5e1d8" stroke="#6b7280" stroke-width="1.5" />`
      break
    case 'kitchen-sink':
      body = `<rect x="${f(x0)}" y="${f(y0)}" width="${f(W)}" height="${f(D)}" rx="3" ${line} /><rect x="${f(x0 + 5)}" y="${f(y0 + 5)}" width="${f(W - 10)}" height="${f(D - 10)}" rx="4" fill="#dbe4ee" stroke="#6b7280" />`
      break
    case 'cooktop': {
      const r = Math.min(W, D) / 5
      body = `<rect x="${f(x0)}" y="${f(y0)}" width="${f(W)}" height="${f(D)}" fill="#3f3f46" stroke="#27272a" />` +
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => `<circle cx="${f((sx * W) / 4)}" cy="${f((sy * D) / 4)}" r="${f(r)}" fill="none" stroke="#d4d4d8" stroke-width="1.5" />`).join('')
      break
    }
  }
  return `<g data-kind="fixture" data-id="${esc(fx.id)}" data-type="${fx.type}" transform="translate(${f(fx.x)} ${f(fx.y)}) rotate(${fx.rotation})">${body}</g>`
}

// 도면(방 바닥, 벽, 문, 여닫이 호, 창문, 방 이름)을 조각 목록으로 만든다.
export function planParts(plan: Plan): Part[] {
  const parts: Part[] = []
  for (const r of plan.rooms) {
    const pts = r.polygon.map((p) => `${f(p.x)},${f(p.y)}`).join(' ')
    parts.push({ kind: 'room', svg: `<polygon data-kind="room" data-room="${esc(r.id)}" points="${pts}" fill="#efe4d2" />` })
  }
  for (const w of plan.walls) {
    const len = wallLength(w)
    const d = wallDir(w)
    const ops = plan.openings
      .filter((o) => o.wall === w.id)
      .map((o) => [Math.max(0, o.t - o.width / 2), Math.min(len, o.t + o.width / 2)] as const)
      .sort((a, b) => a[0] - b[0])
    const segs: [number, number][] = []
    let cur = 0
    for (const [s, e] of ops) {
      if (s > cur) segs.push([cur, s])
      cur = Math.max(cur, e)
    }
    if (cur < len) segs.push([cur, len])
    // 끝을 두께 절반만큼 늘려 모서리가 비지 않게 한다
    const lines = segs
      .map(([s, e]) => {
        const s2 = s === 0 ? -w.thickness / 2 : s
        const e2 = e === len ? len + w.thickness / 2 : e
        return `<line x1="${f(w.a.x + d.x * s2)}" y1="${f(w.a.y + d.y * s2)}" x2="${f(w.a.x + d.x * e2)}" y2="${f(w.a.y + d.y * e2)}" stroke-width="${w.thickness}" />`
      })
      .join('')
    parts.push({ kind: 'wall', svg: `<g data-kind="wall" data-wall="${esc(w.id)}" stroke="#3b3b3b">${lines}</g>` })
  }
  for (const o of plan.openings) {
    const w = plan.walls.find((x) => x.id === o.wall)
    if (!w) continue
    const p1 = pointOnWall(w, o.t - o.width / 2)
    const p2 = pointOnWall(w, o.t + o.width / 2)
    if (o.type === 'window') {
      const d = wallDir(w)
      const n = { x: -d.y, y: d.x }
      const off = w.thickness / 4
      const line = (k: number) =>
        `<line x1="${f(p1.x + n.x * k)}" y1="${f(p1.y + n.y * k)}" x2="${f(p2.x + n.x * k)}" y2="${f(p2.y + n.y * k)}" />`
      parts.push({
        kind: 'window',
        svg: `<g data-kind="window" data-id="${esc(o.id)}"><line x1="${f(p1.x)}" y1="${f(p1.y)}" x2="${f(p2.x)}" y2="${f(p2.y)}" stroke="#ffffff" stroke-width="${w.thickness}" /><g stroke="#5aa9e6" stroke-width="3">${line(off)}${line(-off)}</g></g>`,
      })
      continue
    }
    const s = doorSwing(plan, o)
    if (!s) continue
    const r = s.radius
    const closed = { x: s.hinge.x + s.along.x * r, y: s.hinge.y + s.along.y * r }
    const open = { x: s.hinge.x + s.into.x * r, y: s.hinge.y + s.into.y * r }
    // 닫힌 끝에서 열린 끝으로 가는 호의 방향(외적 부호)
    const cross = s.along.x * s.into.y - s.along.y * s.into.x
    const sweep = cross > 0 ? 1 : 0
    parts.push({
      kind: 'door',
      svg: `<g data-kind="door" data-id="${esc(o.id)}"><line x1="${f(p1.x)}" y1="${f(p1.y)}" x2="${f(p2.x)}" y2="${f(p2.y)}" stroke="#efe4d2" stroke-width="${w.thickness}" /><line x1="${f(s.hinge.x)}" y1="${f(s.hinge.y)}" x2="${f(open.x)}" y2="${f(open.y)}" stroke="#555" stroke-width="3" /></g>`,
    })
    parts.push({
      kind: 'door-swing',
      svg: `<path data-kind="door-swing" data-id="${esc(o.id)}" d="M ${f(closed.x)} ${f(closed.y)} A ${f(r)} ${f(r)} 0 0 ${sweep} ${f(open.x)} ${f(open.y)}" fill="none" stroke="#888" stroke-width="1.5" stroke-dasharray="6 5" />`,
    })
  }
  for (const fx of plan.fixtures ?? []) parts.push({ kind: 'fixture', svg: fixtureSvg(fx) })
  // 방 이름 글자 크기는 도면 크기에 비례(작은 도면·큰 도면 모두 읽히게)
  const b = planBounds(plan)
  const fs = Math.max(b.maxX - b.minX, b.maxY - b.minY) / 34
  for (const r of plan.rooms) {
    const c = polygonCentroid(r.polygon)
    const area = formatArea(roomAreaM2(r))
    parts.push({
      kind: 'room-label',
      svg: `<text data-kind="room-label" data-room="${esc(r.id)}" x="${f(c.x)}" y="${f(c.y)}" text-anchor="middle" class="room-label"><tspan x="${f(c.x)}" dy="${f(-fs * 0.2)}" class="room-name" font-size="${f(fs)}">${esc(r.name)}</tspan><tspan x="${f(c.x)}" dy="${f(fs * 1.1)}" class="room-area" font-size="${f(fs * 0.75)}">${area}</tspan></text>`,
    })
  }
  return parts
}

export function planElementCounts(plan: Plan): Record<string, number> {
  const c: Record<string, number> = { wall: 0, door: 0, 'door-swing': 0, window: 0, 'room-label': 0 }
  if (plan.fixtures?.length) c.fixture = 0
  for (const p of planParts(plan)) if (p.kind in c) c[p.kind]++
  return c
}

export interface FurnitureMarks {
  violation: Set<string>
  warning: Set<string>
  selected: string | null
}

// 가구 하나: 색 사각형 + 이름 + 크기 + 정면 표시선. 위반은 빨강, 경고는 노랑 테두리.
export function furniturePart(it: LayoutItem, c: CatalogItem, marks: FurnitureMarks): string {
  const r = footprintRect(it, c)
  const w = r.maxX - r.minX
  const h = r.maxY - r.minY
  const bad = marks.violation.has(it.id)
  const warn = !bad && marks.warning.has(it.id)
  const sel = marks.selected === it.id
  const stroke = bad ? '#e5252a' : warn ? '#f2b705' : 'rgba(0,0,0,0.35)'
  const sw = bad || warn ? 5 : 1.5
  const fd = frontDirection(it.rotation)
  const front =
    fd.y === 1
      ? [r.minX, r.maxY, r.maxX, r.maxY]
      : fd.y === -1
        ? [r.minX, r.minY, r.maxX, r.minY]
        : fd.x === 1
          ? [r.maxX, r.minY, r.maxX, r.maxY]
          : [r.minX, r.minY, r.minX, r.maxY]
  const fs = Math.max(9, Math.min(16, Math.min(w, h) / 4))
  const label = c.name.length > 10 ? c.name.slice(0, 10) + '…' : c.name
  return `<g data-kind="furniture" data-id="${esc(it.id)}"${bad ? ' data-violation="true"' : ''}${warn ? ' data-warning="true"' : ''}${sel ? ' data-selected="true"' : ''} class="furniture">
<rect x="${f(r.minX)}" y="${f(r.minY)}" width="${f(w)}" height="${f(h)}" fill="${esc(c.color)}" fill-opacity="${c.height <= 2 ? 0.45 : 0.85}" stroke="${stroke}" stroke-width="${sw}" />
<line x1="${f(front[0])}" y1="${f(front[1])}" x2="${f(front[2])}" y2="${f(front[3])}" stroke="rgba(255,255,255,0.9)" stroke-width="3" />
${sel ? `<rect x="${f(r.minX - 6)}" y="${f(r.minY - 6)}" width="${f(w + 12)}" height="${f(h + 12)}" fill="none" stroke="#2f6fed" stroke-width="2" stroke-dasharray="8 4" />` : ''}
<text x="${f(it.x)}" y="${f(it.y)}" text-anchor="middle" font-size="${f(fs)}" class="f-label"><tspan x="${f(it.x)}" dy="-2">${esc(label)}</tspan><tspan x="${f(it.x)}" dy="${f(fs + 1)}" class="f-size">${c.width}×${c.depth}</tspan></text>
</g>`
}

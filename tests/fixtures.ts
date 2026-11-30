// 테스트용 데이터 읽기와 "다른 도면" 만들기. 정답 파일 자체는 고치지 않는다.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { CatalogItem, Layout, LayoutItem, Plan } from '../shared/types.ts'

const root = resolve(import.meta.dirname, '..')
export const readJson = <T>(p: string): T => JSON.parse(readFileSync(resolve(root, p), 'utf8')) as T

export const examplePlan = () => readJson<Plan>('data/plans/example/plan.json')
export const catalog = () => readJson<CatalogItem[]>('data/catalog.json')
export const sample = (n: string) => readJson<Layout>(`samples/sample-${n}.json`)
export const answers = () => readJson<Record<string, any>>('samples/answers.json')

const W = 1100

// 예시 도면을 좌우로 뒤집고 id·방 이름을 모두 바꾼 "다른 도면"
export function mirroredPlan(): Plan {
  const p = examplePlan()
  const fx = (pt: { x: number; y: number }) => ({ x: W - pt.x, y: pt.y })
  const rid = (id: string) => `room-${id}-m`
  return {
    name: '뒤집은 도면',
    ceilingHeight: p.ceilingHeight,
    walls: p.walls.map((w) => ({ ...w, id: `wall-${w.id}-m`, a: fx(w.a), b: fx(w.b) })),
    openings: p.openings.map((o) =>
      o.type === 'door'
        ? { ...o, id: `op-${o.id}-m`, wall: `wall-${o.wall}-m`, opensInto: rid(o.opensInto) }
        : { ...o, id: `op-${o.id}-m`, wall: `wall-${o.wall}-m` },
    ),
    // 좌우로 뒤집으면 방향이 반대가 되므로 시계 방향이 되게 순서를 뒤집는다
    rooms: p.rooms.map((r, i) => ({ id: rid(r.id), name: `방${i + 1}`, polygon: r.polygon.map(fx).reverse() })),
  }
}

export function mirroredItems(items: LayoutItem[]): LayoutItem[] {
  const rot = { 0: 0, 90: 270, 180: 180, 270: 90 } as const
  return items.map((i) => ({ ...i, x: W - i.x, rotation: rot[i.rotation] }))
}

// 방 2개, 벽 4개짜리 직사각형 도면
export function smallPlan(): Plan {
  return {
    name: '작은 도면',
    ceilingHeight: 240,
    walls: [
      { id: 'a', a: { x: 0, y: 0 }, b: { x: 600, y: 0 }, thickness: 20 },
      { id: 'b', a: { x: 600, y: 0 }, b: { x: 600, y: 400 }, thickness: 20 },
      { id: 'c', a: { x: 600, y: 400 }, b: { x: 0, y: 400 }, thickness: 20 },
      { id: 'd', a: { x: 0, y: 400 }, b: { x: 0, y: 0 }, thickness: 20 },
    ],
    openings: [
      { id: 'door1', type: 'door', wall: 'a', t: 150, width: 90, hinge: 'start', opensInto: 'k1' },
      { id: 'win1', type: 'window', wall: 'c', t: 300, width: 150 },
    ],
    rooms: [
      { id: 'k1', name: '주방', polygon: [{ x: 10, y: 10 }, { x: 300, y: 10 }, { x: 300, y: 390 }, { x: 10, y: 390 }] },
      { id: 'k2', name: '침실', polygon: [{ x: 300, y: 10 }, { x: 590, y: 10 }, { x: 590, y: 390 }, { x: 300, y: 390 }] },
    ],
  }
}

export const lookupOf = (cat: CatalogItem[]) => (id: string) => cat.find((c) => c.id === id)

// 위반 목록을 비교하기 쉽게 정렬된 문자열로
export function normViolations(vs: { rule: string; items: string[] }[]): string[] {
  return vs.map((v) => `${v.rule}:${[...v.items].sort().join(',')}`).sort()
}

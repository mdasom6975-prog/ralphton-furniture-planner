// 방별 마감 시안과 분위기(사용자 피드백 2026-11-30 16:37). three.js 없이 쓰는 정의와 계산.
import type { Plan } from './types.ts'
import { floorKind } from './look.ts'
import { pointInPolygon } from './geometry.ts'

export type FloorId = 'oak' | 'walnut' | 'herringbone' | 'jangpan' | 'tile-white' | 'marble'
export type WallId = 'white' | 'beige' | 'gray' | 'sage' | 'stripe' | 'wood-panel'

export interface RoomFinish {
  floor: FloorId
  wall: WallId
}

/** 2D 바닥색과 견본색(swatch), 3D 무늬 종류 */
export const FLOORS: Record<FloorId, { name: string; swatch: string; plan2d: string }> = {
  oak: { name: '밝은 오크 마루', swatch: '#d9b98c', plan2d: '#efe1c8' },
  walnut: { name: '진한 월넛 마루', swatch: '#7a5236', plan2d: '#d9c2a8' },
  herringbone: { name: '헤링본 마루', swatch: '#c49a6c', plan2d: '#ead6b8' },
  jangpan: { name: '베이지 장판', swatch: '#e3cfa6', plan2d: '#f2e6cc' },
  'tile-white': { name: '흰 타일', swatch: '#e9e8e4', plan2d: '#f1f1ee' },
  marble: { name: '대리석', swatch: '#eeeae6', plan2d: '#f4f1ee' },
}

export const WALLS: Record<WallId, { name: string; swatch: string }> = {
  white: { name: '흰 페인트', swatch: '#f4f2ee' },
  beige: { name: '따뜻한 베이지', swatch: '#e8dcc6' },
  gray: { name: '그레이', swatch: '#c9cacb' },
  sage: { name: '세이지 그린', swatch: '#c3cfb8' },
  stripe: { name: '줄무늬 벽지', swatch: '#eae3d6' },
  'wood-panel': { name: '우드 패널', swatch: '#a67c55' },
}

// 고르지 않은 방의 기본 마감: 물 쓰는 곳·바깥과 닿는 곳은 흰 타일, 나머지는 밝은 오크 마루, 벽은 흰 페인트
export function defaultFinish(roomName: string): RoomFinish {
  return { floor: floorKind(roomName) === 'tile' ? 'tile-white' : 'oak', wall: 'white' }
}

export type MoodId = 'resort' | 'christmas' | 'hotel' | 'nordic' | 'modern'

export interface Mood {
  id: MoodId
  name: string
  /** 화면 설명 한 줄 */
  summary: string
  /** 마루 쓰는 방 / 타일 쓰는 방의 마감 */
  dry: RoomFinish
  wet: RoomFinish
  /** 3D 조명 */
  light: { sun: string; sunIntensity: number; sky: string; ground: string; hemiIntensity: number; background: string; exposure: number }
  /** 어울리는 소품(decor id) */
  decor: string[]
  /** Claude에게 줄 배치 설명 */
  prompt: string
}

export const MOODS: Mood[] = [
  {
    id: 'resort',
    name: '휴양지 리조트',
    summary: '밝은 원목과 라탄, 야자수, 시원한 햇살',
    dry: { floor: 'oak', wall: 'white' },
    wet: { floor: 'marble', wall: 'white' },
    light: { sun: '#fff6e0', sunIntensity: 3.0, sky: '#e8f6ff', ground: '#cdb48d', hemiIntensity: 1.0, background: '#cfe9f5', exposure: 1.12 },
    decor: ['palm', 'monstera', 'rattan-basket', 'art-beach', 'vase-flowers'],
    prompt: '휴양지 리조트처럼 넓고 시원하게. 가구는 창가 쪽으로 여유 있게 두고, 거실과 침실에 야자수·몬스테라 같은 큰 식물을 두세 개, 라탄 바구니, 바다 그림 액자를 걸어 줘.',
  },
  {
    id: 'christmas',
    name: '겨울 크리스마스',
    summary: '트리와 선물, 리스와 전구, 따뜻한 조명',
    dry: { floor: 'walnut', wall: 'beige' },
    wet: { floor: 'tile-white', wall: 'white' },
    light: { sun: '#ffd9a8', sunIntensity: 1.6, sky: '#ffe7c7', ground: '#6b4a32', hemiIntensity: 0.8, background: '#c9d6e3', exposure: 1.0 },
    decor: ['christmas-tree', 'gift-box', 'gift-box', 'wreath', 'string-lights', 'candle'],
    prompt: '겨울 크리스마스 분위기로 아늑하게. 거실 구석에 크리스마스 트리를 두고 그 앞에 선물 상자 두세 개, 현관이나 거실 벽에 리스, 창가 벽에 전구 줄, 테이블 위에 촛대를 놓아 줘. 소파는 트리가 보이게.',
  },
  {
    id: 'hotel',
    name: '고급 호텔',
    summary: '짙은 원목과 대리석, 금빛 조명과 액자',
    dry: { floor: 'herringbone', wall: 'gray' },
    wet: { floor: 'marble', wall: 'gray' },
    light: { sun: '#ffe9c9', sunIntensity: 1.9, sky: '#f3e6d3', ground: '#4b3a2e', hemiIntensity: 0.75, background: '#d6d0c8', exposure: 0.98 },
    decor: ['arc-lamp', 'art-frame', 'art-frame', 'vase-flowers', 'candle'],
    prompt: '고급 호텔 스위트처럼 정돈되고 대칭이 맞게. 침대는 벽 가운데에 두고 양옆에 같은 가구를 맞추고, 거실에는 소파와 테이블을 마주 보게, 금빛 아치 조명과 큰 액자, 꽃병을 놓아 줘.',
  },
  {
    id: 'nordic',
    name: '북유럽 미니멀',
    summary: '흰 벽과 밝은 마루, 러그와 작은 식물',
    dry: { floor: 'oak', wall: 'white' },
    wet: { floor: 'tile-white', wall: 'white' },
    light: { sun: '#ffffff', sunIntensity: 2.6, sky: '#f5f8fb', ground: '#d8c7a8', hemiIntensity: 1.0, background: '#e6edf2', exposure: 1.08 },
    decor: ['monstera', 'art-minimal', 'vase-flowers', 'rattan-basket'],
    prompt: '북유럽 미니멀하게 가구는 꼭 필요한 것만 적게, 벽에 붙여 가운데를 넓게 비워 줘. 거실에 러그, 작은 식물과 단순한 액자 하나.',
  },
  {
    id: 'modern',
    name: '모던 시크',
    summary: '그레이 톤과 검은 포인트, 차분한 조명',
    dry: { floor: 'walnut', wall: 'gray' },
    wet: { floor: 'marble', wall: 'gray' },
    light: { sun: '#eef3ff', sunIntensity: 2.0, sky: '#e9edf3', ground: '#55555a', hemiIntensity: 0.8, background: '#cfd3d9', exposure: 1.0 },
    decor: ['arc-lamp', 'art-frame', 'sculpture'],
    prompt: '모던 시크하게 직선적이고 정돈된 배치로. 거실 소파 옆에 아치 조명, 벽에 큰 액자, 콘솔 위에 조형물을 놓아 줘.',
  },
]

// 분위기 배치 요청 문장(말로 배치 요청과 같은 경로로 Claude에게 보낸다)
export function moodRequest(mood: Mood): string {
  return (
    `분위기: ${mood.name}. ${mood.prompt} ` +
    `방마다 쓰임에 맞는 가구를 목록에서 골라 배치하고, category가 decor인 소품을 4~8개 더해 줘(추천 소품 id: ${[...new Set(mood.decor)].join(', ')}). ` +
    `decor 중 벽 소품(wall)은 벽 안쪽 면에서 5cm 떨어진 자리에 벽과 나란히, 가구 위 소품(table)은 식탁·서랍장·TV 거실장·책상 위 가운데에 놓아. 바닥 소품과 가구는 규칙을 지켜.`
  )
}

export const moodById =(id: string | null | undefined) => MOODS.find((m) => m.id === id) ?? null

// 분위기를 적용할 때 모든 방의 마감
export function moodFinishes(plan: Plan, mood: Mood): Record<string, RoomFinish> {
  const out: Record<string, RoomFinish> = {}
  for (const r of plan.rooms) out[r.id] = { ...(floorKind(r.name) === 'tile' ? mood.wet : mood.dry) }
  return out
}

// 방 마감: 고른 값이 있으면 그것, 없으면 기본
export function finishOf(plan: Plan, finishes: Record<string, RoomFinish> | undefined, roomId: string): RoomFinish {
  const room = plan.rooms.find((r) => r.id === roomId)
  const base = defaultFinish(room?.name ?? '')
  return { ...base, ...(finishes?.[roomId] ?? {}) }
}

// 벽 면 한쪽이 어느 방을 향하는지: 면 가운데에서 바깥으로 조금 나간 점이 들어 있는 방(없으면 집 밖)
export function roomAtSide(plan: Plan, cx: number, cy: number, nx: number, ny: number, thickness: number): string | null {
  const p = { x: cx + nx * (thickness / 2 + 3), y: cy + ny * (thickness / 2 + 3) }
  return plan.rooms.find((r) => pointInPolygon(p, r.polygon))?.id ?? null
}

// 3D 실사화에서 쓰는 판단(사용자 피드백 16:22). three.js 없이 테스트할 수 있게 따로 둔다.
import type { CheckResult } from './rules.ts'

export type FloorKind = 'wood' | 'tile'

// 방 이름으로 바닥 재질을 고른다. 물 쓰는 곳·바깥과 닿는 곳은 타일, 나머지는 나무 마루.
export function floorKind(roomName: string): FloorKind {
  return /욕실|화장실|현관|발코니|다용도|세탁|파우더/.test(roomName) ? 'tile' : 'wood'
}

export type MarkKind = 'violation' | 'warning' | 'selected'

// 가구 하나에 붙일 3D 표시(테두리 상자 + 바닥 표시). 위반이 있으면 경고 표시는 생략한다.
export function marksFor(id: string, check: CheckResult, selectedId: string | null): MarkKind[] {
  const out: MarkKind[] = []
  const bad = check.violations.some((v) => v.items.includes(id))
  if (bad) out.push('violation')
  else if (check.warnings.some((w) => w.item === id)) out.push('warning')
  if (selectedId === id) out.push('selected')
  return out
}

export const MARK_COLORS: Record<MarkKind, string> = {
  violation: '#e5252a',
  warning: '#f2b705',
  selected: '#2f6fed',
}

// 분위기 소품 목록(사용자 피드백 16:37). data/catalog.json은 고치지 않고 여기 둔다.
// decor: floor(바닥에 놓음, 규칙 적용) / wall(벽에 검, 규칙 제외) / table(가구 위, 규칙 제외)
import type { CatalogItem } from './types.ts'

export const DECOR: CatalogItem[] = [
  { id: 'christmas-tree', name: '크리스마스 트리', category: 'decor', decor: 'floor', width: 100, depth: 100, height: 190, price: 0, color: '#2f6b3a' },
  { id: 'gift-box', name: '선물 상자', category: 'decor', decor: 'floor', width: 40, depth: 30, height: 28, price: 0, color: '#c0392b' },
  { id: 'wreath', name: '리스', category: 'decor', decor: 'wall', width: 50, depth: 8, height: 50, price: 0, color: '#2e6b3b' },
  { id: 'string-lights', name: '전구 줄', category: 'decor', decor: 'wall', width: 200, depth: 4, height: 30, price: 0, color: '#ffd27a' },
  { id: 'candle', name: '촛대', category: 'decor', decor: 'table', width: 25, depth: 12, height: 30, price: 0, color: '#c9a227' },
  { id: 'palm', name: '야자수 화분', category: 'decor', decor: 'floor', width: 80, depth: 80, height: 200, price: 0, color: '#3f8a4a' },
  { id: 'monstera', name: '몬스테라', category: 'decor', decor: 'floor', width: 70, depth: 70, height: 120, price: 0, color: '#2f7a3e' },
  { id: 'rattan-basket', name: '라탄 바구니', category: 'decor', decor: 'floor', width: 45, depth: 45, height: 40, price: 0, color: '#c49a5a' },
  { id: 'art-beach', name: '바다 그림 액자', category: 'decor', decor: 'wall', width: 100, depth: 4, height: 70, price: 0, color: '#4fa3c7' },
  { id: 'art-frame', name: '큰 액자', category: 'decor', decor: 'wall', width: 120, depth: 4, height: 80, price: 0, color: '#8c6b4f' },
  { id: 'art-minimal', name: '단순한 액자', category: 'decor', decor: 'wall', width: 60, depth: 3, height: 80, price: 0, color: '#d9d4cc' },
  { id: 'vase-flowers', name: '꽃병', category: 'decor', decor: 'table', width: 25, depth: 25, height: 45, price: 0, color: '#e88aa2' },
  { id: 'arc-lamp', name: '아치형 장스탠드', category: 'decor', decor: 'floor', width: 45, depth: 45, height: 190, price: 0, color: '#c9a227' },
  { id: 'sculpture', name: '조형물', category: 'decor', decor: 'table', width: 25, depth: 20, height: 40, price: 0, color: '#2b2b2b' },
]

export const isDecorExempt = (c: Pick<CatalogItem, 'decor'> | undefined) => c?.decor === 'wall' || c?.decor === 'table'

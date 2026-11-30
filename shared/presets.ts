// 가족 구성별 추천 가구 묶음(catalog.json id). 같은 id가 여러 번 나오면 그 수만큼 추천한다.
export interface Preset {
  id: string
  name: string
  items: string[]
}

const couple = ['bed-queen', 'wardrobe', 'dresser', 'sofa-2', 'dining-4', 'dining-chair', 'dining-chair', 'tv-stand', 'fridge', 'washer']

export const PRESETS: Preset[] = [
  { id: 'single', name: '1인 가구', items: ['bed-ss', 'desk', 'chair', 'wardrobe', 'sofa-2', 'fridge', 'washer'] },
  { id: 'newlywed', name: '2인 신혼부부', items: couple },
  {
    id: 'senior',
    name: '2인 노부부',
    items: ['bed-ss', 'bed-ss', 'dresser', 'dresser', 'sofa-2', 'dining-4', 'dining-chair', 'dining-chair', 'fridge', 'washer'],
  },
  { id: 'three', name: '3인 가구', items: [...couple, 'crib', 'changing-table'] },
  { id: 'four', name: '4인 가구', items: [...couple.map((c) => (c === 'sofa-2' ? 'sofa-3' : c)), 'bed-ss', 'desk', 'chair'] },
]

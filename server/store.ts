// 배치 저장·불러오기. 기본 위치는 saves/layout.json, 테스트는 임시 폴더를 쓴다.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { SavedFile } from '../shared/state.ts'
import type { Plan } from '../shared/types.ts'

export const DEFAULT_DIR = resolve(import.meta.dirname, '..', 'saves')
const EXAMPLE_PLAN = resolve(import.meta.dirname, '..', 'data', 'plans', 'example', 'plan.json')

export interface LoadResult {
  file: SavedFile
  /** 저장 파일이 깨졌을 때 화면에 띄울 경고 */
  warning?: string
}

async function exampleFile(): Promise<SavedFile> {
  const plan = JSON.parse(await readFile(EXAMPLE_PLAN, 'utf8')) as Plan
  return { version: 1, planKey: 'example', plan, layout: { plan: 'example', items: [] }, custom: [] }
}

// 파일이 없으면 예시 도면과 빈 배치, 깨졌으면 예시 도면과 경고를 돌려준다.
export async function loadLayout(dir = DEFAULT_DIR): Promise<LoadResult> {
  let text: string
  try {
    text = await readFile(join(dir, 'layout.json'), 'utf8')
  } catch {
    return { file: await exampleFile() }
  }
  try {
    const f = JSON.parse(text) as SavedFile
    if (!f.plan || !Array.isArray(f.layout?.items)) throw new Error('형식 오류')
    return { file: { ...f, custom: f.custom ?? [] } }
  } catch {
    return { file: await exampleFile(), warning: '저장 파일을 읽지 못했습니다' }
  }
}

// 임시 파일에 쓴 뒤 이름을 바꿔, 저장이 겹쳐도 깨진 파일이 남지 않게 한다.
let seq = 0
export async function saveLayout(f: SavedFile, dir = DEFAULT_DIR): Promise<void> {
  await mkdir(dir, { recursive: true })
  const tmp = join(dir, `layout.${process.pid}.${seq++}.tmp`)
  await writeFile(tmp, JSON.stringify(f, null, 2), 'utf8')
  await rename(tmp, join(dir, 'layout.json'))
}

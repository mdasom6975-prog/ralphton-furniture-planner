import './style.css'
import { app, onChange, updateDesign, updateUi } from './store.ts'
import { convertPlanFile, initPanel, refreshAuth } from './panel.ts'
import { initView2d } from './view2d.ts'
import { initView3d, isTyping } from './view3d.ts'
import { deleteItem, fromSaved, rotateItem, selectItem, type SavedFile } from '../shared/state.ts'

// 세 칸 화면: 왼쪽 컨트롤 패널, 가운데 2D 평면도, 오른쪽 3D 시뮬레이터
const root = document.querySelector<HTMLDivElement>('#app')!
root.innerHTML = `
<aside id="panel"></aside>
<main id="view2d" class="pane"><div class="pane-title">2D 평면도</div><div id="busy2d"></div></main>
<section id="view3d" class="pane"><div class="pane-title">3D 시뮬레이터</div></section>
<div id="tooltip"></div>`

initPanel(root.querySelector('#panel')!)
const v2 = root.querySelector<HTMLElement>('#view2d')!
const host2d = document.createElement('div')
host2d.className = 'host'
v2.appendChild(host2d)
initView2d(host2d, root.querySelector('#tooltip')!)
const v3 = root.querySelector<HTMLElement>('#view3d')!
const host3d = document.createElement('div')
host3d.className = 'host'
v3.appendChild(host3d)
initView3d(host3d)

// 평면도 변환 중에는 가운데 칸에 진행 표시
const busy = root.querySelector<HTMLElement>('#busy2d')!
onChange(() => {
  const s = app.ui.planBusySince
  busy.style.display = s ? 'flex' : 'none'
  if (s) busy.textContent = `평면도 분석 중… ${Math.floor((Date.now() - s) / 1000)}초`
})

// 평면도 이미지 끌어다 놓기: 2D 칸과 ② 평면도 칸(사용자 피드백 16:11)
const dropHint = document.createElement('div')
dropHint.id = 'drop2d'
dropHint.textContent = '여기에 놓으면 평면도를 변환합니다'
v2.appendChild(dropHint)
const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files')
for (const zone of [v2, root.querySelector<HTMLElement>('#plan-box')!]) {
  let depth = 0
  const show = (on: boolean) => {
    zone.classList.toggle('drop-on', on)
    if (zone === v2) dropHint.style.display = on ? 'flex' : 'none'
  }
  zone.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return
    depth++
    show(true)
  })
  zone.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    e.dataTransfer!.dropEffect = 'copy'
  })
  zone.addEventListener('dragleave', (e) => {
    if (!hasFiles(e)) return
    depth = Math.max(0, depth - 1)
    if (!depth) show(false)
  })
  zone.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    depth = 0
    show(false)
    const file = e.dataTransfer!.files[0]
    if (file) void convertPlanFile(file)
  })
}

// 키보드: R 회전, Delete 삭제, Esc 선택 해제(입력 칸에서는 무시)
window.addEventListener('keydown', (e) => {
  if (isTyping(e)) return
  const id = app.design.selectedId
  // 방 마감 카드는 Esc로 닫는다(사용자 피드백 16:37)
  if (!id && e.key === 'Escape' && app.ui.selectedRoom) return updateUi({ selectedRoom: null })
  if (!id) return
  if (e.key === 'r' || e.key === 'R') updateDesign((d) => rotateItem(d, id))
  else if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault()
    updateDesign((d) => deleteItem(d, id))
  } else if (e.key === 'Escape') updateDesign((d) => selectItem(d, null), { save: false })
})

// 시작: 저장된 도면·배치를 불러온다(없으면 예시 도면)
fetch('/api/layout')
  .then((r) => r.json())
  .then((res: { file: SavedFile; warning?: string }) => {
    updateDesign(() => fromSaved(res.file), { save: false })
    if (res.warning) updateUi({ loadWarning: res.warning })
  })
  .catch(() => updateUi({ loadWarning: '서버에 연결하지 못했습니다' }))

// 로그인 상태는 몇 초마다 자동 확인
void refreshAuth()
setInterval(refreshAuth, 4000)

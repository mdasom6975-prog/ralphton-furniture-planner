// 오른쪽 3D 시뮬레이터(three.js). 같은 상태로 벽·바닥·가구 상자를 그린다.
// 조작은 Blender식: 왼쪽 드래그 회전, Shift/오른쪽 드래그 이동, 휠·핀치 확대, 숫자 1·3·7·0 시점.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { app, lookup, onChange, setWalkHandler, updateDesign } from './store.ts'
import { buildFixtureModel, buildModel, rotationToY } from './models3d.ts'
import { buildFurniture, buildWalls } from '../shared/scene3d.ts'
import { canWalk, largestRoomCenter, planBounds } from '../shared/geometry.ts'
import { selectItem } from '../shared/state.ts'
import type { Plan } from '../shared/types.ts'

export function initView3d(host: HTMLElement) {
  host.innerHTML = `<canvas data-kind="view3d"></canvas>
<div class="hint3d">왼쪽 드래그: 회전 · Shift/오른쪽 드래그: 이동 · 휠/핀치: 확대 · 1 앞 · 3 옆 · 7 위 · 0 처음 시점</div>
<div class="hint3d walk-hint">1인칭: W·A·S·D/방향키 이동 · 드래그로 둘러보기 · F/Esc 끝내기</div>`
  const canvas = host.querySelector('canvas')!
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(window.devicePixelRatio)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#f3f1ec')
  const camera = new THREE.PerspectiveCamera(45, 1, 10, 50000)
  const controls = new OrbitControls(camera, canvas)
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
  controls.screenSpacePanning = true
  controls.maxPolarAngle = Math.PI / 2 - 0.02

  scene.add(new THREE.HemisphereLight('#ffffff', '#b9a98f', 2.2))
  const sun = new THREE.DirectionalLight('#ffffff', 1.6)
  sun.position.set(800, 1500, 600)
  scene.add(sun)

  const planGroup = new THREE.Group()
  const furnGroup = new THREE.Group()
  scene.add(planGroup, furnGroup)

  const draw = () => renderer.render(scene, camera)
  controls.addEventListener('change', draw)

  // 시점 저장: 처음(45도 사선), 앞, 옆, 위
  let center = new THREE.Vector3()
  let size = 1000
  function setView(kind: '0' | '1' | '3' | '7') {
    // 화면 가로·세로 비율을 보고 집 전체가 들어오는 거리
    const half = (camera.fov * Math.PI) / 360
    const dist = Math.max(size * 0.9, (size * 0.6) / (Math.tan(half) * Math.min(camera.aspect, 1)))
    const c = center
    if (kind === '1') camera.position.set(c.x, dist * 0.35, c.z + dist)
    else if (kind === '3') camera.position.set(c.x + dist, dist * 0.35, c.z)
    else if (kind === '7') camera.position.set(c.x, dist, c.z + 0.01)
    else camera.position.set(c.x + dist * 0.55, dist * 0.8, c.z + dist * 0.75)
    controls.target.copy(c)
    controls.update()
    draw()
  }

  // 도면이 바뀌면 벽·바닥을 다시 만든다
  let drawnPlan: Plan | null = null
  function buildPlan(plan: Plan) {
    disposeGroup(planGroup)
    const wallMat = new THREE.MeshStandardMaterial({ color: '#e8e4dc', roughness: 0.9 })
    const glassMat = new THREE.MeshStandardMaterial({ color: '#8fc8ef', transparent: true, opacity: 0.35 })
    for (const w of buildWalls(plan)) {
      for (const p of w.pieces) {
        // 벽 끝을 두께 절반만큼 늘려 모서리 틈을 막는다
        const geo = new THREE.BoxGeometry(p.length + (p.kind === 'wall' ? 0.01 : 0), p.height, p.thickness)
        const mesh = new THREE.Mesh(geo, p.kind === 'glass' ? glassMat : wallMat)
        mesh.position.set(p.cx, p.cy, p.cz)
        mesh.rotation.y = p.angle
        planGroup.add(mesh)
      }
      // 모서리 기둥
      const pw = plan.walls.find((x) => x.id === w.id)!
      for (const end of [pw.a, pw.b]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(pw.thickness, plan.ceilingHeight, pw.thickness), wallMat)
        post.position.set(end.x, plan.ceilingHeight / 2, end.y)
        planGroup.add(post)
      }
    }
    const floorMat = new THREE.MeshStandardMaterial({ color: '#d9c4a1', roughness: 1, side: THREE.DoubleSide })
    for (const r of plan.rooms) {
      const shape = new THREE.Shape(r.polygon.map((p) => new THREE.Vector2(p.x, -p.y)))
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), floorMat)
      mesh.rotation.x = -Math.PI / 2
      planGroup.add(mesh)
    }
    // 붙박이 설비(변기·욕조·싱크 등)
    for (const fx of plan.fixtures ?? []) {
      const m = buildFixtureModel(fx)
      m.position.set(fx.x, 0, fx.y)
      m.rotation.y = rotationToY(fx.rotation)
      planGroup.add(m)
    }
    const b = planBounds(plan)
    center = new THREE.Vector3((b.minX + b.maxX) / 2, 0, (b.minY + b.maxY) / 2)
    size = Math.max(b.maxX - b.minX, b.maxY - b.minY)
    setView('0')
  }

  // 가구: 종류별 모델(선택 6). 위반은 빨강, 경고는 노란 테두리 상자, 선택은 밝게.
  // 자리와 크기는 buildFurniture(2D 바닥 직사각형과 같은 계산)를 따른다.
  function buildFurnitureMeshes() {
    disposeGroup(furnGroup)
    const bad = new Set(app.check.violations.flatMap((v) => v.items))
    const warn = new Set(app.check.warnings.map((w) => w.item))
    const get = lookup()
    for (const f of buildFurniture(app.design.items, get)) {
      const it = app.design.items.find((i) => i.id === f.id)!
      const c = get(it.catalogId)!
      const color = new THREE.Color(bad.has(f.id) ? '#e5252a' : f.color)
      const emissive = app.design.selectedId === f.id ? new THREE.Color('#3a5fd0').multiplyScalar(0.45) : null
      const model = buildModel(c, color, emissive)
      model.position.set(f.cx, 0, f.cz)
      model.rotation.y = rotationToY(it.rotation)
      model.userData.id = f.id
      furnGroup.add(model)
      if (warn.has(f.id) && !bad.has(f.id)) {
        const b = new THREE.Box3(new THREE.Vector3(f.cx - f.w / 2, 0, f.cz - f.d / 2), new THREE.Vector3(f.cx + f.w / 2, Math.max(f.h, 1), f.cz + f.d / 2))
        furnGroup.add(new THREE.Box3Helper(b, new THREE.Color('#f2b705')))
      }
    }
  }

  function render() {
    if (drawnPlan !== app.design.plan) {
      buildPlan(app.design.plan)
      drawnPlan = app.design.plan
    }
    buildFurnitureMeshes()
    draw()
  }
  onChange(render)

  // 크기 맞추기
  const resize = () => {
    const r = host.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) return
    renderer.setSize(r.width, r.height, false)
    camera.aspect = r.width / r.height
    camera.updateProjectionMatrix()
    // 처음 크기가 정해졌을 때 집 전체가 보이게 시점을 다시 잡는다
    if (!sized) {
      sized = true
      setView('0')
    }
    draw()
  }
  let sized = false
  new ResizeObserver(resize).observe(host)

  // 클릭으로 가구 선택(드래그로 돌린 경우는 제외)
  let downAt: { x: number; y: number } | null = null
  canvas.addEventListener('pointerdown', (e) => (downAt = { x: e.clientX, y: e.clientY }))
  canvas.addEventListener('pointerup', (e) => {
    if (!downAt || e.button !== 0 || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 4) return
    const r = canvas.getBoundingClientRect()
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, camera)
    const hit = ray.intersectObjects(furnGroup.children.filter((o) => o instanceof THREE.Group), true)[0]
    // 맞은 도형에서 위로 올라가며 가구 id를 찾는다
    let o: THREE.Object3D | null = hit?.object ?? null
    while (o && !o.userData.id) o = o.parent
    updateDesign((d) => selectItem(d, o ? (o.userData.id as string) : null), { save: false })
  })

  // --- 선택 6: 1인칭 걷기. 눈높이 160cm, WASD·방향키 이동, 드래그로 둘러보기, 벽은 통과 못 함 ---
  const EYE = 160
  const SPEED = 180 // cm/초
  let walk: { x: number; z: number; yaw: number; pitch: number } | null = null
  const keys = new Set<string>()
  // 버튼은 왼쪽 패널 "추가 기능" 칸에 있다(사용자 피드백 15:47)
  const walkBtn = { set textContent(t: string) { const b = document.querySelector('#walk-btn'); if (b) b.textContent = t } }
  function lookWalk() {
    if (!walk) return
    const dir = new THREE.Vector3(-Math.sin(walk.yaw) * Math.cos(walk.pitch), Math.sin(walk.pitch), -Math.cos(walk.yaw) * Math.cos(walk.pitch))
    camera.position.set(walk.x, EYE, walk.z)
    camera.lookAt(camera.position.clone().add(dir))
    draw()
  }
  function enterWalk() {
    const p = largestRoomCenter(app.design.plan)
    walk = { x: p.x, z: p.y, yaw: 0, pitch: 0 }
    controls.enabled = false
    // 걷는 중에는 사람 눈처럼 넓게 본다
    camera.fov = 75
    camera.updateProjectionMatrix()
    walkBtn.textContent = '1인칭 끝내기 (F)'
    host.classList.add('walking')
    lookWalk()
    last = performance.now()
    requestAnimationFrame(step)
  }
  function exitWalk() {
    walk = null
    keys.clear()
    controls.enabled = true
    camera.fov = 45
    camera.updateProjectionMatrix()
    walkBtn.textContent = '1인칭 걷기 (F)'
    host.classList.remove('walking')
    setView('0')
  }
  let last = 0
  function step(now: number) {
    if (!walk) return
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    let f = 0
    let s = 0
    if (keys.has('w') || keys.has('arrowup')) f += 1
    if (keys.has('s') || keys.has('arrowdown')) f -= 1
    if (keys.has('d') || keys.has('arrowright')) s += 1
    if (keys.has('a') || keys.has('arrowleft')) s -= 1
    if (f || s) {
      const fx = -Math.sin(walk.yaw)
      const fz = -Math.cos(walk.yaw)
      const dx = (fx * f + -fz * s) * SPEED * dt
      const dz = (fz * f + fx * s) * SPEED * dt
      const plan = app.design.plan
      // 갈 수 있는 쪽으로만 움직인다(벽에 막히면 미끄러지듯 한 축만)
      if (canWalk(plan, { x: walk.x + dx, y: walk.z + dz })) {
        walk.x += dx
        walk.z += dz
      } else if (canWalk(plan, { x: walk.x + dx, y: walk.z })) walk.x += dx
      else if (canWalk(plan, { x: walk.x, y: walk.z + dz })) walk.z += dz
      lookWalk()
    }
    requestAnimationFrame(step)
  }
  let lookFrom: { x: number; y: number } | null = null
  canvas.addEventListener('pointerdown', (e) => {
    if (walk) lookFrom = { x: e.clientX, y: e.clientY }
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!walk || !lookFrom || !e.buttons) return
    walk.yaw -= (e.clientX - lookFrom.x) * 0.005
    walk.pitch = Math.max(-1.2, Math.min(1.2, walk.pitch - (e.clientY - lookFrom.y) * 0.005))
    lookFrom = { x: e.clientX, y: e.clientY }
    lookWalk()
  })
  window.addEventListener('pointerup', () => (lookFrom = null))
  setWalkHandler(() => (walk ? exitWalk() : enterWalk()))

  // 숫자 키 시점·F 키: 마우스가 3D 화면 위에 있을 때만. 걷는 중에는 이동 키를 받는다.
  let hover = false
  host.addEventListener('pointerenter', () => (hover = true))
  host.addEventListener('pointerleave', () => (hover = false))
  window.addEventListener('keydown', (e) => {
    if (isTyping(e)) return
    const k = e.key.toLowerCase()
    if (walk && ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      e.preventDefault()
      keys.add(k)
      return
    }
    if (walk && (k === 'escape' || k === 'f')) return exitWalk()
    if (!hover) return
    if (k === 'f') return enterWalk()
    if (e.key === '0' || e.key === '1' || e.key === '3' || e.key === '7') {
      e.preventDefault()
      setView(e.key)
    }
  })
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()))
  window.addEventListener('blur', () => keys.clear())

  resize()
  render()
}

function disposeGroup(g: THREE.Group) {
  for (const c of [...g.children]) {
    g.remove(c)
    c.traverse((o) => (o as THREE.Mesh).geometry?.dispose())
  }
}

export function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
}

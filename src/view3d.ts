// 오른쪽 3D 시뮬레이터(three.js). 같은 상태로 벽·바닥·가구 상자를 그린다.
// 조작은 Blender식: 왼쪽 드래그 회전, Shift/오른쪽 드래그 이동, 휠·핀치 확대, 숫자 1·3·7·0 시점.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { app, lookup, onChange, setWalkHandler, updateDesign } from './store.ts'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { buildFixtureModel, buildModel, rotationToY } from './models3d.ts'
import { M, floorMaterial, wallMaterial } from './realism.ts'
import { finishOf, moodById, roomAtSide, type RoomFinish } from '../shared/finishes.ts'
import { DOOR_HEIGHT, buildFurniture, buildWalls } from '../shared/scene3d.ts'
import { canWalk, doorSwing, largestRoomCenter, planBounds } from '../shared/geometry.ts'
import { MARK_COLORS, marksFor } from '../shared/look.ts'
import { selectItem } from '../shared/state.ts'
import type { Plan } from '../shared/types.ts'

export function initView3d(host: HTMLElement) {
  host.innerHTML = `<canvas data-kind="view3d"></canvas>
<div class="hint3d">왼쪽 드래그: 회전 · Shift/오른쪽 드래그: 이동 · 휠/핀치: 확대 · 1 앞 · 3 옆 · 7 위 · 0 처음 시점</div>
<div class="hint3d walk-hint">1인칭: W·A·S·D/방향키 이동 · 드래그로 둘러보기 · F/Esc 끝내기</div>`
  const canvas = host.querySelector('canvas')!
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(window.devicePixelRatio)
  // 실사화(사용자 피드백 16:22): 그림자, 영화용 톤 매핑, 반사 환경
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.outputColorSpace = THREE.SRGBColorSpace
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#dfe7ee')
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.55
  const camera = new THREE.PerspectiveCamera(45, 1, 10, 50000)
  const controls = new OrbitControls(camera, canvas)
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
  controls.screenSpacePanning = true
  controls.maxPolarAngle = Math.PI / 2 - 0.02

  // 하늘빛 + 해(그림자). 해 자리와 그림자 범위는 도면 크기에 맞춰 buildPlan에서 정한다.
  const hemi = new THREE.HemisphereLight('#f4f7fb', '#a89478', 0.9)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight('#fff4e2', 2.4)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 1.5
  sun.shadow.radius = 4
  scene.add(sun, sun.target)

  const planGroup = new THREE.Group()
  const furnGroup = new THREE.Group()
  const markGroup = new THREE.Group() // 위반·경고·선택 표시(클릭 대상 아님)
  scene.add(planGroup, furnGroup, markGroup)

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
  function buildPlan(plan: Plan, finishes: Record<string, RoomFinish>, resetView: boolean) {
    disposeGroup(planGroup)
    const wallMat = M.wall()
    // 벽 면마다 그 면이 향한 방의 벽 마감(집 밖을 향한 면은 흰 페인트)
    const wallFace = (roomId: string | null, length: number) => (roomId ? wallMaterial(finishOf(plan, finishes, roomId).wall, length) : wallMat)
    const glassMat = M.glass()
    const frameMat = M.frame()
    const baseMat = M.baseboard()
    const add = (m: THREE.Object3D, cast = true) => {
      m.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = cast
          o.receiveShadow = true
        }
      })
      planGroup.add(m)
    }
    for (const w of buildWalls(plan)) {
      for (const p of w.pieces) {
        if (p.kind === 'glass') {
          // 창문: 흰 창틀(위·아래·양옆, 넓으면 가운데 살) + 유리
          const win = new THREE.Group()
          win.position.set(p.cx, p.cy, p.cz)
          win.rotation.y = p.angle
          const t = p.thickness * 0.6
          win.add(new THREE.Mesh(new THREE.BoxGeometry(p.length, 4, t), frameMat).translateY(p.height / 2 - 2))
          win.add(new THREE.Mesh(new THREE.BoxGeometry(p.length, 4, t), frameMat).translateY(-p.height / 2 + 2))
          win.add(new THREE.Mesh(new THREE.BoxGeometry(4, p.height, t), frameMat).translateX(-p.length / 2 + 2))
          win.add(new THREE.Mesh(new THREE.BoxGeometry(4, p.height, t), frameMat).translateX(p.length / 2 - 2))
          if (p.length > 100) win.add(new THREE.Mesh(new THREE.BoxGeometry(3, p.height, t), frameMat))
          const pane = new THREE.Mesh(new THREE.BoxGeometry(p.length - 6, p.height - 6, 1), glassMat)
          win.add(pane)
          add(win, false)
          continue
        }
        // 상자 면 순서: +x, -x, +y, -y, +z, -z. 앞뒤 넓은 면(+z, -z)이 어느 방을 보는지 따진다.
        // 긴 벽은 여러 방을 지나므로, 마주 보는 방이 바뀌는 곳에서 조각을 나눠 방마다 마감을 입힌다.
        const nx = Math.sin(p.angle)
        const nz = Math.cos(p.angle)
        const dx = Math.cos(p.angle)
        const dz = -Math.sin(p.angle)
        const segs: { from: number; to: number; plus: string | null; minus: string | null }[] = []
        for (let s = -p.length / 2; s < p.length / 2; s += 10) {
          const mid = Math.min(s + 5, p.length / 2)
          const x = p.cx + dx * mid
          const z = p.cz + dz * mid
          const plus = roomAtSide(plan, x, z, nx, nz, p.thickness)
          const minus = roomAtSide(plan, x, z, -nx, -nz, p.thickness)
          const last = segs[segs.length - 1]
          const to = Math.min(s + 10, p.length / 2)
          if (last && last.plus === plus && last.minus === minus) last.to = to
          else segs.push({ from: s, to, plus, minus })
        }
        for (const sg of segs) {
          const len = sg.to - sg.from
          const c = (sg.from + sg.to) / 2
          const mats = [wallMat, wallMat, wallMat, wallMat, wallFace(sg.plus, len), wallFace(sg.minus, len)]
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(len + 0.01, p.height, p.thickness), mats)
          mesh.position.set(p.cx + dx * c, p.cy, p.cz + dz * c)
          mesh.rotation.y = p.angle
          add(mesh)
        }
        // 바닥에 닿는 벽에는 걸레받이
        if (p.cy - p.height / 2 < 0.5 && p.height > 20) {
          const bb = new THREE.Mesh(new THREE.BoxGeometry(p.length + 0.01, 8, p.thickness + 1.6), baseMat)
          bb.position.set(p.cx, 4, p.cz)
          bb.rotation.y = p.angle
          add(bb, false)
        }
      }
      // 모서리 기둥
      const pw = plan.walls.find((x) => x.id === w.id)!
      for (const end of [pw.a, pw.b]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(pw.thickness, plan.ceilingHeight, pw.thickness), wallMat)
        post.position.set(end.x, plan.ceilingHeight / 2, end.y)
        add(post)
      }
    }
    // 문짝: 여닫이 방향대로 90도 열린 상태(2D의 점선 호 끝)
    for (const o of plan.openings) {
      if (o.type !== 'door') continue
      const s = doorSwing(plan, o)
      if (!s) continue
      const door = new THREE.Group()
      door.position.set(s.hinge.x + (s.into.x * s.radius) / 2, 0, s.hinge.y + (s.into.y * s.radius) / 2)
      door.rotation.y = -Math.atan2(s.into.y, s.into.x)
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(s.radius - 2, DOOR_HEIGHT - 2, 4), M.door())
      leaf.position.y = (DOOR_HEIGHT - 2) / 2
      door.add(leaf)
      const knob = new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 8), M.metal())
      knob.position.set(s.radius / 2 - 8, 100, 3.5)
      door.add(knob, knob.clone().translateZ(-7))
      add(door)
    }
    // 바닥: 방 이름으로 마루·타일을 고른다(도면 좌표가 곧 무늬 좌표라 방끼리 무늬가 이어진다)
    // 바닥 마감은 방마다(고르지 않은 방은 기본: 욕실·현관·발코니는 흰 타일, 나머지는 밝은 오크)
    const floorMats = new Map<string, THREE.Material>()
    const floorMat = (id: string) => floorMats.get(id) ?? (floorMats.set(id, floorMaterial(id)), floorMats.get(id)!)
    for (const r of plan.rooms) {
      const shape = new THREE.Shape(r.polygon.map((p) => new THREE.Vector2(p.x, -p.y)))
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), floorMat(finishOf(plan, finishes, r.id).floor))
      mesh.rotation.x = -Math.PI / 2
      mesh.receiveShadow = true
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
    // 해는 오른쪽 아래 위에서 비스듬히, 그림자 범위는 집 전체
    sun.position.set(center.x + size * 0.45, size * 1.1, center.z + size * 0.35)
    sun.target.position.copy(center)
    const cam = sun.shadow.camera
    cam.left = cam.bottom = -size * 0.8
    cam.right = cam.top = size * 0.8
    cam.near = 10
    cam.far = size * 3
    cam.updateProjectionMatrix()
    if (resetView) setView('0')
  }

  // 분위기 조명(사용자 피드백 16:37): 햇빛·하늘빛 색과 세기, 배경, 노출
  const DEFAULT_LIGHT = { sun: '#fff4e2', sunIntensity: 2.4, sky: '#f4f7fb', ground: '#a89478', hemiIntensity: 0.9, background: '#dfe7ee', exposure: 1.05 }
  let litMood: string | null | undefined
  function applyLight(moodId: string | null) {
    if (litMood === moodId) return
    litMood = moodId
    const l = moodById(moodId)?.light ?? DEFAULT_LIGHT
    sun.color.set(l.sun)
    sun.intensity = l.sunIntensity
    hemi.color.set(l.sky)
    hemi.groundColor.set(l.ground)
    hemi.intensity = l.hemiIntensity
    ;(scene.background as THREE.Color).set(l.background)
    renderer.toneMappingExposure = l.exposure
  }

  // 가구: 종류별 실사 모델. 위반·경고·선택은 재질을 바꾸지 않고 테두리 상자 + 바닥 표시로 보여 준다.
  // 자리와 크기는 buildFurniture(2D 바닥 직사각형과 같은 계산)를 따른다.
  // (x, z) 아래에 있는 가구(소품 제외) 중 가장 높은 윗면
  function surfaceHeight(x: number, z: number, get: ReturnType<typeof lookup>): number {
    let h = 0
    for (const b of buildFurniture(app.design.items, get)) {
      const c = get(app.design.items.find((i) => i.id === b.id)!.catalogId)
      if (!c || c.category === 'decor') continue
      if (Math.abs(x - b.cx) <= b.w / 2 && Math.abs(z - b.cz) <= b.d / 2) h = Math.max(h, b.h)
    }
    return h
  }

  // 모델은 (id, 종류, 회전, 크기·색)이 같으면 재사용하고 자리만 옮긴다(드래그 중에도 가볍게)
  const models = new Map<string, { key: string; obj: THREE.Group }>()
  function buildFurnitureMeshes() {
    disposeGroup(markGroup)
    const get = lookup()
    const alive = new Set<string>()
    for (const f of buildFurniture(app.design.items, get)) {
      const it = app.design.items.find((i) => i.id === f.id)!
      const c = get(it.catalogId)!
      const key = `${c.id}|${c.category}|${c.width}|${c.depth}|${c.height}|${c.color}|${it.rotation}`
      let entry = models.get(f.id)
      if (!entry || entry.key !== key) {
        if (entry) removeObject(furnGroup, entry.obj)
        const obj = buildModel(c)
        obj.rotation.y = rotationToY(it.rotation)
        obj.userData.id = f.id
        furnGroup.add(obj)
        entry = { key, obj }
        models.set(f.id, entry)
      }
      // 소품 높이: 벽 소품은 가운데가 바닥에서 140cm, 가구 위 소품은 아래 가구 윗면에 올린다
      let y = 0
      if (c.decor === 'wall') y = Math.max(0, 140 - c.height / 2)
      if (c.decor === 'table') y = surfaceHeight(f.cx, f.cz, get)
      entry.obj.position.set(f.cx, y, f.cz)
      alive.add(f.id)
      const marks = marksFor(f.id, app.check, app.design.selectedId)
      marks.forEach((kind) => {
        const pad = kind === 'selected' ? 6 : 2
        const h = Math.max(f.h, 2) + pad
        const b = new THREE.Box3(new THREE.Vector3(f.cx - f.w / 2 - pad, 0, f.cz - f.d / 2 - pad), new THREE.Vector3(f.cx + f.w / 2 + pad, h, f.cz + f.d / 2 + pad))
        markGroup.add(new THREE.Box3Helper(b, new THREE.Color(MARK_COLORS[kind])))
        // 바닥 표시는 위반·경고만(선택은 테두리만), 위반이 우선
        if (kind !== 'selected' && marks[0] === kind) {
          const floor = new THREE.Mesh(
            new THREE.PlaneGeometry(f.w + 10, f.d + 10),
            new THREE.MeshBasicMaterial({ color: MARK_COLORS[kind], transparent: true, opacity: kind === 'violation' ? 0.38 : 0.28, depthWrite: false }),
          )
          floor.rotation.x = -Math.PI / 2
          floor.position.set(f.cx, 0.8, f.cz)
          markGroup.add(floor)
        }
      })
    }
    // 빠진 가구의 모델은 지운다
    for (const [id, entry] of models) {
      if (alive.has(id)) continue
      removeObject(furnGroup, entry.obj)
      models.delete(id)
    }
  }

  let drawnFinishes = ''
  function render() {
    applyLight(app.design.mood)
    const finKey = JSON.stringify(app.design.finishes)
    if (drawnPlan !== app.design.plan || drawnFinishes !== finKey) {
      // 도면이 바뀌면 시점도 다시 잡고, 마감만 바뀌면 보던 시점 그대로
      buildPlan(app.design.plan, app.design.finishes, drawnPlan !== app.design.plan)
      drawnFinishes = finKey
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

// 물체를 빼고 형상·재질을 풀어 준다(무늬 텍스처는 공유라 남긴다)
function removeObject(g: THREE.Group, obj: THREE.Object3D) {
  g.remove(obj)
  obj.traverse((o) => {
    const m = o as THREE.Mesh
    m.geometry?.dispose()
    const mat = m.material as THREE.Material | THREE.Material[] | undefined
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
    else mat?.dispose()
  })
}

function disposeGroup(g: THREE.Group) {
  for (const c of [...g.children]) removeObject(g, c)
}

export function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
}

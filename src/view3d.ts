// 오른쪽 3D 시뮬레이터(three.js). 같은 상태로 벽·바닥·가구 상자를 그린다.
// 조작은 Blender식: 왼쪽 드래그 회전, Shift/오른쪽 드래그 이동, 휠·핀치 확대, 숫자 1·3·7·0 시점.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { app, lookup, onChange, updateDesign } from './store.ts'
import { buildFurniture, buildWalls } from '../shared/scene3d.ts'
import { planBounds } from '../shared/geometry.ts'
import { selectItem } from '../shared/state.ts'
import type { Plan } from '../shared/types.ts'

export function initView3d(host: HTMLElement) {
  host.innerHTML = `<canvas data-kind="view3d"></canvas>
<div class="hint3d">왼쪽 드래그: 회전 · Shift/오른쪽 드래그: 이동 · 휠/핀치: 확대 · 1 앞 · 3 옆 · 7 위 · 0 처음 시점</div>`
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
    const b = planBounds(plan)
    center = new THREE.Vector3((b.minX + b.maxX) / 2, 0, (b.minY + b.maxY) / 2)
    size = Math.max(b.maxX - b.minX, b.maxY - b.minY)
    setView('0')
  }

  // 가구 상자: 위반은 빨강, 경고는 노란 테두리선, 선택은 밝게
  function buildFurnitureMeshes() {
    disposeGroup(furnGroup)
    const bad = new Set(app.check.violations.flatMap((v) => v.items))
    const warn = new Set(app.check.warnings.map((w) => w.item))
    for (const f of buildFurniture(app.design.items, lookup())) {
      const h = Math.max(f.h, 1)
      const color = bad.has(f.id) ? '#e5252a' : f.color
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 })
      if (app.design.selectedId === f.id) mat.emissive = new THREE.Color('#3a5fd0').multiplyScalar(0.45)
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(f.w, h, f.d), mat)
      mesh.position.set(f.cx, h / 2, f.cz)
      mesh.userData.id = f.id
      furnGroup.add(mesh)
      if (warn.has(f.id) && !bad.has(f.id)) {
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color: '#f2b705' }))
        edges.position.copy(mesh.position)
        furnGroup.add(edges)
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
    const hit = ray.intersectObjects(furnGroup.children.filter((o) => o instanceof THREE.Mesh))[0]
    updateDesign((d) => selectItem(d, hit ? (hit.object.userData.id as string) : null), { save: false })
  })

  // 숫자 키 시점: 마우스가 3D 화면 위에 있을 때만
  let hover = false
  host.addEventListener('pointerenter', () => (hover = true))
  host.addEventListener('pointerleave', () => (hover = false))
  window.addEventListener('keydown', (e) => {
    if (!hover || isTyping(e)) return
    if (e.key === '0' || e.key === '1' || e.key === '3' || e.key === '7') {
      e.preventDefault()
      setView(e.key)
    }
  })

  resize()
  render()
}

function disposeGroup(g: THREE.Group) {
  for (const c of [...g.children]) {
    g.remove(c)
    const m = c as THREE.Mesh
    m.geometry?.dispose()
  }
}

export function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
}

import type { Plugin } from 'vite'
import type { IncomingMessage } from 'node:http'
import { defaultLauncher, defaultRunner, getStatus, startLogin, type Launcher, type Runner } from './auth.ts'
import { ConvertError, convertFloorplan, readProduct, type QueryFn } from './claude.ts'
import { DEFAULT_DIR, loadLayout, saveLayout } from './store.ts'
import { arrange } from './arrange.ts'
import type { SavedFile } from '../shared/state.ts'

// 브라우저가 부르는 서버 API. Vite 개발 서버 안에서 Node로 돈다.
// 테스트에서는 deps(명령 실행, SDK, 저장 폴더)를 가짜로 바꿔 route()를 바로 부른다.
export interface ApiDeps {
  run: Runner
  launch: Launcher
  queryFn?: QueryFn
  saveDir: string
}

export interface ApiResponse {
  status: number
  body: unknown
}

const ok = (body: unknown): ApiResponse => ({ status: 200, body })
const fail = (status: number, code: string, message: string): ApiResponse => ({ status, body: { error: { code, message } } })

function parseImage(body: any) {
  const data = typeof body?.image === 'string' ? body.image.replace(/^data:[^,]+,/, '') : ''
  const mediaType = typeof body?.mediaType === 'string' ? body.mediaType : 'image/png'
  return data ? { data, mediaType } : null
}

// 요청 하나를 처리한다. 화면과 테스트가 같은 경로를 탄다.
export async function route(method: string, path: string, body: any, deps: ApiDeps): Promise<ApiResponse> {
  if (path === '/api/health') return ok({ ok: true })

  if (path === '/api/auth/status' && method === 'GET') return ok(await getStatus(deps.run))
  if (path === '/api/auth/login' && method === 'POST') return ok(startLogin(deps.launch))

  if (path === '/api/layout' && method === 'GET') return ok(await loadLayout(deps.saveDir))
  if (path === '/api/layout' && method === 'PUT') {
    const f = body as SavedFile
    if (!f?.plan || !Array.isArray(f?.layout?.items)) return fail(400, 'bad-request', '저장 형식이 맞지 않습니다')
    await saveLayout(f, deps.saveDir)
    return ok({ saved: true })
  }

  if ((path === '/api/convert/plan' || path === '/api/convert/product') && method === 'POST') {
    const image = parseImage(body)
    if (!image) return fail(400, 'bad-request', '이미지가 없습니다')
    // 로그인 안 됐으면 Claude를 부르지 않는다
    const status = await getStatus(deps.run)
    if (status.state !== 'logged-in') return fail(401, 'not-logged-in', 'Claude 계정을 먼저 연결해 주세요')
    try {
      if (path === '/api/convert/plan') {
        const area = Number(body?.areaM2)
        return ok({ plan: await convertFloorplan(image, area > 0 ? area : undefined, deps.queryFn) })
      }
      return ok({ product: await readProduct(image, deps.queryFn) })
    } catch (e) {
      if (e instanceof ConvertError) return fail(e.code === 'bad-format' ? 422 : 502, e.code, e.message)
      return fail(502, 'call-failed', `Claude 호출 실패: ${(e as Error).message}`)
    }
  }

  // 선택 4: 말로 배치 요청
  if (path === '/api/arrange' && method === 'POST') {
    if (typeof body?.request !== 'string' || !body.request.trim() || !body?.plan || !Array.isArray(body?.catalog)) {
      return fail(400, 'bad-request', '요청 문장이 없습니다')
    }
    const status = await getStatus(deps.run)
    if (status.state !== 'logged-in') return fail(401, 'not-logged-in', 'Claude 계정을 먼저 연결해 주세요')
    try {
      return ok(await arrange({ request: body.request, plan: body.plan, items: body.items ?? [], catalog: body.catalog }, deps.queryFn))
    } catch (e) {
      if (e instanceof ConvertError) return fail(e.code === 'bad-format' ? 422 : 502, e.code, e.message)
      return fail(502, 'call-failed', `Claude 호출 실패: ${(e as Error).message}`)
    }
  }

  return fail(404, 'not-found', '없는 API입니다')
}

function readBody(req: IncomingMessage): Promise<any> {
  return new Promise((resolve) => {
    let s = ''
    req.on('data', (c) => (s += c))
    req.on('end', () => {
      try {
        resolve(s ? JSON.parse(s) : null)
      } catch {
        resolve(null)
      }
    })
  })
}

export function apiPlugin(): Plugin {
  const deps: ApiDeps = { run: defaultRunner, launch: defaultLauncher, saveDir: DEFAULT_DIR }
  return {
    name: 'api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = (req.url ?? '').split('?')[0]
        if (!path.startsWith('/api/')) return next()
        const body = req.method === 'GET' ? null : await readBody(req)
        const r = await route(req.method ?? 'GET', path, body, deps)
        res.statusCode = r.status
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(r.body))
      })
    },
  }
}

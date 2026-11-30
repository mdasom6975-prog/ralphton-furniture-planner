// Claude 계정 연결. 공식 명령만 실행하고 OAuth나 토큰은 직접 다루지 않는다.
import { spawn } from 'node:child_process'

export interface RunResult {
  code: number | null
  stdout: string
  stderr: string
  /** 명령 자체를 찾지 못함 */
  notFound?: boolean
}

export type Runner = (cmd: string, args: string[]) => Promise<RunResult>
/** 기다리지 않고 띄우기(브라우저 로그인 창을 여는 명령) */
export type Launcher = (cmd: string, args: string[]) => void

export const LOGIN_ARGS = ['auth', 'login', '--claudeai']
export const STATUS_ARGS = ['auth', 'status', '--json']

export const defaultRunner: Runner = (cmd, args) =>
  new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    p.stdout.on('data', (d) => (stdout += d))
    p.stderr.on('data', (d) => (stderr += d))
    p.on('error', (e: NodeJS.ErrnoException) => resolve({ code: null, stdout, stderr: String(e), notFound: e.code === 'ENOENT' }))
    p.on('close', (code) => resolve({ code, stdout, stderr }))
  })

export const defaultLauncher: Launcher = (cmd, args) => {
  const p = spawn(cmd, args, { stdio: 'ignore', detached: true })
  p.on('error', () => {})
  p.unref()
}

export interface AuthStatus {
  state: 'logged-in' | 'logged-out' | 'no-cli'
  /** 화면에 그대로 쓰는 문구 */
  label: string
  account?: string
  email?: string
}

// `claude auth status --json` 결과를 화면 문구로 바꾼다.
export function parseStatus(r: RunResult): AuthStatus {
  if (r.notFound) return { state: 'no-cli', label: 'claude 명령을 찾을 수 없음' }
  try {
    const d = JSON.parse(r.stdout)
    if (d.loggedIn) {
      const plan = typeof d.subscriptionType === 'string' ? `Claude ${d.subscriptionType[0].toUpperCase()}${d.subscriptionType.slice(1)}` : 'Claude'
      return { state: 'logged-in', label: '로그인 됨', account: plan, email: typeof d.email === 'string' ? d.email : undefined }
    }
  } catch {
    // JSON이 아니면 로그인 안 된 것으로 본다
  }
  return { state: 'logged-out', label: '로그인 안 됨' }
}

export async function getStatus(run: Runner = defaultRunner): Promise<AuthStatus> {
  return parseStatus(await run('claude', STATUS_ARGS))
}

// 'Claude 계정 연결' 버튼: 공식 로그인 명령을 띄운다. 로그인은 사람이 브라우저에서 한다.
export function startLogin(launch: Launcher = defaultLauncher): { started: true } {
  launch('claude', LOGIN_ARGS)
  return { started: true }
}

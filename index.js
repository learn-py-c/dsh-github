/**
 * GitHub connect: one-click device login. DSH opens the GitHub verification
 * page, polls for authorization, stores the resulting grant, and uses it for git.
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const runFile = promisify(execFile)
const OWNER = '@local/dsh-github-connect'
const RECORD = `${OWNER}/oauth`
const DEVICE_CLIENT_ID = '178c6fc778ccc68e1d6a'

const DEFAULTS = {
  scope: 'repo',
  deviceClientId: DEVICE_CLIENT_ID,
  expiresInMs: 15 * 60 * 1000,
}

export const name = 'github-connect'
export const inject = ['credentials', 'tools']

const ok = text => ({ kind: 'success', text })
const fail = text => ({ kind: 'error', text })

export function apply(ctx, rawConfig = {}) {
  const config = { ...DEFAULTS, ...(rawConfig || {}) }
  let pollTimer = null
  let lastError = null

  ctx.effect(() => () => {
    if (pollTimer) clearTimeout(pollTimer)
  })

  async function readGrant() {
    const record = await ctx.credentials.readRecord(RECORD)
    return record?.kind === 'grant' ? record.payload : undefined
  }

  async function saveGrant(payload) {
    await ctx.credentials.modifyRecord(RECORD, async () => ({ kind: 'grant', payload }))
  }

  async function post(url, body) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'dsh-github-connect' },
      body: JSON.stringify(body),
    })
    return response.json()
  }

  async function fetchUser(token) {
    const response = await fetch('https://api.github.com/user', {
      headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}`, 'user-agent': 'dsh-github-connect' },
    })
    if (!response.ok) throw new Error(`GitHub 用户信息请求失败 (${response.status})`)
    return response.json()
  }

  async function waitForToken(deviceCode, interval, deadline) {
    return new Promise((resolve, reject) => {
      let seconds = Math.max(1, Number(interval) || 5)
      const tick = async () => {
        if (Date.now() > deadline) {
          lastError = '设备授权超时 / Device authorization timed out'
          reject(new Error(lastError))
          return
        }
        try {
          const data = await post('https://github.com/login/oauth/access_token', {
            client_id: config.deviceClientId,
            device_code: deviceCode,
            grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          })
          if (data.access_token) { resolve(data.access_token); return }
          const code = data.error
          if (code === 'authorization_pending') { pollTimer = setTimeout(tick, seconds * 1000); return }
          if (code === 'slow_down') { seconds += 5; pollTimer = setTimeout(tick, seconds * 1000); return }
          lastError = data.error_description || code || 'GitHub 未返回 token / No token returned'
          reject(new Error(lastError))
        } catch (e) {
          lastError = e?.message || String(e)
          reject(e)
        }
      }
      pollTimer = setTimeout(tick, seconds * 1000)
    })
  }

  async function startLogin() {
    if (pollTimer) clearTimeout(pollTimer)
    lastError = null
    try {
      const device = await post('https://github.com/login/device/code', {
        client_id: config.deviceClientId,
        scope: String(config.scope || 'repo'),
      })
      if (!device.device_code || !device.user_code || !device.verification_uri) {
        return fail('GitHub 未返回设备授权信息 / No device verification data returned')
      }
      const url = `${device.verification_uri}?user_code=${encodeURIComponent(device.user_code)}`
      const deadline = Date.now() + Math.min(Number(device.expires_in || 900) * 1000, config.expiresInMs)
      void waitForToken(device.device_code, device.interval, deadline)
        .then(async token => {
          const user = await fetchUser(token)
          await saveGrant({
            type: 'oauth', provider: 'github', access: token,
            login: user.login, name: user.name ?? null,
            scope: config.scope, obtainedAt: Date.now(),
          })
        })
        .catch(err => { lastError = err?.message || String(err) })
      return ok(url)
    } catch (e) {
      return fail(`无法开始 GitHub 登录：${e?.message || e}`)
    }
  }

  async function configStatus() { return ok('ready') }

  async function statusText() {
    const grant = await readGrant()
    if (grant?.login) return ok(`@${grant.login}`)
    if (lastError) return ok(`!${lastError}`)
    return ok('未连接 GitHub / GitHub not connected')
  }

  async function logout() {
    await ctx.credentials.deleteRecord(RECORD)
    lastError = null
    return ok('已断开 GitHub 连接 / GitHub disconnected')
  }

  function json(res, status, value) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(value))
  }

  const webServer = ctx.get('webServer')
  if (webServer) {
    ctx.effect(() => {
      const unregister = [
        webServer.register({ kind: 'exact', path: '/github-connect/status', auth: 'anonymous', handler: async (_req, res) => {
          const grant = await readGrant()
          json(res, 200, { connected: Boolean(grant?.login), login: grant?.login || '', error: lastError || '' })
        } }),
        webServer.register({ kind: 'exact', path: '/github-connect/login', auth: 'anonymous', handler: async (_req, res) => {
          const result = await startLogin()
          json(res, 200, { ok: result.kind === 'success', url: result.kind === 'success' ? result.text : '', error: result.kind === 'error' ? result.text : '' })
        } }),
        webServer.register({ kind: 'exact', path: '/github-connect/logout', auth: 'anonymous', handler: async (_req, res) => {
          await ctx.credentials.deleteRecord(RECORD)
          lastError = null
          json(res, 200, { ok: true })
        } }),
      ]
      return () => { for (const dispose of unregister) dispose() }
    }, 'github-connect: web routes')
  }

  async function git(args, cwd, token) {
    const env = {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'http.https://github.com/.extraHeader',
      GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`,
    }
    const { stdout, stderr } = await runFile('git', args, { cwd: cwd || process.cwd(), env, maxBuffer: 8 * 1024 * 1024 })
    return [stdout, stderr ? `[stderr] ${stderr}` : ''].filter(Boolean).join('\n').trim()
  }

  function textTool(name, description, parameters, execute, timeoutMs) {
    return {
      name, description, host: 'independent',
      ...(timeoutMs !== undefined ? { timeoutMs } : {}),
      parameters,
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value ?? '') }] },
      execute,
    }
  }

  const obj = (properties, required = []) => ({
    type: 'object', additionalProperties: false, properties,
    ...(required.length ? { required } : {}),
  })
  const str = description => ({ type: 'string', description })

  ctx.tools.register(textTool(
    'github_status',
    'Check whether GitHub is connected and which account is authorized.',
    obj({}),
    async () => {
      const grant = await readGrant()
      return grant?.login ? `GitHub 已连接 / Connected: @${grant.login} (scope: ${grant.scope || 'repo'})` : 'GitHub 未连接，请点击“连接 GitHub” / Not connected, click Connect GitHub'
    },
  ))

  ctx.tools.register(textTool(
    'github_login',
    'Start GitHub OAuth login. Returns an authorize URL for the user to open in a browser.',
    obj({}),
    async () => {
      const result = await startLogin()
      return result.kind === 'error' ? `登录无法开始 / Cannot start login: ${result.text}` : `请在浏览器打开此地址完成 GitHub 登录 / Open this URL to sign in: ${result.text}`
    },
  ))

  ctx.tools.register(textTool(
    'github_logout',
    'Remove the stored GitHub authorization.',
    obj({}),
    async () => { await ctx.credentials.deleteRecord(RECORD); lastError = null; return '已断开 GitHub 连接 / GitHub disconnected.' },
  ))

  ctx.tools.register(textTool(
    'github_git',
    'Run a git operation against a GitHub repository using the stored OAuth token. Supports status, add, commit, push, pull and commit_push.',
    obj({
      action: { type: 'string', enum: ['status', 'add', 'commit', 'push', 'pull', 'commit_push'], description: 'Operation to run.' },
      cwd: str('Repository directory. Defaults to the current working directory.'),
      message: str('Commit message, required for commit and commit_push.'),
      remote: str('Git remote name. Defaults to origin.'),
      branch: str('Optional branch name for push or pull.'),
    }, ['action']),
    async args => {
      const grant = await readGrant()
      if (!grant?.access) throw new Error('GitHub 未连接，请先点击“连接 GitHub” / Not connected, click Connect GitHub first')
      const cwd = args.cwd || process.cwd()
      const token = grant.access
      const remote = args.remote || 'origin'
      const target = args.branch ? [remote, args.branch] : [remote]
      if (args.action === 'status') return git(['status', '--short', '--branch'], cwd, token)
      if (args.action === 'add') return git(['add', '-A'], cwd, token)
      if (args.action === 'commit' || args.action === 'commit_push') {
        if (!args.message) throw new Error('commit / commit_push 需要 message / requires message')
      }
      if (args.action === 'commit') return git(['commit', '-m', args.message], cwd, token)
      if (args.action === 'push') return git(['push', ...target], cwd, token)
      if (args.action === 'pull') return git(['pull', ...target], cwd, token)
      if (args.action === 'commit_push') {
        const parts = [await git(['add', '-A'], cwd, token), await git(['commit', '-m', args.message], cwd, token), await git(['push', ...target], cwd, token)]
        return parts.filter(Boolean).join('\n')
      }
      throw new Error(`未知操作 / Unknown action: ${args.action}`)
    },
    120000,
  ))
}
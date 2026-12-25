/**
 * GitHub connect: device login, settings-backed repo binding, guarded git
 * operations, and GitHub REST tools for PRs and issues.
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

const runFile = promisify(execFile)
const RECORD = 'dsh-github/oauth'
const PREFS_RECORD = 'dsh-github/prefs'
const DEVICE_CLIENT_ID = '178c6fc778ccc68e1d6a'
const GITHUB_API = 'https://api.github.com'
const PROTECTED_BRANCHES = new Set(['main', 'master'])

const DEFAULTS = {
  scope: 'repo',
  deviceClientId: DEVICE_CLIENT_ID,
  expiresInMs: 15 * 60 * 1000,
  protectMain: true,
  repoLimit: 100,
}

export const name = 'dsh-github'
export const inject = ['credentials', 'tools', 'webServer']

const ok = text => ({ kind: 'success', text })
const fail = text => ({ kind: 'error', text })

export function apply(ctx, rawConfig = {}) {
  const config = { ...DEFAULTS, ...(rawConfig || {}) }
  let pollTimer = null
  let lastError = null
  let lastVerify = null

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

  async function readPrefs() {
    const record = await ctx.credentials.readRecord(PREFS_RECORD)
    const payload = record?.kind === 'grant' ? record.payload : undefined
    return {
      repoPath: typeof payload?.repoPath === 'string' ? payload.repoPath : '',
      protectMain: payload?.protectMain !== false,
      githubRepo: typeof payload?.githubRepo === 'string' ? payload.githubRepo : '',
    }
  }

  async function savePrefs(patch) {
    const current = await readPrefs()
    const next = {
      repoPath: typeof patch.repoPath === 'string' ? patch.repoPath.trim() : current.repoPath,
      protectMain: typeof patch.protectMain === 'boolean' ? patch.protectMain : current.protectMain,
      githubRepo: typeof patch.githubRepo === 'string' ? patch.githubRepo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '') : current.githubRepo,
    }
    await ctx.credentials.modifyRecord(PREFS_RECORD, async () => ({ kind: 'grant', payload: next }))
    return next
  }

  function headers(token, extra = {}) {
    return { accept: 'application/vnd.github+json', 'user-agent': 'dsh-github', 'x-github-api-version': '2022-11-28', authorization: `Bearer ${token}`, ...extra }
  }

  async function post(url, body) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'dsh-github' },
      body: JSON.stringify(body),
    })
    return response.json()
  }

  async function apiRequest(url, token, method = 'GET', body) {
    const response = await fetch(url, {
      method,
      headers: headers(token, body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(`GitHub API ${response.status}: ${data.message || response.statusText || 'request failed'}`)
    return data
  }

  async function fetchUser(token) {
    return apiRequest(`${GITHUB_API}/user`, token)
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
    lastVerify = null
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
          lastVerify = { ok: true, at: Date.now(), message: 'ok' }
        })
        .catch(err => { lastError = err?.message || String(err) })
      return ok(url)
    } catch (e) {
      return fail(`无法开始 GitHub 登录：${e?.message || e}`)
    }
  }

  async function logout() {
    await ctx.credentials.deleteRecord(RECORD)
    lastError = null
    lastVerify = null
    return ok('已断开 GitHub 连接 / GitHub disconnected')
  }

  async function verifyConnection() {
    const grant = await readGrant()
    if (!grant?.access) return { ok: false, error: 'GitHub 未连接 / Not connected' }
    try {
      const user = await fetchUser(grant.access)
      lastVerify = { ok: true, at: Date.now(), message: 'ok' }
      return { ok: true, login: user.login, name: user.name ?? null, at: lastVerify.at }
    } catch (e) {
      lastVerify = { ok: false, at: Date.now(), message: e?.message || String(e) }
      return { ok: false, error: lastVerify.message }
    }
  }

  function gitEnv(token) {
    return {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'http.https://github.com/.extraHeader',
      GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`,
    }
  }

  async function gitRaw(args, cwd, token) {
    try {
      const { stdout, stderr } = await runFile('git', args, { cwd, env: gitEnv(token), maxBuffer: 8 * 1024 * 1024 })
      return { stdout: stdout.trim(), stderr: stderr.trim(), code: 0 }
    } catch (e) {
      return {
        stdout: String(e?.stdout || '').trim(),
        stderr: String(e?.stderr || e?.message || '').trim(),
        code: typeof e?.code === 'number' ? e.code : 1,
      }
    }
  }

  async function git(args, cwd, token) {
    const result = await gitRaw(args, cwd, token)
    return [result.stdout, result.stderr ? `[stderr] ${result.stderr}` : ''].filter(Boolean).join('\n')
  }

  function parseOwnerRepo(remoteUrl) {
    const match = /github\.com[:/]([^/]+)\/([^/.]+?)(?:\.git)?$/i.exec(String(remoteUrl || '').trim())
    return match ? { owner: match[1], repo: match[2] } : null
  }

  async function repoInfo(cwd, token) {
    try {
      const top = await git(['rev-parse', '--show-toplevel'], cwd, token)
      if (!top || top.startsWith('[stderr]')) return null
      const [branch, remote, status, head] = await Promise.all([
        git(['branch', '--show-current'], top, token),
        git(['remote', 'get-url', 'origin'], top, token),
        git(['status', '--short'], top, token),
        git(['rev-parse', '--short', 'HEAD'], top, token),
      ])
      const cleanRemote = remote.startsWith('[stderr]') ? '' : remote
      return {
        path: top,
        branch: branch || '',
        remote: cleanRemote,
        head: head || '',
        dirty: status.trim().length > 0,
        changes: status ? status.split('\n').filter(Boolean).slice(0, 30) : [],
        ...(parseOwnerRepo(cleanRemote) || {}),
      }
    } catch {
      return null
    }
  }

  async function listGithubRepos(token) {
    const limit = Math.max(1, Math.min(100, Number(config.repoLimit) || 100))
    const url = `${GITHUB_API}/user/repos?per_page=${limit}&sort=updated&affiliation=owner,collaborator,organization_member`
    const data = await apiRequest(url, token)
    return (Array.isArray(data) ? data : []).map(item => ({
      full_name: item.full_name,
      owner: item.owner?.login || '',
      repo: item.name,
      clone_url: item.clone_url,
      default_branch: item.default_branch,
      private: Boolean(item.private),
      description: item.description || '',
      html_url: item.html_url,
      updated_at: item.updated_at,
    }))
  }

  async function cloneGithubRepo(fullName, targetDir, token) {
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(fullName)) throw new Error('仓库名格式应为 owner/repo')
    const target = targetDir && targetDir.trim() ? targetDir.trim() : join(homedir(), fullName.split('/')[1])
    const result = await gitRaw(['clone', `https://github.com/${fullName}.git`, target], homedir(), token)
    if (result.code !== 0) throw new Error(result.stderr || result.stdout || 'git clone 失败')
    await savePrefs({ githubRepo: fullName, repoPath: target })
    return { fullName, path: target }
  }

  async function statusPayload() {
    const grant = await readGrant()
    const prefs = await readPrefs()
    const token = grant?.access
    let repo = null
    if (token && prefs.repoPath) repo = await repoInfo(prefs.repoPath, token)
    if (!repo && token) {
      const current = await repoInfo(process.cwd(), token)
      if (current) repo = current
    }
    return {
      connected: Boolean(grant?.login),
      login: grant?.login || '',
      name: grant?.name || '',
      scope: grant?.scope || config.scope,
      obtainedAt: grant?.obtainedAt || null,
      verified: lastVerify,
      repo,
      githubRepo: prefs.githubRepo,
      prefs,
      error: lastError || '',
    }
  }

  function json(res, status, value) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(value))
  }

  async function readBody(req) {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > 65536) throw new Error('body too large')
      chunks.push(chunk)
    }
    const text = Buffer.concat(chunks).toString('utf8')
    return text ? JSON.parse(text) : {}
  }
  const webServer = ctx.webServer
  if (webServer) {
    ctx.effect(() => {
      const unregister = [
        webServer.register({ kind: 'exact', path: '/dsh-github/status', auth: 'anonymous', handler: async (_req, res) => {
          json(res, 200, await statusPayload())
        } }),
        webServer.register({ kind: 'exact', path: '/dsh-github/repos', auth: 'anonymous', handler: async (_req, res) => {
          try {
            const grant = await readGrant()
            if (!grant?.access) { json(res, 200, { repos: [], error: 'GitHub 未连接 / Not connected' }); return }
            json(res, 200, { repos: await listGithubRepos(grant.access) })
          } catch (e) { json(res, 200, { repos: [], error: e?.message || String(e) }) }
        } }),
        webServer.register({ kind: 'exact', path: '/dsh-github/clone', auth: 'anonymous', handler: async (req, res) => {
          try {
            const grant = await readGrant()
            if (!grant?.access) { json(res, 400, { ok: false, error: 'GitHub 未连接 / Not connected' }); return }
            const body = await readBody(req)
            const cloned = await cloneGithubRepo(String(body.fullName || body.githubRepo || ''), body.targetDir, grant.access)
            json(res, 200, { ok: true, ...cloned, status: await statusPayload() })
          } catch (e) { json(res, 400, { ok: false, error: e?.message || String(e) }) }
        } }),
        webServer.register({ kind: 'exact', path: '/dsh-github/prefs', auth: 'anonymous', handler: async (req, res) => {
          try {
            await savePrefs(await readBody(req))
            json(res, 200, await statusPayload())
          } catch (e) { json(res, 400, { ok: false, error: e?.message || String(e) }) }
        } }),
        webServer.register({ kind: 'exact', path: '/dsh-github/verify', auth: 'anonymous', handler: async (_req, res) => {
          json(res, 200, await verifyConnection())
        } }),
        webServer.register({ kind: 'exact', path: '/dsh-github/login', auth: 'anonymous', handler: async (_req, res) => {
          const result = await startLogin()
          json(res, 200, { ok: result.kind === 'success', url: result.kind === 'success' ? result.text : '', error: result.kind === 'error' ? result.text : '' })
        } }),
        webServer.register({ kind: 'exact', path: '/dsh-github/logout', auth: 'anonymous', handler: async (_req, res) => {
          await logout()
          json(res, 200, { ok: true })
        } }),
      ]
      return () => { for (const dispose of unregister) dispose() }
    }, 'dsh-github: web routes')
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
  const num = description => ({ type: 'integer', description })

  async function requireGrant() {
    const grant = await readGrant()
    if (!grant?.access) throw new Error('GitHub 未连接，请先在「设置 → GitHub 连接」登录 / Not connected, sign in in Settings > GitHub connection')
    return grant
  }

  const GIT_ACTIONS = [
    'status', 'add', 'commit', 'push', 'pull', 'commit_push',
    'diff', 'log', 'branch', 'checkout', 'stash', 'fetch', 'tag', 'remote', 'undo_commit',
  ]

  ctx.tools.register(textTool(
    'github_status',
    'Check GitHub login, token scope, and the bound repository with branch and dirty state.',
    obj({}),
    async () => {
      const s = await statusPayload()
      if (!s.connected) return 'GitHub 未连接，请先在「设置 → GitHub 连接」登录 / Not connected'
      const lines = [`GitHub 已连接 / Connected: @${s.login} (scope: ${s.scope})`]
      if (s.githubRepo) lines.push(`GitHub 仓库 / GitHub repo: ${s.githubRepo}`)
      if (s.repo) lines.push(`本地目录 / Local: ${s.repo.path}`, `分支 / Branch: ${s.repo.branch || '(detached)'}`, `状态 / Status: ${s.repo.dirty ? '有未提交改动 / dirty' : '干净 / clean'}`, `远端 / Remote: ${s.repo.remote || '(none)'}`)
      else if (!s.githubRepo) lines.push('未绑定仓库 / No repository bound')
      return lines.join('\n')
    },
  ))

  ctx.tools.register(textTool(
    'github_login',
    'Start GitHub device login and return a verification URL for the user.',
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
    async () => { await logout(); return '已断开 GitHub 连接 / GitHub disconnected.' },
  ))

  ctx.tools.register(textTool(
    'github_repo',
    'Inspect the bound GitHub repository or list repositories accessible to the signed-in account.',
    obj({ action: { type: 'string', enum: ['current', 'scan'], description: 'current reports the bound GitHub repository and local checkout; scan lists repositories on GitHub.' } }, ['action']),
    async args => {
      const grant = await requireGrant()
      const prefs = await readPrefs()
      if (args.action === 'scan') {
        const repos = await listGithubRepos(grant.access)
        return repos.length ? repos.map(r => `${r.full_name} | ${r.default_branch} | ${r.private ? 'private' : 'public'}`).join('\n') : '未发现仓库 / No repositories found'
      }
      const info = prefs.repoPath ? await repoInfo(prefs.repoPath, grant.access) : null
      return JSON.stringify({ githubRepo: prefs.githubRepo || '', localRepo: info }, null, 2)
    },
  ))
  ctx.tools.register(textTool(
    'github_git',
    'Run a guarded git operation using the stored OAuth token. Supports status, add, commit, push, pull, commit_push, diff, log, branch, checkout, stash, fetch, tag, remote and undo_commit. Defaults cwd to the repository bound in Settings.',
    obj({
      action: { type: 'string', enum: GIT_ACTIONS, description: 'Operation to run.' },
      cwd: str('Repository directory. Defaults to the repository bound in Settings.'),
      message: str('Commit message, required for commit and commit_push.'),
      remote: str('Git remote name. Defaults to origin.'),
      branch: str('Branch name for push, pull, checkout, branch or tag.'),
      count: num('Number of commits for log or diff.'),
      stashAction: { type: 'string', enum: ['push', 'pop', 'list'], description: 'Stash sub-action.' },
    }, ['action']),
    async args => {
      const grant = await requireGrant()
      const prefs = await readPrefs()
      const token = grant.access
      const cwd = args.cwd || prefs.repoPath || process.cwd()
      const remote = args.remote || 'origin'
      const target = args.branch ? [remote, args.branch] : [remote]
      const branch = () => git(['branch', '--show-current'], cwd, token)

      if (args.action === 'status') return git(['status', '--short', '--branch'], cwd, token)
      if (args.action === 'add') return git(['add', '-A'], cwd, token)
      if (args.action === 'diff') return git(['diff', ...(args.count ? ['-n', String(args.count)] : [])], cwd, token)
      if (args.action === 'log') return git(['log', '--oneline', '--decorate', '-n', String(Math.max(1, Math.min(100, args.count || 10)))], cwd, token)
      if (args.action === 'branch') return git(args.branch ? ['branch', args.branch] : ['branch', '-a'], cwd, token)
      if (args.action === 'checkout') {
        if (!args.branch) throw new Error('checkout 需要 branch / requires branch')
        return git(['checkout', args.branch], cwd, token)
      }
      if (args.action === 'stash') {
        const action = args.stashAction || 'push'
        return git(action === 'list' ? ['stash', 'list'] : ['stash', action], cwd, token)
      }
      if (args.action === 'fetch') return git(['fetch', remote], cwd, token)
      if (args.action === 'tag') return git(args.branch ? ['tag', args.branch] : ['tag', '-l'], cwd, token)
      if (args.action === 'remote') return git(['remote', '-v'], cwd, token)
      if (args.action === 'undo_commit') return git(['reset', '--soft', 'HEAD~1'], cwd, token)
      if (args.action === 'pull') return git(['pull', ...target], cwd, token)

      if (args.action === 'push' || args.action === 'commit_push') {
        const current = await branch()
        if (prefs.protectMain && PROTECTED_BRANCHES.has(current)) {
          throw new Error(`保护策略禁止直接推送到 ${current} / Push to ${current} is blocked. Create a feature branch or disable protection in Settings.`)
        }
      }

      if (args.action === 'commit' || args.action === 'commit_push') {
        if (!args.message) throw new Error('commit / commit_push 需要 message / requires message')
      }

      if (args.action === 'commit') return git(['commit', '-m', args.message], cwd, token)
      if (args.action === 'push') return git(['push', ...target], cwd, token)

      const preflight = [
        `分支 / Branch: ${await branch()}`,
        '提交前检查 / Pre-commit check:',
        (await git(['status', '--short'], cwd, token)) || '(无未提交改动 / clean)',
        (await git(['diff', '--stat'], cwd, token)) || '(无差异 / no diff)',
      ].join('\n')
      const parts = [
        preflight,
        await git(['add', '-A'], cwd, token),
        await git(['commit', '-m', args.message], cwd, token),
        await git(['push', ...target], cwd, token),
      ]
      return parts.filter(Boolean).join('\n')
    },
    120000,
  ))
  const API_RESOURCES = ['repo_info', 'pr_list', 'pr_view', 'pr_create', 'pr_comments', 'pr_comment_create', 'issue_list', 'issue_view', 'issue_create', 'user_info']

  ctx.tools.register(textTool(
    'github_api',
    'Call GitHub REST API for repository info, pull requests, and issues using the stored OAuth token. owner/repo default to the bound repository remote.',
    obj({
      resource: { type: 'string', enum: API_RESOURCES, description: 'API operation to run.' },
      owner: str('Repository owner. Defaults to bound repository.'),
      repo: str('Repository name. Defaults to bound repository.'),
      number: num('PR or issue number.'),
      title: str('Title for pr_create or issue_create.'),
      body: str('Body text for create or comment operations.'),
      head: str('Head branch for pr_create.'),
      base: str('Base branch for pr_create. Defaults to main.'),
      state: { type: 'string', enum: ['open', 'closed', 'all'], description: 'Filter for list operations.' },
      limit: num('Maximum items for list operations (1-50, default 10).'),
    }, ['resource']),
    async args => {
      const grant = await requireGrant()
      const token = grant.access
      const prefs = await readPrefs()
      const bound = prefs.githubRepo && prefs.githubRepo.includes('/') ? prefs.githubRepo.split('/') : null
      const local = !bound && prefs.repoPath ? await repoInfo(prefs.repoPath, token) : null
      const owner = args.owner || bound?.[0] || local?.owner || ''
      const repo = args.repo || bound?.[1] || local?.repo || ''
      const base = `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
      const limit = Math.max(1, Math.min(50, args.limit || 10))
      if (args.resource !== 'user_info' && (!owner || !repo)) throw new Error('无法确定仓库 / Cannot determine owner/repo: bind a repository in Settings or pass owner and repo')
      let url = base
      let method = 'GET'
      let payload
      switch (args.resource) {
        case 'user_info': url = `${GITHUB_API}/user`; break
        case 'repo_info': break
        case 'pr_list': url = `${base}/pulls?state=${args.state || 'open'}&per_page=${limit}`; break
        case 'pr_view':
          if (!args.number) throw new Error('pr_view 需要 number / requires number')
          url = `${base}/pulls/${args.number}`; break
        case 'pr_create':
          if (!args.title || !args.head) throw new Error('pr_create 需要 title 和 head / requires title and head')
          method = 'POST'; url = `${base}/pulls`; payload = { title: args.title, head: args.head, base: args.base || 'main', body: args.body || '' }; break
        case 'pr_comments':
          if (!args.number) throw new Error('pr_comments 需要 number / requires number')
          url = `${base}/issues/${args.number}/comments?per_page=${limit}`; break
        case 'pr_comment_create':
          if (!args.number || !args.body) throw new Error('pr_comment_create 需要 number 和 body / requires number and body')
          method = 'POST'; url = `${base}/issues/${args.number}/comments`; payload = { body: args.body }; break
        case 'issue_list': url = `${base}/issues?state=${args.state || 'open'}&per_page=${limit}`; break
        case 'issue_view':
          if (!args.number) throw new Error('issue_view 需要 number / requires number')
          url = `${base}/issues/${args.number}`; break
        case 'issue_create':
          if (!args.title) throw new Error('issue_create 需要 title / requires title')
          method = 'POST'; url = `${base}/issues`; payload = { title: args.title, body: args.body || '' }; break
        default: throw new Error(`未知资源 / Unknown resource: ${args.resource}`)
      }
      const data = await apiRequest(url, token, method, payload)
      if (Array.isArray(data)) {
        return data.map(item => item.pull_request ? `#${item.number} [PR] ${item.title} (${item.state})` : `#${item.number} ${item.title} (${item.state})`).join('\n') || '(空 / empty)'
      }
      return JSON.stringify(data, null, 2)
    },
    60000,
  ))
}

window.__ModuleLoader__.load({
  id: '@learn-py-c/dsh-github',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'githubConnect'
    const en = {
      settingsTitle: 'GitHub connection',
      settingsHint: 'Sign in with GitHub, bind a repository, and let the agent run guarded git and GitHub API operations.',
      connect: 'Connect GitHub',
      disconnect: 'Disconnect',
      connected: 'GitHub connected',
      notConnected: 'Not connected',
      working: 'Working…',
      opening: 'Opening GitHub…',
      waiting: 'Waiting for GitHub login…',
      failed: 'GitHub login did not complete',
      ready: 'Connected. The agent can now run github_git and github_api.',
      popupBlocked: 'Allow pop-ups for DSH, then click Connect GitHub again.',
      deviceHint: 'Confirm this code on GitHub, then DSH will sign in automatically:',
      apiError: 'GitHub connection service is unavailable. Reload DSH and try again.',
      account: 'Account',
      scope: 'Scope',
      authorizedAt: 'Authorized',
      verifiedOk: 'Connection verified',
      verifiedBad: 'Connection check failed',
      verify: 'Verify connection',
      repoTitle: 'Repository binding',
      githubRepo: 'GitHub repository (owner/repo)',
      repoPath: 'Local checkout path',
      clone: 'Clone to local',
      cloned: 'Cloned and bound',
      save: 'Save',
      saved: 'Settings saved',
      scan: 'Scan GitHub repos',
      noRepos: 'No repositories found',
      chooseRepo: 'Choose a GitHub repository…',
      protectMain: 'Block direct pushes to main / master',
      protectMainHint: 'When enabled, github_git refuses push and commit_push on main/master. Create a feature branch instead.',
      branch: 'Branch',
      clean: 'Clean',
      dirty: 'Has uncommitted changes',
      remote: 'Remote',
      boundRepo: 'Active repository',
      noBoundRepo: 'No GitHub repository bound. github_api needs owner/repo or a bound repository.',
      toolsHint: 'Agent tools: github_status, github_repo, github_git, github_api, github_login, github_logout.',
      configureHint: 'No OAuth app setup is needed. Device login stores the token in the local DSH credential store.',
    }
    const zh = {
      settingsTitle: 'GitHub 连接',
      settingsHint: '登录 GitHub、绑定仓库，代理即可执行受保护的 Git 与 GitHub API 操作。',
      connect: '连接 GitHub',
      disconnect: '断开连接',
      connected: 'GitHub 已连接',
      notConnected: '未连接',
      working: '处理中…',
      opening: '正在打开 GitHub…',
      waiting: '等待 GitHub 登录完成…',
      failed: 'GitHub 登录未完成',
      ready: '已连接，现在可以让代理执行 github_git 和 github_api。',
      popupBlocked: '请允许 DSH 弹出窗口，然后重新点击“连接 GitHub”。',
      deviceHint: '在 GitHub 页面确认此代码，DSH 会自动完成登录：',
      apiError: 'GitHub 连接服务不可用，请重新加载 DSH 后重试。',
      account: '账号',
      scope: '授权范围',
      authorizedAt: '授权时间',
      verifiedOk: '连接验证通过',
      verifiedBad: '连接验证失败',
      verify: '验证连接',
      repoTitle: '仓库绑定',
      githubRepo: 'GitHub 仓库 (owner/repo)',
      repoPath: '本地仓库路径',
      clone: '克隆到本地',
      cloned: '已克隆并绑定',
      save: '保存',
      saved: '设置已保存',
      scan: '扫描 GitHub 仓库',
      noRepos: '未发现仓库',
      chooseRepo: '选择 GitHub 仓库…',
      protectMain: '禁止直接推送到 main / master',
      protectMainHint: '开启后 github_git 会拒绝在 main/master 上执行 push 和 commit_push，请先建功能分支。',
      branch: '分支',
      clean: '干净',
      dirty: '有未提交改动',
      remote: '远端',
      boundRepo: '当前仓库',
      noBoundRepo: '未绑定 GitHub 仓库，github_api 需要提供 owner/repo 或先在此绑定。',
      toolsHint: '代理工具：github_status、github_repo、github_git、github_api、github_login、github_logout。',
      configureHint: '无需配置 OAuth App。设备登录会把令牌保存到 DSH 本地凭据库。',
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }))
        const t = ctx.locale.bind(NS)

        const API = '/dsh-github'
        async function api(path, options = {}) {
          const response = await fetch(API + path, {
            ...options, headers: { 'content-type': 'application/json', ...(options.headers || {}) },
          })
          return response.json()
        }

        function glyph(size) {
          return h('svg', { viewBox: '0 0 16 16', width: size, height: size, 'aria-hidden': true, style: { display: 'block', flex: 'none' } },
            h('path', { d: 'M5.5 10.5h5a3 3 0 000-6H9', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }),
            h('path', { d: 'M10.5 5.5h-5a3 3 0 000 6H7', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', opacity: 0.65 }),
          )
        }

        const buttonStyle = {
          display: 'inline-flex', alignItems: 'center', gap: '5px', height: '26px',
          padding: '0 10px', borderRadius: 'var(--dsw-radius-sm)', cursor: 'pointer', flex: 'none',
          border: '0.5px solid var(--dsw-alias-border-l3)',
          background: 'var(--dsw-alias-interactive-bg-hover)',
          color: 'var(--dsw-alias-label-primary)',
          font: 'inherit', fontSize: '12px', lineHeight: '18px', whiteSpace: 'nowrap',
        }
        const inputStyle = {
          boxSizing: 'border-box', flex: '1 1 260px', minWidth: '180px', height: '28px',
          padding: '0 8px', borderRadius: 'var(--dsw-radius-sm)',
          border: '0.5px solid var(--dsw-alias-border-l3)',
          background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)',
          font: 'inherit', fontSize: '12px',
        }

        function GithubSettings() {
          const [status, setStatus] = React.useState(null)
          const [repos, setRepos] = React.useState([])
          const [scanDone, setScanDone] = React.useState(false)
          const [repoPath, setRepoPath] = React.useState('')
          const [githubRepo, setGithubRepo] = React.useState('')
          const [protectMain, setProtectMain] = React.useState(true)
          const [busy, setBusy] = React.useState(false)
          const [notice, setNotice] = React.useState('')
          const alive = React.useRef(true)

          React.useEffect(() => {
            alive.current = true
            return () => { alive.current = false }
          }, [])

          async function refresh() {
            const data = await api('/status')
            if (!alive.current) return data
            setStatus(data)
            setRepoPath(data.prefs?.repoPath || '')
            setGithubRepo(data.prefs?.githubRepo || '')
            setProtectMain(data.prefs?.protectMain !== false)
            return data
          }

          React.useEffect(() => {
            refresh().catch(() => { if (alive.current) setNotice(t('apiError')) })
          }, [])

          async function readStatus() {
            const data = await api('/status')
            if (data.connected && data.login) return `@${data.login}`
            return data.error ? `!${data.error}` : ''
          }

          async function onLoginClick() {
            if (busy) return
            setBusy(true)
            let win = null
            try {
              if (status?.connected) {
                await api('/logout', { method: 'POST' })
                setNotice('')
                await refresh()
                return
              }
              setNotice(t('opening'))
              const data = await api('/login', { method: 'POST' })
              if (!data.ok || !data.url) throw new Error(data.error || t('apiError'))
              win = window.open('', '_blank')
              if (win) {
                try {
                  win.document.write('<!doctype html><meta charset="utf-8"><title>GitHub</title><p>' + t('opening') + '</p>')
                  win.document.close()
                } catch {}
              }
              const opened = win || window.open(data.url, '_blank', 'noopener,noreferrer')
              if (!opened) throw new Error(t('popupBlocked'))
              if (win) win.location.href = data.url
              let deviceCode = ''
              try { deviceCode = new URL(data.url).searchParams.get('user_code') || '' } catch {}
              if (alive.current) setNotice(deviceCode ? `${t('deviceHint')} ${deviceCode}` : t('waiting'))
              for (let i = 0; i < 75 && alive.current; i++) {
                await new Promise(r => setTimeout(r, 2000))
                const state = await readStatus()
                if (state.startsWith('@')) {
                  if (alive.current) { setNotice(t('ready')); await refresh() }
                  return
                }
                if (state.startsWith('!')) {
                  if (alive.current) setNotice(state.slice(1))
                  return
                }
              }
              if (alive.current) setNotice(t('failed'))
            } catch (e) {
              if (win) { try { win.close() } catch {} }
              if (alive.current) setNotice(e?.message || String(e))
            } finally {
              if (alive.current) setBusy(false)
            }
          }

          async function onVerify() {
            if (busy) return
            setBusy(true)
            try {
              const data = await api('/verify', { method: 'POST' })
              if (alive.current) setNotice(data.ok ? `${t('verifiedOk')} @${data.login}` : `${t('verifiedBad')}: ${data.error || ''}`)
              await refresh()
            } catch (e) {
              if (alive.current) setNotice(e?.message || String(e))
            } finally {
              if (alive.current) setBusy(false)
            }
          }

          async function onScan() {
            if (busy) return
            setBusy(true)
            setScanDone(false)
            try {
              const data = await api('/repos')
              if (alive.current) {
                setRepos(data.repos || [])
                setScanDone(true)
                if (data.error) setNotice(data.error)
              }
            } catch (e) {
              if (alive.current) setNotice(e?.message || String(e))
            } finally {
              if (alive.current) setBusy(false)
            }
          }

          async function onSave() {
            if (busy) return
            setBusy(true)
            try {
              const data = await api('/prefs', { method: 'POST', body: JSON.stringify({ repoPath, githubRepo, protectMain }) })
              if (alive.current) { setNotice(t('saved')); setStatus(data); setRepoPath(data.prefs?.repoPath || ''); setGithubRepo(data.prefs?.githubRepo || ''); setProtectMain(data.prefs?.protectMain !== false) }
            } catch (e) {
              if (alive.current) setNotice(e?.message || String(e))
            } finally {
              if (alive.current) setBusy(false)
            }
          }

          async function onClone() {
            if (busy || !githubRepo) return
            setBusy(true)
            try {
              const data = await api('/clone', { method: 'POST', body: JSON.stringify({ fullName: githubRepo }) })
              if (!data.ok) throw new Error(data.error || t('apiError'))
              if (alive.current) { setNotice(t('cloned')); setStatus(data.status); setRepoPath(data.status?.prefs?.repoPath || ''); setGithubRepo(data.status?.prefs?.githubRepo || '') }
            } catch (e) {
              if (alive.current) setNotice(e?.message || String(e))
            } finally {
              if (alive.current) setBusy(false)
            }
          }

          const connected = Boolean(status?.connected)
          const repo = status?.repo || null
          const verified = status?.verified || null
          const boxStyle = { display: 'flex', flexDirection: 'column', gap: '10px', padding: '12px', borderRadius: 'var(--dsw-radius-md)', border: '0.5px solid var(--dsw-alias-border-l3)' }
          const muted = { color: 'var(--dsw-alias-label-caption)', fontSize: '12px', lineHeight: '18px', overflowWrap: 'anywhere' }
          return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: '760px' } },
            h('h2', { style: { margin: 0, fontSize: '16px', lineHeight: '24px', color: 'var(--dsw-alias-label-primary)' } }, t('settingsTitle')),
            h('p', { style: { margin: 0, fontSize: '13px', lineHeight: '20px', color: 'var(--dsw-alias-label-secondary)' } }, t('settingsHint')),

            h('div', { style: boxStyle },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                h('span', { style: { fontSize: '13px', fontWeight: 500, color: 'var(--dsw-alias-label-primary)' } }, t('account')),
                h('span', { style: { fontSize: '13px', color: connected ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-label-secondary)' } }, connected ? `@${status.login}${status.name ? ` (${status.name})` : ''}` : t('notConnected')),
                h('button', { type: 'button', disabled: busy, onClick: onLoginClick, 'aria-busy': busy, style: buttonStyle }, busy ? t('working') : connected ? t('disconnect') : t('connect')),
                connected ? h('button', { type: 'button', disabled: busy, onClick: onVerify, style: buttonStyle }, t('verify')) : null,
              ),
              connected ? h('div', { style: { display: 'flex', gap: '16px', flexWrap: 'wrap', ...muted } },
                h('span', null, `${t('scope')}: ${status.scope || 'repo'}`),
                status.obtainedAt ? h('span', null, `${t('authorizedAt')}: ${new Date(status.obtainedAt).toLocaleString()}`) : null,
                verified ? h('span', { style: { color: verified.ok ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-state-error-primary)' } }, verified.ok ? t('verifiedOk') : `${t('verifiedBad')}: ${verified.message}`) : null,
              ) : null,
              notice ? h('div', { role: 'status', 'aria-live': 'polite', style: { ...muted, color: 'var(--dsw-alias-label-secondary)' } }, notice) : null,
            ),

            h('div', { style: boxStyle },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                h('span', { style: { fontSize: '13px', fontWeight: 500, color: 'var(--dsw-alias-label-primary)' } }, t('repoTitle')),
                h('button', { type: 'button', disabled: busy || !connected, onClick: onScan, 'aria-busy': busy, style: buttonStyle }, busy ? t('working') : t('scan')),
                h('button', { type: 'button', disabled: busy || !githubRepo, onClick: onClone, style: buttonStyle }, t('clone')),
                h('button', { type: 'button', disabled: busy, onClick: onSave, style: buttonStyle }, t('save')),
              ),
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                h('label', { htmlFor: 'dsh-github-repo', style: muted }, t('githubRepo')),
                h('input', { id: 'dsh-github-repo', type: 'text', value: githubRepo, onChange: e => setGithubRepo(e.target.value), placeholder: 'owner/repo', style: inputStyle }),
              ),
              repos.length ? h('select', { 'aria-label': t('chooseRepo'), value: githubRepo, onChange: e => setGithubRepo(e.target.value), style: { ...inputStyle, flex: '1 1 100%' } },
                h('option', { value: '' }, t('chooseRepo')),
                ...repos.map(item => h('option', { key: item.full_name, value: item.full_name }, `${item.full_name} (${item.default_branch || 'main'}${item.private ? ', private' : ''})`)),
              ) : (scanDone ? h('div', { style: muted }, t('noRepos')) : null),
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
                h('label', { htmlFor: 'dsh-github-repo-path', style: muted }, t('repoPath')),
                h('input', { id: 'dsh-github-repo-path', type: 'text', value: repoPath, onChange: e => setRepoPath(e.target.value), placeholder: '/path/to/checkout', style: inputStyle }),
              ),
              h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)', cursor: 'pointer' } },
                h('input', { type: 'checkbox', checked: protectMain, onChange: e => setProtectMain(e.target.checked) }),
                h('span', null, t('protectMain')),
              ),
              h('div', { style: muted }, t('protectMainHint')),
              repo ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '2px', ...muted } },
                h('div', null, `${t('boundRepo')}: ${repo.path}`),
                h('div', null, `${t('branch')}: ${repo.branch || '(detached)'} · ${t('remote')}: ${repo.remote || '(none)'}`),
                h('div', null, repo.dirty ? `${t('dirty')}: ${repo.changes.length}` : t('clean')),
              ) : h('div', { style: muted }, t('noBoundRepo')),
            ),

            h('p', { style: muted }, t('toolsHint')),
            h('p', { style: muted }, t('configureHint')),
          )
        }

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: 'dsh-github', order: 90,
          label: () => t('settingsTitle'), locale: NS,
        }, GithubSettings))

        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon', id: 'dsh-github',
        }, function GithubSettingsIcon({ size }) { return glyph(size || 16) }))
      },
    }
  },
})

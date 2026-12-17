window.__ModuleLoader__.load({
  id: '@local/dsh-github-connect',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'githubConnect'
    const en = {
      connect: 'Connect GitHub',
      connected: 'GitHub connected',
      disconnect: 'Disconnect',
      working: 'Working…',
      opening: 'Opening GitHub…',
      waiting: 'Waiting for GitHub login…',
      failed: 'GitHub login did not complete',
      ready: 'Connected. The agent can now run github_git.',
      popupBlocked: 'Allow pop-ups for DSH, then click Connect GitHub again.',
      deviceHint: 'Confirm this code on GitHub, then DSH will sign in automatically:',
      apiError: 'GitHub connection service is unavailable. Reload DSH and try again.',
      settingsTitle: 'GitHub connection',
      settingsHint: 'Sign in with GitHub so the agent can run git add, commit, push and pull.',
      configureHint: 'No OAuth app setup is needed. Click the button and approve the device code on GitHub; DSH stores the resulting login automatically.',
    }
    const zh = {
      connect: '连接 GitHub',
      connected: 'GitHub 已连接',
      disconnect: '断开连接',
      working: '处理中…',
      opening: '正在打开 GitHub…',
      waiting: '等待 GitHub 登录完成…',
      failed: 'GitHub 登录未完成',
      ready: '已连接，现在可以让代理执行 github_git。',
      popupBlocked: '请允许 DSH 弹出窗口，然后重新点击“连接 GitHub”。',
      deviceHint: '在 GitHub 页面确认此代码，DSH 会自动完成登录：',
      apiError: 'GitHub 连接服务不可用，请重新加载 DSH 后重试。',
      settingsTitle: 'GitHub 连接',
      settingsHint: '使用 GitHub 登录，代理即可执行 git add、commit、push、pull。',
      configureHint: '无需配置 OAuth App。点击按钮后在 GitHub 页面确认设备代码，DSH 会自动保存登录状态。',
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }))
        const t = ctx.locale.bind(NS)

        const API = '/github-connect'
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

        function GithubControl() {
          const [connected, setConnected] = React.useState(false)
          const [login, setLogin] = React.useState('')
          const [busy, setBusy] = React.useState(false)
          const [notice, setNotice] = React.useState('')
          const alive = React.useRef(true)
          React.useEffect(() => {
            alive.current = true
            return () => { alive.current = false }
          }, [])
          React.useEffect(() => {
            api('/status').then(data => {
              if (!alive.current) return
              if (data.connected && data.login) {
                setConnected(true); setLogin(data.login); setNotice(t('ready'))
              } else if (data.error) {
                setNotice(data.error)
              }
            }).catch(() => {})
          }, [])

          async function readStatus() {
            const data = await api('/status')
            return data.connected && data.login ? `@${data.login}` : (data.error ? `!${data.error}` : '')
          }

          async function onClick() {
            if (busy) return
            setBusy(true)
            let win = null
            try {
              if (connected) {
                await api('/logout', { method: 'POST' })
                if (alive.current) { setConnected(false); setLogin(''); setNotice('') }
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
                const status = await readStatus()
                if (status.startsWith('@')) {
                  if (alive.current) { setConnected(true); setLogin(status.slice(1)); setNotice(t('ready')) }
                  return
                }
                if (status.startsWith('!')) {
                  if (alive.current) setNotice(status.slice(1))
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

          const label = busy ? t('working') : connected ? `@${login} · ${t('disconnect')}` : t('connect')
          return h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px', maxWidth: '100%', minWidth: 0 } },
            h('button', {
              type: 'button', disabled: busy, onClick,
              'aria-label': connected ? `${t('connected')} @${login}, ${t('disconnect')}` : t('connect'),
              'aria-busy': busy,
              title: connected ? `${t('connected')} @${login} — ${t('disconnect')}` : t('connect'),
              onFocus: e => { e.currentTarget.style.outline = '2px solid var(--dsw-alias-state-business-primary)' },
              onBlur: e => { e.currentTarget.style.outline = 'none' },
              style: {
                display: 'inline-flex', alignItems: 'center', gap: '5px', height: '24px',
                padding: '0 9px', borderRadius: '999px', cursor: busy ? 'default' : 'pointer', flex: 'none',
                border: '0.5px solid var(--dsw-alias-border-l3)',
                background: 'var(--dsw-alias-interactive-bg-hover)',
                color: connected ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-label-secondary)',
                opacity: busy ? 0.7 : 1,
                font: 'inherit', fontSize: '12px', lineHeight: '18px', whiteSpace: 'nowrap',
              },
            }, glyph(14), h('span', null, label)),
            notice ? h('span', {
              role: 'status', 'aria-live': 'polite', title: notice,
              style: { color: 'var(--dsw-alias-label-caption)', fontSize: '12px', lineHeight: '16px', maxWidth: '260px', whiteSpace: 'normal', overflowWrap: 'anywhere' },
            }, notice) : null,
          )
        }

        function GithubSettings() {
          return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: '720px' } },
            h('h2', { style: { margin: 0, fontSize: '16px', lineHeight: '24px', color: 'var(--dsw-alias-label-primary)' } }, t('settingsTitle')),
            h('p', { style: { margin: 0, fontSize: '13px', lineHeight: '20px', color: 'var(--dsw-alias-label-secondary)' } }, t('settingsHint')),
            h(GithubControl),
            h('p', { style: { margin: 0, fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-label-caption)', overflowWrap: 'anywhere' } }, t('configureHint')),
          )
        }

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: 'github-connect', order: 90,
          label: () => t('settingsTitle'), locale: NS,
        }, GithubSettings))

        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon', id: 'github-connect',
        }, function GithubSettingsIcon({ size }) { return glyph(size || 16) }))
      },
    }
  },
})

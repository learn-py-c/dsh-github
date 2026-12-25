# dsh-github

一个用于 DeepSeek Harness（DSH）的 GitHub 连接插件。点击一次即可打开 GitHub 设备登录页；用户在网页上完成登录后，DSH 自动保存授权，并让代理执行 Git 操作。

## 功能特性

- 一键设备登录：不需要注册 OAuth App，也不需要填写 Client Secret。
- 自动保持登录：授权成功后自动获取访问令牌并存入 DSH 本地凭据库。
- 登录入口只在「设置 → GitHub 连接」；会话输入框下方不再显示按钮。
- 状态查询走 DSH Web 服务的同源接口，不写会话日志，不在对话里刷屏。
- 仓库绑定与自动 cwd：在设置页「扫描 GitHub 仓库」列出账号可访问的在线仓库，选择后保存 `owner/repo`；可一键克隆到本地并设为 `github_git` 默认目录。
- 提交前检查与保护：`commit_push` 先输出分支、状态与 `diff --stat`；可开启「禁止直接推送 main/master」保护，禁止强推。
- 完整 Git 工具集：status、add、commit、push、pull、commit_push、diff、log、branch、checkout、stash、fetch、tag、remote、undo_commit。
- PR / Issue 工具：`github_api` 支持仓库信息、PR 列表/详情/创建/评论、Issue 列表/详情/创建，owner/repo 默认取绑定仓库。
- 登录诊断：设置页显示账号、scope、授权时间，并提供一键「验证连接」。
- 代理工具：github_status、github_login、github_logout、github_repo、github_git、github_api。
- 令牌通过 Git 环境变量注入，不出现在命令行参数中。

## 环境要求

- DSH >= 0.3.0-rc.3（已在 0.3.0-rc.3 验证）
- Node.js：使用 DSH 自带运行时（依赖全局 fetch）
- Git 2.31+（支持 GIT_CONFIG_COUNT 环境变量）
- 可访问 github.com 与 api.github.com
- DSH Web GUI

## 安装

### 图形界面（推荐）

1. 打开 DSH 的「插件」页面，点击「添加插件」。
2. 粘贴 GitHub 仓库链接：

   ```text
   https://github.com/learn-py-c/dsh-github
   ```

3. 确认安装。DSH 会按 Git 仓库规格安装 bundle，并自动启用插件。
4. 重新加载 Web GUI 页面，使 Client 模块进入浏览器模块图。

GitHub 仓库链接会被 DSH 识别为 Git 安装源，无需先克隆到本地。

### 命令行

```bash
dsh plugin --profile web add github:learn-py-c/dsh-github
```

### 本地开发安装

开发时可以先克隆再添加本地目录：

```bash
git clone https://github.com/learn-py-c/dsh-github.git
cd dsh-github
```

然后在「插件」页面选择「添加本地目录」，选中仓库根目录（包含 `package.json` 的目录）。

## 使用

1. 打开 DSH 的「设置」，在左侧导航找到「GitHub 连接」。
2. 点击「连接 GitHub」。
3. 浏览器打开 GitHub 设备登录页（形如 https://github.com/login/device?user_code=XXXX-XXXX），DSH 按钮旁同时显示设备码。
4. 在 GitHub 页面登录并确认设备码。
5. 回到 DSH，账号区显示 `@用户名 · 断开连接`，表示登录已保存。
6. 在「仓库绑定」中点击「扫描 GitHub 仓库」选择在线仓库，或直接输入 `owner/repo`；点击「克隆到本地」可检出并绑定本地目录，也可手动填写本地路径；点击「保存」生效。需要时点击「验证连接」检查令牌。

之后可以让代理执行 Git 操作，例如：

- 把当前目录的改动提交并推送到 origin
- 查看当前仓库状态
- 拉取远端更新
- 查看最近 10 条提交、创建功能分支、暂存改动
- 列出当前仓库的 PR、创建 PR、给 Issue 添加评论

代理会调用 github_git 工具，使用已保存的令牌完成操作。

## 目录结构

```text
dsh-github/
├── package.json          # bundle 清单与 Client 注入声明
├── cordis.patch.yml      # DSH 插件行与可调配置
├── index.js              # Host：设备登录、凭据、Web 路由、Git 工具
├── client.js             # Client：设置页 UI 与状态轮询
├── icon.svg              # 插件图标
├── locale/en.json        # 英文元数据
├── locale/zh.json        # 中文元数据
└── docs/                 # 插件详情与预览图
```

## 工作原理

### 设备登录

插件使用 GitHub Devices Flow：

1. 向 https://github.com/login/device/code 请求 device_code、user_code 和 verification_uri。
2. 浏览器打开 verification_uri?user_code=...。
3. Host 按 GitHub 返回的 interval 轮询 https://github.com/login/oauth/access_token。
4. 拿到令牌后调用 https://api.github.com/user 获取账号信息。
5. 将授权记录写入 DSH 本地凭据库，键名 `dsh-github/oauth`（`<scope>/<id>` 两段均须为小写字母、数字或连字符，且与插件行 id `dsh-github` 对应）。

默认使用 GitHub CLI 的公开设备客户端 ID。这是公开客户端标识，不是用户凭据。如需改用自己的 OAuth App，可在 cordis.patch.yml 中覆盖 deviceClientId。

### 状态同步

Client 不通过斜杠命令查询状态，而是访问 DSH Web 服务的同源路由：

- GET /dsh-github/status：返回 connected、login、name、scope、obtainedAt、verified、repo、prefs、error
- GET /dsh-github/repos：调用 GitHub API 列出账号可访问的在线仓库
- POST /dsh-github/clone：克隆选中的 GitHub 仓库到本地并绑定
- POST /dsh-github/prefs：保存 repoPath、githubRepo、protectMain
- POST /dsh-github/verify：调用 GitHub API 验证令牌
- POST /dsh-github/login：开始设备登录，返回验证地址
- POST /dsh-github/logout：删除保存的授权

偏好保存在本地凭据记录 `dsh-github/prefs`，包含 `githubRepo`（owner/repo）、`repoPath`（本地目录）和 `protectMain`，重启后保持。

这样连接过程中的轮询不会写入会话日志，也不会在对话窗口显示任何命令记录。

### Git 操作

令牌通过以下 Git 环境变量注入：

- GIT_CONFIG_COUNT=1
- GIT_CONFIG_KEY_0=http.https://github.com/.extraHeader
- `GIT_CONFIG_VALUE_0=AUTHORIZATION: basic <base64(x-access-token:TOKEN)>`
- GIT_TERMINAL_PROMPT=0

令牌不会出现在命令行参数或工具参数中。

## 配置

cordis.patch.yml 中的可调项：

- scope：默认 repo，GitHub 授权范围
- deviceClientId：默认 GitHub CLI 公开客户端 ID
- expiresInMs：默认 900000（15 分钟），本地等待授权的最长时间
- protectMain：默认 true，是否禁止直接推送到 main/master（可在设置页覆盖）
- repoLimit：默认 100，列出 GitHub 仓库的最大数量

普通用户无需修改这些配置。

## 代理工具

- github_status：查看连接、scope 与绑定仓库的分支/状态
- github_login：开始登录并返回验证地址
- github_logout：清除已保存授权
- github_repo：查看绑定的 GitHub 仓库或列出账号在线仓库（action: current | scan）
- github_git：受保护的 Git 操作
- github_api：GitHub REST API（PR / Issue / 仓库信息）

github_git.action 可选值：status、add、commit、push、pull、commit_push、diff、log、branch、checkout、stash、fetch、tag、remote、undo_commit。参数包括 cwd、message、remote、branch、count、stashAction；未传 cwd 时使用设置页绑定的仓库。`commit` 与 `commit_push` 需要 `message`，`commit_push` 会附带提交前检查；`protectMain` 开启时禁止在 main/master 上 push。

github_api.resource 可选值：repo_info、pr_list、pr_view、pr_create、pr_comments、pr_comment_create、issue_list、issue_view、issue_create、user_info。参数包括 owner、repo、number、title、body、head、base、state、limit；owner/repo 默认来自设置页绑定的 `githubRepo`，其次从本地 origin 远端解析。

## 开发

修改源码后执行语法检查：

```bash
node --check index.js
node --check client.js
```

然后在 DSH 中对插件行执行一次 recompose（重新启用插件），Client 代码会进入浏览器模块图。本仓库是普通 JS bundle，没有构建步骤。

## 故障排查

- 点击后没有跳转：确认浏览器允许弹出窗口，并重新加载 DSH 页面。
- GitHub 页面提示代码无效：设备码通常 15 分钟内有效，重新点击连接即可生成新码。
- 代理执行 Git 失败：先确认「设置 → GitHub 连接」显示已连接，并检查仓库远端是否为 HTTPS GitHub 地址。
- 状态不更新：刷新 GUI 页面，确认 /dsh-github/status 返回 JSON。

## 许可证

MIT。详见 LICENSE。

# 插件变更记录

本文件记录 `dsh-plugin-ipsenav-browser` 对使用者可见的变化与升级要点。当前源码为待发布的 `0.14.0`；npm 最新公开发布版本为 `0.13.0`。

## 0.14.0 · 2027-01-01（待发布）

### DSH 兼容与安装

- `engines.dsh` 更新为 `^0.4.0-rc.1`，接受 DSH `0.4.0-rc.1` 与 `0.4.x`，不再接受 DSH `0.3.x`。仍要求 Node.js 22 或更高版本。
- 已在运行中的 DSH `0.4.0-rc.1` 实测：14 个工具重新注册，`ipsenav_state`、`ipsenav_act` 与 `ipsenav_extract` 驱动真实核心与浏览器成功；Host 配置 schema 与 Client 设置页槽位正常注册。
- 当前清单的依赖范围仍为 `ipsenav-browser-core@^0.24.0`；正式发布 `0.14.0` 前会把依赖范围与锁文件对齐到已发布的 `0.24.1`，让从 `0.13.0` 更新插件的用户一并取得共享 profile 主机。设置字段、状态目录与命名 Profile 位置不变，无需迁移。共享 profile 浏览器与状态注入需要核心 `0.24.1` 或更高版本；核心 `0.24.0` 下仍按旧的每 DSH 会话独立浏览器运行。仍使用 DSH `0.3.x` 的 profile 需先升级 DSH；尚未发布的 `0.14.0` 不能从 npm 安装，公开版 `0.13.0` 仍按其自身声明支持 DSH `0.3.x`。
- 原计划随 `0.13.1` 发布的并发运行时修复一并包含在本版本；`0.13.1` 没有发布。

### 共享 profile 与状态注入

- 命名 profile 的浏览器改由核心的 profile 主机持有。同一 Profile 根上的多个 DSH 会话链接同名 profile 时共享同一个浏览器、标签页、cookie 与登录态，不再按会话互斥，也不会因为另一个会话切换工作区或退出而停掉共享浏览器。
- 每个 DSH 会话以匿名 `clientId` 与短标签 `session-xxxxxx` 链接 profile；`session/disposed`、DSH 会话结束或插件重载只解除链接，浏览器保留到核心的空闲超时，默认 5 分钟，`IPSENAV_PROFILE_IDLE_MS` 可调。`ipsenav_session {action:"close"}` 显式关闭本会话链接，最后一个链接关闭时立即关闭浏览器并释放锁。
- 链接状态通过 `ipsenav:profile` 动态上下文注入系统提示：当前 profile、浏览器与页面状态、同 profile 的其他链接会话短标签、revision 与最近写入摘要。插件每 5 秒与每次工具调用后刷新；注入是最近一次快照，工具结果才是最终状态；未链接的会话不注入。
- 同一 profile 的工具调用由核心串行执行，`ipsenav_act` 支持 `expectRevision`，其他会话写入后旧 revision 被拒绝为 `STALE_REVISION`；旧 `ref` 在其他会话写入后失效，需要重新观察。`ipsenav_act`、`ipsenav_observe`、`ipsenav_state` 等结果顶层增加 `revision`。
- 扩展安装导致重开时重开共享浏览器并恢复主机记录的扩展，同一 profile 其他链接会话的页面需要重新导航。登录提交不再由插件先关闭会话：Chromium 直接写入运行中的共享浏览器，Firefox 由核心先关闭目标 profile 的浏览器再替换。

### 修复

- 修复多个 DSH 会话同时使用 Ipsenav 时互相停掉核心的问题。旧实现所有会话共用一份插件运行时，另一个工作区的调用会把 `IPSENAV_HOME` 切走并关闭原 serve，正在执行的工具因此收到 `[CLI_EXITED] ipsenav serve 已退出（code=-, signal=SIGTERM）`，后续调用也可能连续失败。
- 现在每个 DSH 会话拥有独立的核心进程与工作区；命名 profile 的浏览器由核心共享持有。同一会话切换工作区只重启自己的核心；DSH 发出 `session/disposed` 时只解除该会话的链接，其他会话继续使用同一浏览器。
- `PROFILE_BUSY` 的错误提示更新为共享语义：仅当浏览器由绕过 profile 主机的其他进程持有，或删除仍被链接的 profile 时出现；必要时调用 `ipsenav_session {action:"open", profile:"<另一个名字>"}` 换名。

### 升级须知

- 升级到 `0.14.0` 需要 DSH `^0.4.0-rc.1` 与 Node 22+；共享 profile 与状态注入需要核心 `0.24.1` 或更高版本，正式发布时插件会依赖 `ipsenav-browser-core@^0.24.1`。仍在使用 DSH 0.3.x 的 profile 需要先升级 DSH；升级后已安装的 `0.13.0` 会因 `engines.dsh` 不再匹配而停止加载，随后安装 `0.14.0` 即可恢复。无需迁移 Profile 或更改设置。
- 每个 DSH 会话在首次浏览器调用后链接到命名 profile；链接断开后核心保留浏览器到空闲超时。需要立即关闭共享浏览器或释放 profile 锁时，由最后一个链接会话调用 `ipsenav_session {action:"close"}`，或等待空闲超时。不要手动杀共享进程来“修复”单次退出。

## 0.13.0 · 2026-12-20

### DSH 兼容与安装

- `engines.dsh` 更新为 `^0.3.0-rc.3`，接受 DSH 0.3.x，包含 0.3.0 正式版；不再接受 DSH 0.2.x。仍要求 Node.js 22 或更高版本。
- 插件拆分为独立仓库 `42ans/dsh-plugin-ipsenav-browser`。核心目录只按设置页的「核心目录」、`IPSENAV_DSH_REPO`、随插件安装的 `ipsenav-browser-core` 顺序解析，不再查找同仓库的 core。
- 源码安装需要先执行 `npm ci` 安装插件依赖，再执行 `dsh plugin --profile <profile> add .`。npm 安装与 `.tgz` 安装继续自动解析核心依赖。
- 依赖范围更新为 `ipsenav-browser-core@^0.24.0`。插件 `0.13.0` 取得固定版本 Chromium、Firefox 后端、Linux 支持与新的状态布局。
- Firefox 后端与核心的 `node src/cli.js up --firefox` 当前只在 Linux x64 开放，Windows 与其他平台暂时禁用。其他平台选择 `system-firefox` 或 `firefox` 会直接报 `CONTAINER_ERROR`，不查找、不下载、不解压也不启动 Firefox，且不会回退 Chromium；即使安装系统 Firefox 或设置 `IPSENAV_FIREFOX`、`IPSENAV_GECKODRIVER` 也无法绕过。Windows 上此前测试启动 Firefox 留下的系统集成与 Mozilla 数据已清理。

### 工具与模型使用方式

- 新增第 14 个工具 `ipsenav_manual`。无参数调用返回章节目录，传 `section` 返回对应章节；完整说明书随包放在 `manual/ipsenav.md`，不需要启动浏览器或读取工作区。
- 新增系统提示节 `tool:ipsenav`，向每个会话说明浏览器工具的入口、适用任务与大致流程；工具描述的细节改为指向 `ipsenav_manual`。
- skill 名称从 `ipsenav-browser` 改为 `ipsenav`，正文缩为显式调用要求与手册读取入口。原来的完整操作手册移入 `manual/ipsenav.md`，并新增 Firefox 章节。
- 工具仍为 14 个：`ipsenav_manual`、`ipsenav_webfetch`、`ipsenav_search`、`ipsenav_script`、`ipsenav_state`、`ipsenav_devtools`、`ipsenav_observe`、`ipsenav_screenshot`、`ipsenav_record`、`ipsenav_act`、`ipsenav_extract`、`ipsenav_session`、`ipsenav_extension`、`ipsenav_login`。

### 状态、设置与工作区

- 每次浏览器工具调用把核心的 `IPSENAV_HOME` 设为当前 DSH 会话的工作区。核心状态位于 `<工作区>/.ipsenav/`，默认 Profile 位于 `<工作区>/.ipsenav/profiles/`；宿主环境中的 `IPSENAV_HOME` 不再覆盖该值。
- 工作区变化时，插件关闭旧的 serve、浏览器会话与未提交的登录窗口，再按新工作区重启核心。`ipsenav_manual` 不使用工作区，也不启动浏览器。
- 启用「预打开浏览器」后，首次工具调用确定会话工作区，再在后台打开浏览器会话；尚未确定工作区时不启动。设置保存会重建运行时并关闭旧浏览器会话，下一次工具调用按新设置启动。
- 默认 Profile 仍只选择名字，存储位置由环境变量 `IPSENAV_PROFILE_HOME`、`.ipsenav/config.json` 的 `profileHome` 和默认位置决定。修改配置或环境变量后需要重启插件运行时或核心。
- 工作区脚本扫描继续跳过运行时文件，并新增忽略 `.ipsenav/config.json`。参数模板新增 `{{param:plus}}`，把空格编码为 `+`，供 Bing 查询串使用。
- 支持由核心的环境变量 `IPSENAV_BROWSER_MODE` 或工作区 `.ipsenav/config.json` 的 `browser_mode` 选择后端。插件本身不修改该配置；启用 Firefox 时按核心规则运行，登录与扩展流程中的后端差异见插件手册与核心 README。

### 搜索与只读恢复

- `ipsenav_search` 的 `auto` 顺序改为 bing、中国搜索、brave、duckduckgo、ecosia、google；移除 yandex。查询参数改用 `URLSearchParams`，Bing 只带 `q`、不带 `count`，并以 `+` 编码空格。
- 搜索结果从页面 `textContent` 读取，导航后轮询最多 3 秒；失败过的引擎冷却 10 分钟，上次成功的引擎排在下一次首位；全部引擎都在冷却时仍按顺序重试。显式指定 `engine` 时只尝试该引擎。
- 全部引擎失败时，`SEARCH_UNAVAILABLE` 分别保留各引擎原因，不再统一显示“导航失败”。Brave 与 Ecosia 的解析器按公开页面结构编写，尚未在实际可用的结果页上端到端验证。
- 浏览器在步骤执行前断开并已自动恢复时，`ipsenav_search` 与 `ipsenav_webfetch` 的只读操作显式重试一次，成功结果带 `recovered:true`。连续第二次中断时停止并保留核心给出的原因；一般 `ipsenav_act` 仍不自动重放动作。

### 修复与发布

- 修复搜索把自动恢复误判为普通导航失败并丢失原因的问题。新增 `act-result.js` 区分步骤前恢复与步骤内失败，随 npm 包发布。
- 修复登录、扩展与工作区状态在 Firefox 下的说明与提示；登录窗口按所选后端分派，Firefox 使用 profile 克隆并保留原有数据。
- 修正 `ipsenav_login` 与扩展工具说明、登录提示、包描述与 locale，使登录流程明确区分 Chromium 只复制 cookie 与 Linux x64 Firefox 克隆目标 profile，并把 Firefox 支持范围统一标为 Linux x64。
- 随包文件新增 `act-result.js`、`search.js`、`manual.js`、`manual/ipsenav.md` 与 `skills/ipsenav/SKILL.md`。测试增加独立仓库清单、搜索、脚本、手册与 Linux 真核心联调用例；CI 运行 `npm ci`、`npm test`、`npm pack --dry-run`，并保留 Linux 真核心作业。

### 升级须知

- DSH profile 保存插件精确版本。更新命令为 `dsh plugin --profile <profile> add dsh-plugin-ipsenav-browser@0.13.0`；DSH 使用的 pnpm 带有供应链发布年龄策略，刚发布时 `@latest` 可能仍保留锁定的旧版本，直接指定版本可立即更新。仍使用 DSH 0.2.x 的 profile 需要先把 DSH 升级到 0.3.x。安装 `0.13.0` 会一并取得 `ipsenav-browser-core@0.24.0`。
- 0.12.0 的旧核心默认把状态放在旧核心包目录的 `.ipsenav/`，目录不可写时放在用户主目录的 `.ipsenav/`。0.13.0 把状态移到会话工作区的 `.ipsenav/`，不会自动迁移命名 Profile。
- 需要保留旧登录态时，在更新前复制旧 `profiles/<名字>/` 目录到 `<工作区>/.ipsenav/profiles/<名字>/`，或在新的 `<工作区>/.ipsenav/config.json` 中用 `profileHome` 指向旧 Profile 根。旧版默认位置见 README 的升级说明。
- 插件设置字段名保持不变，已有设置继续生效。固定版本 Chromium 缓存可以重新下载；需要迁移的是保存登录态、Cookie 与扩展数据的命名 Profile。
- 更新完成后重启 DSH 或重载插件，运行一次浏览器工具并核对路由到的新工作区状态。旧 skill 名称 `ipsenav-browser` 由 `ipsenav` 替代，旧名称不再注册。Firefox 后端当前只在 Linux x64 可用，Windows 与其他平台继续使用 Chromium 模式。

![42ANS Workshop](assets/brand/logo-horizontal-small.svg)

# Ipsenav 浏览器 DSH 插件

`dsh-plugin-ipsenav-browser` 是 Ipsenav 的 DeepSeek Harness 适配层。它注册 14 个 `ipsenav_*` 工具，由模型通过核心的 `node src/cli.js serve` 驱动真实 Chromium 或 Firefox 后端；Firefox 当前只在 Linux x64 可用。其中 `ipsenav_manual` 按章节返回面向模型的操作手册；另有一份 `ipsenav` skill，用于显式要求本次任务使用浏览器。

插件不含 CDP、输入、截图或 profile 实现，依赖独立仓库发布的 [`ipsenav-browser-core`](https://github.com/42ans/Ipsenav-browser)。核心也可以脱离插件，直接通过 CLI 或 stdio JSON-RPC 使用。

> npm 最新版为 `0.13.0`，已于 2026-12-20 发布。当前源码为待发布的 `0.14.0`，适配 DSH `0.4.0-rc.1`，并包含多个 DSH 会话共享同一 profile 浏览器、链接状态注入与运行时隔离；下文的 `0.13.0` 安装与更新命令对应当前公开发布。

## 为什么选择 Ipsenav 浏览器

有些网站的内容要点击、滚动、填表或登录后才出现，也可能经过人机验证。Ipsenav 浏览器通过真实 Chromium 打开页面、执行这些操作并返回可核对的结果，包括页面文本、截图、录屏以及控制台与网络错误计数。它适用于网站前端开发、验收、自动化测试，以及需要登录或交互才能完成的网页任务。

默认后端是 Chromium；在 Linux x64 上需要验证 Firefox 页面行为或使用 Firefox 原生扩展时，可以通过 `browser_mode` 切换后端，其他平台暂时只能使用 Chromium。一次工具调用可以串联多个步骤并带断言；系统提示只注入入口和大致用法，完整说明书由模型按任务调用 `ipsenav_manual` 读取。

## 安装

从 npm 安装到指定 DSH profile：

```sh
dsh plugin --profile <profile> add dsh-plugin-ipsenav-browser
```

从本地源码安装：

```sh
npm ci
dsh plugin --profile <profile> add .
```

- 当前待发布源码 `0.14.0` 要求 Node 22+，`engines.dsh` 为 `^0.4.0-rc.1`，范围覆盖 DSH `0.4.0-rc.1` 与 `0.4.x`、不含 `0.3.x` 和 `0.5`；版本不符时 DSH 会拒绝安装或激活。npm 当前公开版 `0.13.0` 要求 DSH `^0.3.0-rc.3`。
- 从 npm 安装会解析 `dependencies`，一并安装 `ipsenav-browser-core`。目录安装是 `link:`，不会代装依赖，因此源码安装需要先运行 `npm ci`。
- 安装插件不会下载浏览器运行时。固定版本 Chromium 由所用核心目录里的 `node src/cli.js up` 下载，约 210 MB。固定版本 Firefox 与 geckodriver 只在 Linux x64 由 `node src/cli.js up --firefox` 下载并解包；Windows 与其他平台暂时禁用 Firefox，选择 Firefox 模式或执行 `up --firefox` 会直接报错，不查找、不下载、不解包也不启动 Firefox。没有固定版本时可回退到系统 Chrome，Windows 上也可用 Edge。离线安装命令为 `node src/cli.js up --from <zip>`，登记系统浏览器用 `node src/cli.js up --system`。
- 核心支持 Windows 10/11 与 Linux x64；其中 Firefox 后端与 `up --firefox` 当前只允许在 Linux x64 使用。Linux 需要 Chromium 的系统运行库、字体和用于隔离显示的 Xvfb；安装条件见核心包的 README，核心的 `doctor` 会检查缺少的运行库。Linux 的 OCR 通过 `IPSENAV_OCR_CMD` 接入，凭据库使用系统 Secret Service。

### 升级

DSH profile 在 `package.json` 中记录插件的精确版本，普通依赖更新不会自动换到新版本。`0.13.0` 已发布；已安装的 profile 使用 `add` 指定新版本，再按 DSH 的提示重载插件或重启 DSH。DSH 使用的 pnpm 带有供应链发布年龄策略，刚发布的新版本用 `@latest` 可能仍保留锁定的旧版本；需要立即更新时直接指定版本：

```sh
dsh plugin --profile <profile> add dsh-plugin-ipsenav-browser@0.13.0
```

插件 0.13.0 要求 DSH `^0.3.0-rc.3`。仍在使用 DSH 0.2.x 的 profile 需要把 DSH 升级到 0.3.x 后再安装本版本。安装 `0.13.0` 会一并取得 `ipsenav-browser-core@^0.24.0`，不需要单独更新核心；独立使用核心包时用 `npm install -g ipsenav-browser-core@latest` 更新。插件设置字段名保持不变，已有设置继续生效。

当前待发布源码 `0.14.0` 要求 DSH `^0.4.0-rc.1` 与 Node 22+；仍在使用 DSH 0.3.x 的 profile 需要先升级 DSH。升级 DSH 后已安装的插件 `0.13.0` 会因 `engines.dsh` 不再匹配而停止加载，随后安装 `0.14.0` 即可恢复；设置、状态目录与命名 Profile 位置不变，不需要迁移。当前清单仍依赖 `ipsenav-browser-core@^0.24.0`，核心 `0.24.0` 下插件按旧的每 DSH 会话独立浏览器运行；正式发布前会把依赖范围与锁文件对齐到已发布的 `0.24.1`，使从 `0.13.0` 更新插件的用户一并取得共享 profile 主机。核心 `0.24.1` 尚未发布，发布顺序仍是核心先行。`0.14.0` 发布后使用精确版本更新：

```sh
dsh plugin --profile <profile> add dsh-plugin-ipsenav-browser@0.14.0
```

0.12.0 与 0.13.0 的状态位置不同，升级不会自动迁移命名 Profile：

- 0.12.0 的旧核心默认把状态放在旧核心包目录的 `.ipsenav/`，目录不可写时放在用户主目录的 `.ipsenav/`。`0.13.0` 在每次浏览器工具调用时把会话工作区设为核心主目录，状态位于 `<工作区>/.ipsenav/`，Profile 默认位于 `<工作区>/.ipsenav/profiles/`。
- 需要保留旧登录态时，在更新前备份命名 Profile。旧版默认位置是 DSH profile 下 `node_modules/ipsenav-browser-core/.ipsenav/profiles/<名字>/`；曾设置 `IPSENAV_HOME` 的旧安装位于该变量直接指向的目录下的 `profiles/<名字>/`。把需要保留的 `<名字>/` 目录复制到 `<工作区>/.ipsenav/profiles/<名字>/`，或在新的 `<工作区>/.ipsenav/config.json` 中用 `profileHome` 指向旧 Profile 根。
- 固定版本 Chromium 缓存可以重新下载；只有需要保留登录态、Cookie 与扩展数据的命名 Profile 需要迁移。Firefox 支持从 0.13.0 开始，当前只在 Linux x64 可用；旧版本没有 Firefox Profile。

## 模型的使用方式

插件的系统提示节 `tool:ipsenav` 告知模型有 `ipsenav_*` 浏览器工具、适用任务和大致流程：先用 `ipsenav_webfetch` 或 `ipsenav_observe` 取得节点与 `ref`，用 `ipsenav_act` 操作，用 `ipsenav_extract` 读取，用断言或 `ipsenav_devtools` 核对。适用任务包括网站前端开发、验收与全量测试，可能触发人机验证、需要登录或交互的网站，提交表单、下载文件等改变站点状态的操作，内置网页工具返回 403、429、验证码、登录页、空壳或截断内容，以及需要截图、录屏、检查控制台或网络失败时。

同一系统提示节告知模型可以调用 `ipsenav_manual` 查询说明书。模型不带参数调用时只得到章节目录，再按任务读取 `storage`、`focus`、`errors` 等具体章节；工具描述只保留路由信息。手册包含检索优先的观察、填表与键盘、脚本格式、错误恢复、登录边界，以及工作区、配置与 profile 的存储规则。已链接的会话还会收到分段注入的 `ipsenav:profile` 上下文：当前 profile、浏览器与页面状态、同一 profile 的其他链接会话短标签、revision 与最近写入摘要；注入只是最近一次刷新的快照，工具结果才是最终状态。

用户显式调用 `ipsenav` skill 时，技能要求本次任务使用 Ipsenav 浏览器工具，不以内置网页工具或其他自动化替代，并引导模型先读取手册。skill 本身不再复制完整手册。

## 工具

| 工具 | 作用 |
|---|---|
| `ipsenav_manual` | 返回手册目录，或按 `section` 读取指定章节；不启动浏览器 |
| `ipsenav_webfetch` | 打开网页，只返回 `focus` 命中的节点 |
| `ipsenav_search` | 在真实浏览器中搜索，返回 title、url 与 snippet |
| `ipsenav_script` | 列出、运行、保存、查看或删除工作区 `.ipsenav/` 里的脚本 |
| `ipsenav_state` | 返回 URL、标签、加载状态、对话框、下载与错误计数 |
| `ipsenav_devtools` | 查看页面 console、未捕获异常、浏览器级 CSP 与被拦请求日志、失败网络；`clear` 清零 |
| `ipsenav_observe` | 提供 `outline`、`compact`、`focus`、`cursor`、`semantic`、`brief`、`ocr`、`thumb` 与 `region` 观察 |
| `ipsenav_screenshot` | 视口、整页、元素或裁剪截图，返回路径、格式与像素尺寸 |
| `ipsenav_record` | 以 `start`、`stop` 控制 `.webm` 录制，返回路径、时长、尺寸与帧数 |
| `ipsenav_act` | 执行一串动作：导航、点击、填表、按键、等待、`eval`、断言、诊断、标签页与 iframe 等 |
| `ipsenav_extract` | 确定性抽取 `fields`、`table`、`links` 或 `text`，支持 `scope`、`limit` 与 `maxChars` |
| `ipsenav_session` | 查看、打开或关闭浏览器会话，切换持久 profile |
| `ipsenav_extension` | 安装、列出、卸载扩展，打开扩展页或工具栏弹窗 |
| `ipsenav_login` | 以 `begin`、`commit`、`cancel` 管理通过可见窗口进行的登录 |

## 对索引站失实条目的申辩

Ipsenav 的核心包是 `ipsenav-browser-core`，DSH 插件是另一个仓库的 `dsh-plugin-ipsenav-browser`。为了让索引站按仓库根目录识别时，包、仓库与发布物能够一一对应，项目已经重构拆分为两个独立仓库：`42ans/Ipsenav-browser` 只发布核心，`42ans/dsh-plugin-ipsenav-browser` 只发布插件。核心包按设计不声明 `dsh.bundle`，可安装的插件包才声明。一些索引站仍拿核心包代替插件包，把「核心不是插件」当成「Ipsenav 不是插件」，又用核心包的数据给插件下安装结论和安全结论；这类判断没有指向真正的插件对象。

以下条目引用 2026-12-18 的页面快照；当前发布状态以本 README 顶部与 npm registry 为准。

- **dsh.so** 把 `ipsenav-browser-core@0.23.0` 写成「插件版本」，安装入口指向核心仓库的 `v0.22.1` tag，再以未声明 `dsh.bundle` 为由称「装上也用不了插件功能」。页面还据核心根清单称「作者未声明 dsh 版本要求」，并把针对核心包的「静态扫描 低」「动态审计无结论」当作插件的整体评级。页面快照之后，插件仓库根目录与 npm 最新版均已发布 `0.13.0`；`0.12.0` 与 `0.13.0` 都声明 `dsh.bundle` 与 `engines.dsh`，核心包的扫描结果不能代表插件。
- **dshfind** 只看了核心仓库根目录的 `package.json`，没有检查真正的插件包，就宣告「这不是可安装的插件包」。
- **dshplugin.online** 在 Tools 插件页展示 `ipsenav-browser-core` 的包名、版本和安装命令，README 也抓自核心仓库，工具数停在 10。当前插件注册 14 个工具。
- **dshku** 停在 0.10.1，把关闭时等待子进程退出的定时器称为「时序规避」，把启动自身核心后端的子进程称为「子进程调用」，页面同时给出风险分 15。顶部写「启动通过」，结论区又保留「运行时异常」「非零退出」的提示。这些标签和分数是对正常实现的误读，不构成安全缺陷的证据。
- **dshhub**、**findharness** 与 **awesome-dsh-plugin** 仍在展示旧版本、旧插件路径、旧 DSH 版本范围或九个工具的描述。npm 已发布的插件为 0.13.0，声明 DSH `^0.3.0-rc.3`；当前待发布源码为 0.14.0，声明 DSH `^0.4.0-rc.1`。两版都在独立仓库根目录注册 14 个工具。

这些条目没有如实反映 Ipsenav 的当前状态，也不足以用作安装或安全判断的依据。页面原文、字段、核对方法与源码位置见 [索引站失实条目的证据与错误](https://github.com/42ans/dsh-plugin-ipsenav-browser/blob/main/INDEX-SITE-EVIDENCE.md)。

## 操作细节

### 工作区、配置与 Profile

每个 DSH 会话有独立的核心进程与工作区链接。每次浏览器工具调用开始前，插件把传给该会话核心的 `IPSENAV_HOME` 设为当前 DSH 会话的工作区目录；宿主自己的 `IPSENAV_HOME` 不会覆盖这个值。核心据此把状态放在 `<工作区>/.ipsenav/`：首次使用即创建 `config.json`，默认 `profileHome` 是 `<工作区>/.ipsenav/profiles`。`ipsenav_manual` 只读随包手册，不使用工作区或浏览器状态。

Profile 根按 `IPSENAV_PROFILE_HOME` 环境变量、`config.json` 的 `profileHome`、默认 `<工作区>/.ipsenav/profiles` 的顺序确定。环境变量由启动插件的宿主进程提供，传给核心后优先级最高；config 中的相对路径按生效主目录解析。设置页的默认 Profile 与 `ipsenav_session` 只选名字，不改存储根。主目录的 `.ipsenav` 不可读写时，核心依次退化到包根与系统临时目录下的 `.ipsenav`；`ipsenav doctor` 会显示实际位置。完整规则见[核心 README](https://github.com/42ans/Ipsenav-browser#主目录配置与-profile)。

同一 DSH 会话内工作区变化时，插件只关闭该会话旧的 serve 与未提交的登录窗口，再按新工作区启动；命名 profile 的浏览器由核心的 profile 主机持有，链接断开不会影响其他会话。DSH 释放会话时，插件解除该会话的链接并释放自己的 serve，浏览器留到空闲超时后关闭，默认 5 分钟，可用 `IPSENAV_PROFILE_IDLE_MS` 调整，或由其他链接会话继续使用。同一 Profile 根上的多个 DSH 会话链接同名 profile 时共享同一个浏览器、标签页、cookie 与登录态；不同工作区的默认 Profile 根不同，需要共享时把 `profileHome` 或 `IPSENAV_PROFILE_HOME` 指向同一目录。工具调用由主机按到达顺序串行执行，结果带 `revision`，`ipsenav_act` 可传 `expectRevision` 检测其他会话的改动；其他会话写入后旧 `ref` 失效。更改 `config.json` 或环境变量后，需要让对应插件运行时或核心重启才会重新读取。profile 文件不会随配置自动迁移。

浏览器后端由 `.ipsenav/config.json` 的 `browser_mode` 或宿主环境变量 `IPSENAV_BROWSER_MODE` 选择，环境变量优先。取值为 `system-chrome`、`chromium`、`system-firefox` 与 `firefox`；未设置时沿用核心既有自动顺序。Linux x64 上，`system-chrome` 与 `system-firefox` 在系统浏览器不可用时分别回退到固定版本 Chromium 与固定版本 Firefox，`chromium` 与 `firefox` 不回退；固定版本 Firefox 由核心的 `ipsenav up --firefox` 下载并解包官方归档与 geckodriver，解包动作不改变模式。Windows、macOS 与 Linux arm64 的 `system-firefox` 与 `firefox` 会直接报 `CONTAINER_ERROR`，不查找、不下载、不解压也不启动 Firefox，且不会回退 Chromium；即使系统装有 Firefox 或设置 `IPSENAV_FIREFOX`、`IPSENAV_GECKODRIVER` 也无法绕过。配置示例与完整规则见核心 README 的“浏览器模式”一节和插件手册的 `storage` 章节。

### 搜索与回退

`ipsenav_search` 的 `engine:"auto"` 按 bing、中国搜索、brave、duckduckgo、ecosia、google 的顺序尝试；失败过的引擎 10 分钟内先跳过，全部都在冷却时仍按原顺序重试，上次成功的引擎排在下一次首位。某些搜索引擎可能无法在网络受限的国家或地区使用；指定 `engine` 时只尝试该引擎。

Bing 查询使用 `+` 分隔空格，结果从页面 `textContent` 读取，`limit` 只是上限，默认一页约 10 条。浏览器在导航前断开并由核心恢复时，`ipsenav_search` 与 `ipsenav_webfetch` 的只读导航会显式重试一次，结果带 `recovered:true`。

### 断言与诊断

`ipsenav_act {op:"assert"}` 支持 `text`、`absent`、`selector`、`count`、`url`、`urlRegex`、`title`、`expression`，以及 `consoleErrors`、`pageErrors`、`cspViolations`、`networkFailures` 计数上限。条件不成立时返回 `ASSERTION_FAILED`，`checks` 带逐条 expected 与 actual。

`ipsenav_devtools` 的 `console` 含页面 JS 的 console 与未捕获异常；`logs` 是浏览器级日志，CSP 违规、被拦请求与弃用警告只出现在这里。验证「操作期间 0 控制台错误、0 CSP 违规」的流程是先用 `{op:"devtools",action:"clear"}` 清零，操作后用 `{op:"assert",consoleErrors:0,cspViolations:0}` 检查。

### 工作区脚本

工作区根目录下的 `.ipsenav/` 保存可复用流程，`.Ipsenav` 也识别；扫描往下最多两层，跳过运行态目录与点开头的目录。文件格式为 `{description, params, steps, extract?}`，`steps` 与 `ipsenav_act` 的原语相同，`extract` 在全部步骤成功后执行。参数引用 `{{q}}` 原样替换，`{{q:enc}}` 做 URL 编码，`{{q:plus}}` 将空格编码为 `+`。保存时校验 op 名、参数引用、名字与体积；步骤可带 `assert` 与 `devtools`。

脚本获得与 `ipsenav_act` 相同的权限，包括 `eval`、上传与打开标签页。仓库来源不明的脚本需要先查看内容。

### 截图与录屏

媒体文件默认写入 `<临时目录>/ipsenav-dsh/`，可用 `IPSENAV_DSH_MEDIA_DIR` 更改，或在调用时传 `path`。超长整页会被截断，结果在 `clamped` 中说明。录屏的编码器运行在同一会话的离屏窗口里，不新增标签、不抢焦点；录屏期间会话不能关闭。`.webm` 带正确时长与可拖动定位。

### 登录

登录只在用户明确要求时进行。`ipsenav_login {action:"begin"}` 打开一个可见的临时窗口（Chromium 使用无痕上下文；Linux x64 上的 Firefox 后端克隆目标 Firefox profile 到临时目录），用户在窗口中自行登录。Chromium 的 `commit` 读取窗口 cookie 写进持久 profile；目标 profile 的共享浏览器正在运行时直接把 cookie 写入该实例，其他链接会话保留页面。Firefox 的 `commit` 先关闭目标 profile 正在运行的浏览器，再用克隆替换目标，保留目标已有数据、持久 Cookie 与 Partitioned 分区属性，取消则丢弃克隆；同一 profile 的其他会话会丢失当前页面。session cookie 导入后改为 30 天后过期；Firefox 下非 Secure 的 session Cookie 会转换，Secure 的 session Cookie 因 BiDi 不暴露分区位而跳过并计入 `skippedSecureSession`，不降级成非分区 cookie；仅剩 Secure session Cookie 时 `commit` 报错并保留窗口。Firefox 克隆路径保留目标已有 Cookie，`replace` 不适用。整个过程不读取、不保存用户名和密码；Chromium 不复制 localStorage/IndexedDB，Firefox 克隆则原样保留 profile 数据。Linux 运行环境没有当前用户的图形显示时不能打开登录窗口，应改用核心的 cookie 导入；正常浏览仍可使用私有 Xvfb 或无头模式。

### 扩展

`ipsenav_extension` 的来源包括解压目录、`.zip`、`.crx` 与 32 位 Web Store ID，这套流程面向 Chromium。任意 `http(s)` URL 需要显式 `allowUntrusted:true`。第一次安装会重开该 profile 的共享浏览器以启用运行时扩展能力，cookie 与 profile 保留，同一 profile 所有链接会话已打开的页面都需要重新导航；核心会恢复主机记录的已安装扩展；之后的安装与卸载不重启。已打开的页面需要刷新才会运行 content script。插件进程或 profile 主机重启后，仅由插件运行时记住的扩展清单不保留。扩展页可以作为标签页打开，`popup` 打开真正的工具栏弹窗并切换过去；弹窗失去焦点即关闭。Linux x64 上的 Firefox 后端不能直接安装 Chrome CRX 或 Web Store ID；其原生 WebExtension 通过核心 `extensions.install` 使用本地已签名 XPI 或未打包目录，不套用插件的 `chrome-extension://` 扩展页流程。需要此工具管理扩展时改用 Chromium 后端。

## 设置

设置页位于 **Plugins → Ipsenav 浏览器 → 配置**。保存会立即重建插件运行时，并解除各会话的链接；处于空闲且没有其他链接的 profile 浏览器会按核心空闲策略关闭；离开页面时未保存的草稿会被丢弃。

| 设置 | 说明 |
|---|---|
| 核心目录 | 覆盖核心解析顺序的第一项。留空时依次取 `IPSENAV_DSH_REPO`、随插件安装的 `ipsenav-browser-core`；填写后以该值作为核心目录 |
| 默认 Profile | 只选 profile 名字，不改存储位置；留空时取 `IPSENAV_DSH_PROFILE` 或 `work` |
| 截图与录屏目录 | 留空时取 `IPSENAV_DSH_MEDIA_DIR` 或系统临时目录下的 `ipsenav-dsh` |
| 动作超时 | 10–600 秒，默认 180 |
| 首次调用后预打开浏览器 | 默认关闭；开启后等第一次工具调用确定会话工作区，再在后台打开会话 |

## 已知限制

- 每个 DSH 会话同一时刻维护一个链接，不同 DSH 会话可并行走不同工作区。同一 Profile 根上的同名 profile 由核心的 profile 主机持有唯一浏览器，多个会话链接后共享标签页、cookie 与登录态；调用按到达顺序串行执行，同一 profile 上 `ipsenav_act` 的整批步骤不会被其他会话插入，其他 profile 的浏览器继续并行。扩展安装或 `ipsenav_session` 切换 profile 导致浏览器重开时，同一 profile 的其他链接会话也会丢失页面，需要重新导航。`PROFILE_BUSY` 只在浏览器由绕过主机的其他进程持有，或删除仍被链接的 profile 时出现；可调用 `ipsenav_session {action:"open", profile:"<另一个名字>"}` 换名。
- 浏览器崩溃或被杀导致的 `SESSION_LOST` 不会自动重放动作。先通过 `ipsenav_session {action:"status"}` 确认状态，再决定是否重发。活动标签被外部关掉时返回 `TARGET_GONE` 并尝试切到其他标签。
- Firefox 后端当前只在 Linux x64 可用，Windows 与其他平台选择 Firefox 模式会报错，不下载也不启动。Linux x64 上的 Firefox 后端支持主要浏览与自动化路径、原子双击、内置登录窗口与 Cookie 往返，以及在打开会话后经核心安装本地 Firefox WebExtension。触摸需要宿主设置 `IPSENAV_FIREFOX_TOUCH=1` 后重开插件运行时，且触点固定为 5；不能在会话中动态切换。仍不支持显式输入法组合、可信 HTML5 拖放、Chrome CRX 与 Web Store 扩展、`navigator.webdriver=false`；封闭 shadow root 不能枚举，跨源 iframe 应切换到子 frame 后操作。替代方案与分档见核心 README 的 Firefox 后端一节。
- 跨域 iframe，即 OOPIF，可能不在 `frame.list` 中，顶层观察也看不到其中的控件。此时通过视口截图测量坐标，再用 `ipsenav_act {op:"click",point:[x,y]}`；布局变化会使坐标失效。
- 浏览器级快捷键、原生右键菜单、地址栏与 side panel 真面板不在可操作范围。扩展工具栏弹窗一次只有一个，关闭后旧 target id 失效。
- `ipsenav` skill 的正文在插件启动时读取，修改后需要重载插件或重启 DSH。`ipsenav_manual` 每次调用读取随包 `manual/ipsenav.md`；手册文件缺失时只有该工具报 `MANUAL_UNAVAILABLE`，不影响浏览器工具。
- 浏览器仿真减少部分可观测差异，不保证通过人机验证、不被识别或保持匿名。

## 安全声明

插件以当前用户身份在 DSH 中运行，能启动核心进程、驱动 Chromium（以及 Linux x64 上的 Firefox）、安装扩展、保存登录态，也能让模型读写网页、上传调用方指定的本机文件并把截图和录屏写入本地。它不是沙箱。工具返回的页面文本、截图和脚本输出会进入 DSH 会话，并交给该会话使用的模型服务。

- 设置页的「核心目录」是当作可执行代码来源使用的，插件会启动其中的 `src/cli.js serve`，并由核心按需唤起 `src/cli.js host` 的 profile 主机。该目录只能指向可信的 `ipsenav-browser-core` 副本；profile 主机通过当前用户的本机 IPC 端点接受同主机的其他客户端链接。
- Profile 跨会话保存 cookie、localStorage、IndexedDB 和扩展数据，登录后的 profile 可以直接访问已登录站点。工作区被同步、提交、打包或共享时，其中的登录态可能一起泄漏；`IPSENAV_PROFILE_HOME` 或 `profileHome` 可把 profile 放到受控位置，运行态目录应排除在版本控制之外。
- 页面脚本、工作区 `.ipsenav/` 脚本和安装的扩展都可能是第三方代码。扩展拥有对应 Chromium 或 Firefox 授予的权限；`allowUntrusted` 接受任意 HTTP 与 HTTPS 来源。`ipsenav_act` 的 `upload` 会读取调用方指定的本机文件并送入页面，下载与媒体工具会把结果写入本地。
- 插件没有额外的遥测或统计上报。浏览器访问的站点、核心下载 Chromium、在 Linux x64 下载 Firefox 与 geckodriver、按 Web Store ID 查询扩展的请求，以及配置模型后的页面摘要，分别发往对应的站点或模型服务。
- 索引站的摘要和自动评分不是安全审计。当前没有第三方安全审计，插件按原样提供，不附带担保。GPL-3.0-or-later 是许可证，不是安全承诺。

## 开发与发布

```sh
npm ci
npm test
npm pack --dry-run
```

`market/` 是本仓库自己的 DSH 插件索引。CI 在每次 push 与 pull request 时运行测试和打包清单。核心包先发布，随后更新本仓库的依赖范围与锁文件，再发布插件并刷新 `market/index.json`。版本与用户可见变化见[插件变更记录](https://github.com/42ans/dsh-plugin-ipsenav-browser/blob/main/CHANGELOG.md)。

## 许可证

Ipsenav 以 **GNU GPL v3 或更高版本**发布，SPDX 标识为 `GPL-3.0-or-later`，完整文本见 [LICENSE](LICENSE)。允许按 GPLv3 或任何更高版本再分发分支。

Copyright (C) 2026 42ANS WORKSHOP

本程序是自由软件：允许按自由软件基金会发布的 GNU 通用公共许可证条款再分发和/或修改它，条款为第 3 版或任何更高版本。本程序按「原样」分发，不附带任何担保；详见 [LICENSE](LICENSE)。

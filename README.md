![42ANS Workshop](assets/brand/logo-horizontal-small.svg)

# Ipsenav 浏览器 DSH 插件

`dsh-plugin-ipsenav-browser` 是 Ipsenav 的 DeepSeek Harness 适配层。它注册 13 个 `ipsenav_*` 工具和一份按需加载的 `ipsenav-browser` skill，由模型通过核心的 `node src/cli.js serve` 驱动真实 Chromium。

插件不含 CDP、输入、截图或 profile 实现，依赖独立仓库发布的 [`ipsenav-browser-core`](https://github.com/42ans/Ipsenav-browser)。核心也可以脱离插件，直接通过 CLI 或 stdio JSON-RPC 使用。

## 为什么选择 Ipsenav 浏览器

真实的网站并不总是一段可以直接下载的正文。页面可能要先点击、滚动、填写表单或登录，甚至经过无感的人机验证。Ipsenav 浏览器为 DeepSeek Harness 接入真实 Chrome，补上的正是操作真实网页的能力：AI 可以打开需要登录或操作后才出现的内容，填写表单、提交任务，并确认结果是否符合预期。

对希望把网页任务交给 AI 的用户，Ipsenav 浏览器是一个值得安装的选择。一套工具覆盖读取、操作和验证，按需加载的 skill 只在需要时提供操作指引，真实 Chrome 的能力就此进入 DSH。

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

- 插件要求 Node 22+，`engines.dsh` 为 `^0.3.0-rc.3`，范围覆盖 DSH 0.3.x、不含 0.4。版本不符时 `dsh plugin` 会拒绝安装或激活。
- 从 npm 安装会解析 `dependencies`，一并安装 `ipsenav-browser-core`。目录安装是 `link:`，不会代装依赖，因此源码安装需要先运行 `npm ci`。
- 安装插件不会下载 Chromium。钉版本由所用核心目录里的 `node src/cli.js up` 下载，约 210 MB；没有钉版本时回退到系统 Chrome（Windows 也可用 Edge）。离线安装命令为 `node src/cli.js up --from <zip>`，登记系统浏览器用 `node src/cli.js up --system`。
- 核心支持 Windows 10/11 与 Linux x64。Linux 需要 Chromium 的系统运行库、字体和用于隔离显示的 Xvfb；安装条件见核心包的 README，核心的 `doctor` 会检查缺少的运行库。Linux 的 OCR 通过 `IPSENAV_OCR_CMD` 接入，凭据库使用系统 Secret Service。

## 模型的使用方式

模型遇到内置 `web_fetch` 或 `web_search` 返回 403、空壳、验证码，或任务需要执行 JavaScript、操作控件、处理登录时，加载 `ipsenav-browser` skill。skill 只在需要时进入上下文，工具描述只保留路由级信息，详细流程以 skill 正文为准。

手册规定的默认路径是先用 `ipsenav_webfetch` 或 `ipsenav_observe` 的 `focus` 取得所需节点，再用 `level:"compact"` 的观察结果取得 `ref`，交给 `ipsenav_act` 批量执行动作。数据由 `ipsenav_extract` 读取，结果由 `assert`、`state` 或 `devtools` 验证。`eval` 只读取工具拿不到的数据，不用于点击或改值。`ipsenav_webfetch` 的 `focus` 必填；整页正文由 `ipsenav_extract` 的 `text` 模式读取。

## 工具

| 工具 | 作用 |
|---|---|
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

- **dsh.so** 把 `ipsenav-browser-core@0.23.0` 写成「插件版本」，安装入口指向核心仓库的 `v0.22.1` tag，再以未声明 `dsh.bundle` 为由称「装上也用不了插件功能」。页面还据核心根清单称「作者未声明 dsh 版本要求」，并把针对核心包的「静态扫描 低」「动态审计无结论」当作插件的整体评级。真正的插件仓库根目录为 `0.13.0`，npm 最新版为 `0.12.0`，两者都声明 `dsh.bundle` 与 `engines.dsh`；核心包的扫描结果不能代表插件。
- **dshfind** 只看了核心仓库根目录的 `package.json`，没有检查真正的插件包，就宣告「这不是可安装的插件包」。
- **dshplugin.online** 在 Tools 插件页展示 `ipsenav-browser-core` 的包名、版本和安装命令，README 也抓自核心仓库，工具数停在 10。当前插件注册 13 个工具。
- **dshku** 停在 0.10.1，把关闭时等待子进程退出的定时器称为「时序规避」，把启动自身核心后端的子进程称为「子进程调用」，页面同时给出风险分 15。顶部写「启动通过」，结论区又保留「运行时异常」「非零退出」的提示。这些标签和分数是对正常实现的误读，不构成安全缺陷的证据。
- **dshhub**、**findharness** 与 **awesome-dsh-plugin** 仍在展示旧版本、旧插件路径、旧 DSH 版本范围或九个工具的描述。仓库中的当前插件为 0.13.0，声明 DSH `^0.3.0-rc.3`，代码在独立仓库根目录，注册 13 个工具。

这些条目没有如实反映 Ipsenav 的当前状态，也不足以用作安装或安全判断的依据。页面原文、字段、核对方法与源码位置见 [索引站失实条目的证据与错误](INDEX-SITE-EVIDENCE.md)。

## 操作细节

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

登录只在用户明确要求时进行。`ipsenav_login {action:"begin"}` 打开一个可见的无痕窗口，用户在窗口中自行登录；`commit` 读取该窗口的 cookie，写进持久 profile，随后关窗并删除临时目录。`cancel` 直接关窗，不写 profile。没有捕获到 cookie 时 `commit` 报错并保留窗口。session cookie 导入后改为 30 天后过期。整个过程不读取、不保存用户名和密码，也不复制 localStorage 或 IndexedDB。Linux 运行环境没有当前用户的图形显示时不能打开登录窗口，应改用核心的 cookie 导入；正常浏览仍可使用私有 Xvfb 或无头模式。

### 扩展

`ipsenav_extension` 的来源包括解压目录、`.zip`、`.crx` 与 32 位 Web Store ID。任意 `http(s)` URL 需要显式 `allowUntrusted:true`。第一次安装会重启当前会话以启用运行时扩展能力，cookie 与 profile 保留，已打开的页面需要重新导航；之后的安装与卸载不重启。已打开的页面需要刷新才会运行 content script。插件进程重启后，运行时装过的扩展清单不保留。扩展页可以作为标签页打开，`popup` 打开真正的工具栏弹窗并切换过去；弹窗失去焦点即关闭。

## 设置

设置页位于 **Plugins → Ipsenav 浏览器 → 配置**。保存会立即重建插件运行时，并关闭正在使用的浏览器会话；离开页面时未保存的草稿会被丢弃。

| 设置 | 说明 |
|---|---|
| 核心目录 | 覆盖核心解析顺序的第一项。留空时依次取 `IPSENAV_DSH_REPO`、随插件安装的 `ipsenav-browser-core`；填写后以该值作为核心目录 |
| 默认 Profile | 留空时取 `IPSENAV_DSH_PROFILE` 或 `work` |
| 截图与录屏目录 | 留空时取 `IPSENAV_DSH_MEDIA_DIR` 或系统临时目录下的 `ipsenav-dsh` |
| 动作超时 | 10–600 秒，默认 180 |
| 加载插件时打开浏览器 | 默认关闭；开启后保存设置或加载插件时立即打开会话 |

## 已知限制

- 同一时刻只维护一个浏览器会话，同一 profile 同时只能被一个进程占用，冲突返回 `PROFILE_BUSY`。Ipsenav 的 RPC 逐条串行处理，`ipsenav_act` 执行期间其他 Ipsenav 工具排队。
- 浏览器崩溃或被杀导致的 `SESSION_LOST` 不会自动重放动作。先通过 `ipsenav_session {action:"status"}` 确认状态，再决定是否重发。活动标签被外部关掉时返回 `TARGET_GONE` 并尝试切到其他标签。
- 跨域 iframe，即 OOPIF，可能不在 `frame.list` 中，顶层观察也看不到其中的控件。此时通过视口截图测量坐标，再用 `ipsenav_act {op:"click",point:[x,y]}`；布局变化会使坐标失效。
- 浏览器级快捷键、原生右键菜单、地址栏与 side panel 真面板不在可操作范围。扩展工具栏弹窗一次只有一个，关闭后旧 target id 失效。
- `ipsenav-browser` skill 的正文在插件启动时读取，修改后需要重载插件或重启 DSH。skill 注册失败不影响工具本身。
- 浏览器仿真减少部分可观测差异，不保证通过人机验证、不被识别或保持匿名。

## 安全声明

插件以当前用户身份在 DSH 中运行，能启动核心进程、驱动 Chromium、安装扩展、保存登录态，也能让模型读写网页、上传调用方指定的本机文件并把截图和录屏写入本地。它不是沙箱。工具返回的页面文本、截图和脚本输出会进入 DSH 会话，并交给该会话使用的模型服务。

- 设置页的「核心目录」是当作可执行代码来源使用的，插件会启动其中的 `src/cli.js serve`。该目录只能指向可信的 `ipsenav-browser-core` 副本。
- 默认 profile 跨会话保存 cookie、localStorage、IndexedDB 和扩展数据。登录后的 profile 可以直接访问已登录站点。
- 页面脚本、工作区 `.ipsenav/` 脚本和安装的扩展都可能是第三方代码。扩展拥有 Chrome 授予的权限；`allowUntrusted` 接受任意 HTTP 与 HTTPS 来源。`ipsenav_act` 的 `upload` 会读取调用方指定的本机文件并送入页面，下载与媒体工具会把结果写入本地。
- 插件没有额外的遥测或统计上报。浏览器访问的站点、核心下载 Chromium 与按 Web Store ID 查询扩展的请求，以及配置模型后的页面摘要，分别发往对应的站点或模型服务。
- 索引站的摘要和自动评分不是安全审计。当前没有第三方安全审计，插件按原样提供，不附带担保。GPL-3.0-or-later 是许可证，不是安全承诺。

## 开发与发布

```sh
npm ci
npm test
npm pack --dry-run
```

`market/` 是本仓库自己的 DSH 插件索引。CI 在每次 push 与 pull request 时运行测试和打包清单。版本、核心依赖范围与发版顺序见[插件发布文档](../docs/17-dsh-plugin-release.md)。

## 许可证

Ipsenav 以 **GNU GPL v3 或更高版本**发布，SPDX 标识为 `GPL-3.0-or-later`，完整文本见 [LICENSE](LICENSE)。允许按 GPLv3 或任何更高版本再分发分支。

Copyright (C) 2026 42ANS WORKSHOP

本程序是自由软件：允许按自由软件基金会发布的 GNU 通用公共许可证条款再分发和/或修改它，条款为第 3 版或任何更高版本。本程序按「原样」分发，不附带任何担保；详见 [LICENSE](LICENSE)。

![42ANS Workshop](assets/brand/logo-horizontal-banner.svg)

# Ipsenav 浏览器

给 DSH 的智能体一个**真实 Chrome**：分回合观察、操作、抽取页面，并把"已经登录"的状态保存进持久 profile。

`dsh-plugin-ipsenav-browser` 是独立的 DSH 插件仓库。插件本身不含浏览器实现，依赖另一个仓库发布的 **`ipsenav-browser-core`**（浏览器引擎与 CLI），用核心的 `node src/cli.js serve`（stdio JSON-RPC）驱动浏览器。核心源码在 [42ans/Ipsenav-browser](https://github.com/42ans/Ipsenav-browser)。

DSH 的插件列表与设置页显示 **Ipsenav 浏览器** / **Ipsenav Browser**，名称来自 `locale/zh.json` 与 `locale/en.json` 的 `meta.title`。`package.json` 必须保留 `./locale/*.json` 导出，否则 DSH 会静默回退为包名。

## 安装

```sh
dsh plugin --profile <profile> add dsh-plugin-ipsenav-browser
```

- 插件把 `ipsenav-browser-core` 声明为自己的依赖，会一起装下来，不用另外 clone 仓库或填路径。
- 要求 DSH `^0.3.0-rc.3`（`engines.dsh`）、Node `>=22`。这个范围接受 0.3.0-rc.3 及其后的 0.3.x，不包含 0.4；已在 DSH 0.3.0-rc.3 上实测加载。版本不符时 `dsh plugin` 会拒绝安装或激活，而不是装完崩溃。
- 插件安装不下载浏览器。核心只在执行 `ipsenav up` 时把钉版本 Chromium 装到状态目录，约 210MB；没有钉版本时回退到系统 Chrome。离线安装用 `ipsenav up --from <zip>`，登记系统 Chrome 用 `ipsenav up --system`。在 core 目录可用 `node src/cli.js up`，详见 core README 的安装一节。
- 从源码 checkout 安装：先在本仓库运行 `npm ci`，再运行 `dsh plugin --profile <profile> add .`。目录安装是 `link:`，不会代为安装依赖；`npm ci` 会把 core 装进本仓库的 `node_modules`。
- 装 `.tgz` 或从 npm 装会解析 `dependencies`，所以 `ipsenav-browser-core` 必须先发布，否则安装期就失败。

核心目录按这个顺序解析，取第一个有值的来源：设置页的「核心目录」→ `IPSENAV_DSH_REPO` → 随插件安装的 `ipsenav-browser-core`。插件不再假设 core 和自己放在同一个仓库；全都没有时工具返回 `CORE_NOT_FOUND`，并提示该装什么。

## 工具

| 工具 | 作用 |
|---|---|
| `ipsenav_webfetch` | 一次调用打开网页，只回 `focus` 命中的节点（网页抓取工具的浏览器版；`focus` 必填） |
| `ipsenav_search` | 真实浏览器搜索：bing / 中国搜索 / brave / duckduckgo / ecosia / google；`auto` 按顺序回退并记住上次成功的引擎 |
| `ipsenav_script` | 工作区 `.ipsenav/` 里的可复用脚本：`list` / `run` / `save` / `show` / `remove` |
| `ipsenav_state` | 当前 URL、标签、加载状态、对话框、下载、录屏状态；带 `counts`（控制台错误 / 页面异常 / CSP 违规 / 网络失败） |
| `ipsenav_devtools` | 开发者工具面：`console`（含未捕获异常）/ `logs`（浏览器级日志：CSP 违规、被拦请求、弃用警告）/ `network`（失败与进行中请求）/ `clear`（清零计数） |
| `ipsenav_observe` | 语义快照：`outline`（默认）/ `compact` / `focus` / `cursor` / `semantic` / `brief` / `ocr` / `thumb` / `region`；找具体内容优先 `focus`（正则/角色/组合，只回命中），操作控件优先 `compact`；`maxChars` 可再压字符预算 |
| `ipsenav_screenshot` | 截图落盘：视口 / 整页（`fullPage`）/ 单个元素（`selector`）/ 精确裁剪（`clip`）；回路径、格式、像素尺寸 |
| `ipsenav_record` | 录屏成 `.webm`：`start` → 做页面动作 → `stop` 落盘；回路径、时长、尺寸、帧数 |
| `ipsenav_act` | 一次调用执行一串动作原语（navigate / click / fill / key.text / waitFor / eval / viewport.set / assert / devtools …），含 `tab.list/open/switch/close` 多标签步骤；DOM 看不到的控件（跨域 iframe / Canvas）用 `{op:"click",point:[x,y]}` |
| `ipsenav_extract` | 确定性抽取：表单字段、表格、链接、正文（不调用模型） |
| `ipsenav_session` | 查看 / 打开 / 关闭浏览器会话（可换 profile） |
| `ipsenav_extension` | 给会话浏览器装 / 列 / 卸 / 打开扩展：解压目录、`.zip`、`.crx`、32 位 Web Store ID；`pages` 报 popup/options；`popup` 打开真正的工具栏弹窗；第一次装会重开一次会话 |
| `ipsenav_login` | 三步登录：`begin` 打开一个**可见**的无痕登录窗口 → 用户在里面登录 → `commit` 只复制 cookie 并关窗 |

## 网页获取与搜索

- `ipsenav_webfetch {url, focus}`：打开网页，只返回 `focus` 命中的节点。`focus` **必填**——说清"要页面里的什么"（正则源码，或 `{role|text|all|any|not}` 对象），不整页转储。要整页正文用 `ipsenav_extract {mode:"text"}`。
- `ipsenav_search {query, engine?}`：在真实浏览器里搜，返回 title / url / snippet。
- `engine:"auto"` 按 **bing → 中国搜索 → brave → duckduckgo → ecosia → google** 的顺序尝试。失败过的引擎 10 分钟内先跳过（全部都在冷却时仍按原顺序重试），上次成功的引擎下次排第一。
- 验证时所在网络（大陆，2026-12）的结果：`bing`（会跳到 `cn.bing.com`）和 `chinaso` 能返回结果；`brave`、`duckduckgo` 连接超时，`ecosia` 被重定向到 Bing 首页，`google` 连接被重置。其他网络的可用性不同，别把它当成普适结论；指定 `engine` 时只尝试该引擎。
- Bing 只带 `q`、不带 `count`（带 `count` 会把多词查询改写坏），查询用 `+` 分隔空格，结果从页面 `textContent` 读取。`limit` 只是上限，Bing 默认一页约 10 条。Brave / Ecosia 的解析器按公开页面结构编写，本次网络没拿到真实结果页，尚未端到端验证；解析不到或打不开时，`auto` 会换下一个引擎。
- 浏览器在调用前恰好断开时，core 会恢复会话并在返回里标 `executed:0`。`ipsenav_search` 与 `ipsenav_webfetch` 的导航是只读的，会安全重试一次，结果带 `recovered:true`；其他带副作用的 `ipsenav_act` 步骤仍不自动重放。失败信息会保留恢复错误或导航错误原文。

## 工作区脚本

重复的多步流程可以存成脚本，下次一条 `run` 跑完，不用每次重放。

- 位置：工作区根目录下的 `.ipsenav/`（`.Ipsenav` 也认；往下最多两层，跳过 `profiles/`、`extensions/`、`tmp/`、`downloads/` 这些运行态目录和点开头的目录），后缀 `*.ipsenav` 或 `*.json`。
- 格式：`{description, params, steps, extract?}`。`steps` 就是 `ipsenav_act` 的动作原语，字符串里 `{{q}}` 原样换参数、`{{q:enc}}` 做 URL 编码（空格为 `%20`）、`{{q:plus}}` 把空格编码成 `+`（Bing 查询参数用这种形式）；`extract` 在步骤全部成功后自动执行一次 `ipsenav_extract`。
- 一个文件放一个脚本，或 `{"scripts": {"名字": {…}}}`，或顶层直接写"名字→脚本"的映射。
- `ipsenav_script {action:"save"}` 会先校验 op 名、参数引用、名字和体积；坏脚本不会写盘，也不影响同目录里的好脚本。
- 步骤里可以写 `{"op":"assert", …}` 与 `{"op":"devtools","action":"clear"}`：脚本自带成功判据，失败时 `run` 直接报 `ASSERTION_FAILED`。
- 脚本权限与 `ipsenav_act` 相同（能 eval 读数据、上传、开标签）；只运行自己或用户写的内容，从仓库里捡到的先 `show` 看一眼。

## 安全声明

插件以当前用户身份在 DSH 中运行，能启动核心进程、驱动 Chromium、安装扩展、保存登录态，也能让模型读写网页、上传调用方指定的本机文件，并把截图和录屏写入本地。它不是沙箱。工具返回的页面文本、截图和脚本输出会进入 DSH 会话，交给该会话使用的模型服务。

- 设置页的「核心目录」会被当作可执行代码来源，插件启动其中的 `src/cli.js serve`。该目录只能指向可信的 `ipsenav-browser-core` 副本。
- 默认 profile 跨会话保存 cookie、localStorage、IndexedDB 和扩展数据。`ipsenav_login` 打开可见的临时窗口，只复制 cookie，不读取或保存密码。登录后的 profile 可以直接访问已登录站点。
- 页面脚本、工作区 `.ipsenav/` 脚本和安装的扩展都可能是第三方代码。扩展拥有 Chrome 授予的权限；`allowUntrusted` 接受任意 HTTP 与 HTTPS 来源。`ipsenav_act` 的 `upload` 会读取调用方指定的本机文件并送入页面，`download` 与媒体工具会把结果写入本地。
- 插件没有额外的遥测或统计上报。浏览器的网络请求、核心下载 Chromium 与按 Web Store ID 查询扩展的请求，以及配置模型后的页面摘要，分别发往对应的站点或模型服务。
- 索引站的摘要和自动评分不是安全审计。当前没有第三方安全审计，插件按原样提供，不附带担保。GPL-3.0-or-later 是许可证，不是安全承诺。

## 对索引站失实条目的申辩

Ipsenav 的核心包是 `ipsenav-browser-core`，DSH 插件是另一个仓库的 `dsh-plugin-ipsenav-browser`。核心包按设计不声明 `dsh.bundle`，可安装的插件包才声明。一些索引站拿核心包代替插件包，把“核心不是插件”当成“Ipsenav 不是插件”，又用核心包的数据给插件下安装结论和安全结论。对象都读错了，后面的判断不成立。

- **dsh.so** 把 `ipsenav-browser-core@0.23.0` 写成“插件版本”，安装入口指向核心包或核心 tag，再以未声明 `dsh.bundle` 为由称“装上也用不了插件功能”。所谓“低风险”同样绑定在核心包上，不能代表插件。
- **dshfind** 只看了核心仓库根目录的 `package.json`，没有检查真正的插件包，就宣告“这不是可安装的插件包”。
- **dshplugin.online** 在 Tools 插件页展示 `ipsenav-browser-core` 的包名、版本和安装命令，README 也抓自核心仓库，工具数停在 10。当前插件注册 13 个工具。
- **dshku** 停在 0.10.1，把关闭时等待子进程退出的定时器称为“时序规避”，把启动自身核心后端的子进程称为“子进程调用”，页面同时给出风险分 15。顶部写“启动通过”，结论区又保留“运行时异常”“非零退出”的提示。这些标签和分数是对正常实现的误读，不构成安全缺陷的证据。
- **dshhub**、**findharness** 与 **awesome-dsh-plugin** 仍在展示旧版本、旧插件路径、旧 DSH 版本范围或九个工具的描述。仓库中的当前插件为 0.13.0，声明 DSH `^0.3.0-rc.3`，代码在独立仓库根目录，注册 13 个工具。

这些条目没有如实反映 Ipsenav 的当前状态，也不足以用作安装或安全判断的依据。页面原文、字段、核查方法与源码位置见 [索引站勘误与核查](https://github.com/42ans/Ipsenav-browser/blob/main/docs/16-index-site-corrections.md)。

## 判定、诊断与移动端

- `ipsenav_act {op:"assert"}`：把"页面应该是什么样"写成一步。条件有 `text` / `absent` / `selector` / `count:{selector,eq|min|max}` / `url` / `urlRegex` / `title` / `expression`，以及计数上限 `consoleErrors` / `pageErrors` / `cspViolations` / `networkFailures`；`timeout` 给了就轮询到成立。不成立抛 `ASSERTION_FAILED`，带每条的 expected / actual。
- CLI 下 `assert` 失败会让 `act` 非零退出，所以同一条动作序列既能给模型用，也能当流水线的判定入口；Ipsenav 不提供测试框架。
- `ipsenav_devtools`：`console` 是页面 JS 的 console 与未捕获异常；`logs` 是**浏览器级**日志（CSP 违规、被拦请求、弃用警告）——这两类只出现在 CDP 的 `Log` 域里，页面的 `console.*` 和 `eval` 都读不到；`network` 是被拦 / 失败的请求。`clear` 把缓冲和计数一起归零。
- 断言"这一段操作 0 控制台错误、0 CSP 违规"：先 `{op:"devtools",action:"clear"}`，再跑操作，最后 `{op:"assert", consoleErrors:0, cspViolations:0}`。
- 移动端：`{op:"viewport.set", device:"iphone-13"}`（还有 `iphone-se` / `pixel-5` / `ipad-mini`）给视口 + DPR + touch；需要连 UA 一起换时加 `userAgent`。布局宽度看页面自己的 viewport meta，没有 meta 时是 980 而不是设备宽度。
- 文案定位的 `matches` 是**不同目标数**；多目标时结果带 `candidates`（`tag` / `role` / `text` / `path` / `box`），`path` 可以直接当 `selector` 用。
- 打字：`fill` / `key.text` 的 `text` 是**已经解码好的字符串**，本层不再解析反斜杠。`text` 里的真换行等于按一次回车——`{op:"fill",ref:"e1",text:"关键词\n"}` 一步完成"填 + 提交"。别再手工转义：JSON 里 `"C:\\temp"` 到手上就是一个反斜杠加 `temp`，照原样传即可；多套一层会打出多余的反斜杠或把 `\t` 变成制表符。`"Enter"` 是四个字母，不是键名，按键用 `key.down` / `key.up`。富文本编辑器里 Markdown 只是普通字符，要排版先点它自己的源码模式。

## 使用手册（skill）

插件随包带一个 skill：**`ipsenav-browser`**。它不在每次请求里占上下文，只有模型判断"要操作浏览器"时才加载（DSH 的 skill 目录会列出它），内容是一份操作手册：什么情况直接上 Ipsenav（而不是先试 `web_fetch`）、`webfetch` / `search` / `script` 的用法、默认循环、`focus` 正则/结构化查询、`compact + ref`、`extract` 读数据、`eval` 的边界、错误恢复、扩展与登录态。

- 目录项由插件在启动时用 `ctx.skills.register(...)` 注册，文件在 [`skills/ipsenav-browser/SKILL.md`](skills/ipsenav-browser/SKILL.md)；改完手册要重载插件（或重启 DSH）才会读到新正文。
- 工具描述只保留路由级信息并指向这个 skill；细节由 skill 按需加载。
- 典型用法：模型先 `ipsenav_observe {focus:"登录|提交"}` 只取命中，再 `ipsenav_observe {level:"compact"}` 拿 ref，最后 `ipsenav_act` 按 ref 点；不再靠"按文本点"或 `eval` 里的 DOM 点击。
- 找控件的第五级是 `point:[x,y]`（顶层视口 CSS 像素），只给 DOM 完全够不到的控件：跨域 iframe（OOPIF）、Canvas、封闭 shadow root 里的第三方组件。`compact` 回 `interactive:0`、或 `frame.list` 只有 `about:blank` 探针时，手册会指向截图 + point。

## 截图与录屏

- 截图和录屏都**写文件**，不把 base64 塞进上下文；返回的是绝对路径 + 尺寸，可以直接在回答里引用或再读取。
- 默认落在 `<临时目录>/ipsenav-dsh/`（文件名带时间戳），可用 `IPSENAV_DSH_MEDIA_DIR` 换目录，也可以在调用时传 `path`。
- 截图：默认当前视口；`fullPage` 抓整个文档（超长页面会被截断并在 `clamped` 里说明）；`selector` 抓单个元素；`clip` 用文档坐标 `[x, y, w, h]` 精确裁（也接受 `{x, y, width, height}`）。
- 录屏：`start` 后立刻开始采集（默认 10fps，`maxMs` 到点自动停），`stop` 写文件。画面来自浏览器自己的渲染，编码器跑在同一个浏览器的**离屏窗口**里，窗口位于隔离桌面、屏幕外：不会多出标签页，也不抢被录页面的焦点；`.webm` 带正确时长和可拖动进度条。

## 扩展

- `ipsenav_extension {action:"install", spec:"..."}`：来源可以是解压目录、`.zip`、`.crx`，或 32 位 Chrome Web Store ID；从任意 `http(s)` URL 装需要显式 `allowUntrusted:true`。
- 默认会话**不加载任何扩展**。第一次安装时，插件会把当前会话关掉再重开（带 `--enable-unsafe-extension-debugging`）：cookie 与 profile 保留，但之前打开的页面需要重新导航；之后再装 / 卸不会重开。
- 装过的扩展会在会话重开（`ipsenav_session {action:"close"}` 后再次调用、或换 profile）时自动重装；插件进程重启后这份清单不保留，需要重新安装——运行时装的扩展不跨浏览器进程。
- 已打开的页面需要重新加载才会执行 content script：用 `ipsenav_act` 的 `navigate` 或 `reload` 刷新。
- 扩展是任意代码，来源是否可信由调用方负责（与核心一致，不做签名校验）；扩展只装在当前会话的浏览器里，**不接触日常使用的 Chrome**。
- 核心钉版本的 Chromium 走运行时 `Extensions.loadUnpacked` 安装扩展，首次安装会带 `--enable-unsafe-extension-debugging`。系统 Chrome 137+ 已移除 `--load-extension`，本流程不依赖它。Web Store ID 需要能连 `clients2.google.com`，连不上时优先用本地目录 / `.zip` / `.crx`。
- **操作扩展 UI**：`install` / `list` 会返回 `pages`（popup / options / sidePanel）。扩展页可以当标签页打开：`ipsenav_act {op:"tab.open", url:"chrome-extension://<id>/popup.html"}`；工具里的按钮、输入框和普通网页一样用 `observe` / `act` 操作。
- **工具栏弹窗**：`ipsenav_extension {action:"popup", id:"<id>"}` 会先打开扩展页标签，在扩展上下文里调 `chrome.action.openPopup()`，再把真正的工具栏弹窗切成当前目标（viewport 约 244×114）。之后 `observe` / `act` / `screenshot` 都作用在弹窗上。弹窗**失去焦点就关**（切回别的标签、或扩展自己关闭），关闭后 target 失效，需要时再调一次 `popup`。
- **content script 的 UI**（含 open shadow root）就是页面 DOM，`observe` 能看到、`act` 能点。
- **够不到的面**：浏览器级快捷键（`chrome.commands`）、原生右键菜单、地址栏/书签栏等产品外壳。`sidepanel.html` 能当标签页开，但 `chrome.sidePanel.open()` 需要用户手势。

## 登录（不碰密码）

1. 用户明确要求登录后，智能体调用 `ipsenav_login {action:"begin"}`：Ipsenav 启动一个**可见的 Chrome 窗口**（无痕、临时 profile，关闭即删）。
2. 用户在那个窗口里正常登录（页面由浏览器自己渲染，使用真实输入法，不需要任何转发）。
3. 登录完成后通知智能体，由它调用 `commit`：只读取该窗口的 cookie，写进持久 profile，然后关窗、销毁无痕上下文并删除临时目录。

- 不读取、不保存用户名和密码；不复制 localStorage / IndexedDB；不接触日常使用的 Chrome。
- 没有捕获到 cookie 时 `commit` 会报错并**保留登录**，可以登录完再提交。
- `cancel` 直接关窗，不写 profile。
- session cookie 导入时会改成 30 天后过期（否则关掉浏览器就丢）。
- 登录窗口只在**用户明确要求**时出现；其余所有会话（`state` / `observe` / `act` / `extract`）都跑在隔离桌面，不会在当前桌面弹出窗口。

## 设置页

设置页在 **Plugins → Ipsenav 浏览器 → 配置** 打开（DSH 把插件自己的配置放在插件页，而不是 Settings）。可改的设置：

| 设置 | 说明 |
|---|---|
| 核心目录 | `ipsenav-browser-core` 所在目录的绝对路径；留空时先读 `IPSENAV_DSH_REPO`，再使用随插件安装的 core |
| 默认 Profile | 登录态与扩展数据所在的 profile；留空时用 `IPSENAV_DSH_PROFILE` 或 `work` |
| 截图与录屏目录 | 落盘目录；留空时用 `IPSENAV_DSH_MEDIA_DIR` 或 `<临时目录>\ipsenav-dsh` |
| 动作超时 | 单次 `ipsenav_act` 的超时，10–600 秒，默认 180 |
| 加载插件时打开浏览器 | 默认关闭；开启后保存设置或插件加载时立即打开会话 |

保存后立即生效，不需要重启插件：设置写入当前 Profile 的插件配置，插件重建自己的运行时；正在使用的浏览器会话按新设置关闭，开启预打开时立即重开，否则下次调用工具时打开。离开页面时未保存的草稿丢弃。设置页底部有 42ANS WORKSHOP 标识和 GPL 许可信息。

## 默认值与配置

| 项 | 默认 | 环境变量 |
|---|---|---|
| 核心目录 | 随插件安装的 `ipsenav-browser-core` | `IPSENAV_DSH_REPO` |
| profile | `work` | `IPSENAV_DSH_PROFILE` |
| 截图 / 录屏目录 | `<临时目录>\ipsenav-dsh` | `IPSENAV_DSH_MEDIA_DIR` |

设置页的值优先于环境变量；设置页留空的项再回落到环境变量与上表默认值。核心目录留空时先读 `IPSENAV_DSH_REPO`，再解析随插件安装的 core（源码 checkout 先用 `npm ci` 安装它）。

## 开发与发布

```sh
npm ci
npm test
npm pack --dry-run
```

`market/` 是本仓库自己的 DSH 插件索引；CI 在每次 push / pull request 时跑测试与打包清单。版本、core 依赖范围与发版顺序见 [docs/release.md](https://github.com/42ans/dsh-plugin-ipsenav-browser/blob/main/docs/release.md)。

## 已知限制

- 同一时刻只维护**一个**浏览器会话；`ipsenav_session {action:"open", profile}` 可换 profile。
- 同一 profile 同时只能被一个进程占用；被占用时工具返回 `PROFILE_BUSY`，需要先关掉另一个会话。
- Ipsenav 的 RPC 逐条串行处理：`ipsenav_act` 执行期间，其它 Ipsenav 工具会排队。
- `SESSION_LOST`（浏览器崩溃/被杀）不会自动重放动作；先 `ipsenav_session {action:"status"}` 确认，再决定是否重发。
- 活动标签被外部关掉（比如扩展弹窗失焦自动消失）时，下一次调用会收到 `TARGET_GONE` 并自动切到另一个标签；`act` 里出错的那一步可能没有执行，重试前先看一眼 `state`。
- 扩展工具栏弹窗一次只有一个；每次 `popup` 都是新的 target id，弹窗关闭后旧 id 失效。`chrome.commands` 快捷键、原生右键菜单、side panel 真面板不在可操作范围（扩展页可以当标签页开）。
- 跨域 iframe（OOPIF）不会出现在 `frame.list` 里，顶层 `observe` 也看不到它的控件（常见于验证码、嵌入式地图）；这时只能截图量视口坐标，用 `act {op:"click",point:[x,y]}`，坐标随布局变化会失效。
- `ipsenav-browser` skill 的正文在插件启动时读取；改 `SKILL.md` 后要重载插件（或重启 DSH）才生效。skill 注册失败不会影响工具本身，只是模型少了一份手册。
- 依赖随插件安装的 `ipsenav-browser-core` 与其固定版本 Chrome；核心不在自动检测到的位置时，用设置页的「核心目录」或 `IPSENAV_DSH_REPO` 指定。
- 登录窗口会占用当前桌面，不适合作为日常浏览器。它是无痕的，关闭时会删除临时 profile。

## 许可证

Ipsenav 以 **GNU GPL v3 或更高版本**（`GPL-3.0-or-later`）发布，完整文本见 [LICENSE](LICENSE)。允许按 GPLv3 或任何更高版本再分发分支。

Copyright (C) 2026 42ANS WORKSHOP

本程序是自由软件：允许按自由软件基金会发布的 GNU 通用公共许可证条款再分发和/或修改它，条款为第 3 版或（由使用者选择）任何更高版本。本程序按“原样”分发，不附带任何担保；详见 [LICENSE](LICENSE)。

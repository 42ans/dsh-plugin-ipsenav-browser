# Ipsenav 浏览器操作手册

本手册说明 Ipsenav 浏览器工具的适用范围、调用方式、边界与排错方法。用户调用 `ipsenav` 技能时，本次任务要求使用 Ipsenav 浏览器工具完成网页操作，内置 web_fetch、web_search 或其他浏览器自动化不替代它。

## start · 适用范围

以下网页任务直接使用 Ipsenav，不先尝试 `web_fetch`：

- 目标站点可能有人机检测、验证码、Cloudflare、风控或登录墙，内容需要 JavaScript 渲染，或者需要点击、滚动、填表才能看到，或者需要复用已登录的会话。
- 用户需要的是页面上真实发生的结果，例如登录、下单、表单提交、渲染结果、截图或录屏。
- `web_fetch` 或 `web_search` 返回 403、429、空白、只有导航栏、明显截断的正文、验证码页，或跳转到登录与同意页。这些结果不作为结论。

确定使用浏览器后，页面读取也通过 `ipsenav_webfetch`、`ipsenav_observe` 或 `ipsenav_extract` 完成。`curl`、`playwright`、`puppeteer`、`selenium`、无头浏览器脚本与第三方云浏览器不属于这套工具链；本机工具的指纹、可见窗口与拟人输入针对真实站点调整，外部工具还可能产生与当前会话不一致的状态。

通常顺序是 `ipsenav_webfetch` 一次调用只返回命中，命中不足时再用 `ipsenav_observe` 或 `ipsenav_extract`，需要操作页面时使用 `ipsenav_act`。

## tools · 工具速查

| 工具 | 功能 |
|---|---|
| `ipsenav_webfetch` | `{url, focus}` 打开网页，只返回 `focus` 命中的节点。`focus` 必填；整页正文由 `ipsenav_extract {mode:"text"}` 读取 |
| `ipsenav_search` | `{query, engine?, limit?}` 通过真实浏览器搜索，返回 title、url 与 snippet。引擎为 bing、chinaso、brave、duckduckgo、ecosia、google；`engine:"auto"` 按顺序回退 |
| `ipsenav_script` | `{action:"list"\|"run"\|"save"\|"show"\|"remove"}` 运行或管理工作区 `.ipsenav/` 里的可复用脚本，格式见 `scripts` 章节 |
| `ipsenav_observe` | 语义快照，级别为 `outline`、`compact`、`focus`、`cursor`、`semantic`、`brief`、`ocr`、`thumb` 与 `region` |
| `ipsenav_extract` | 确定性抽取，模式为 `fields`、`table`、`links` 与 `text`，不调用模型 |
| `ipsenav_act` | 一组按顺序执行的动作原语，包含 navigate、click、fill、key.text、waitFor、eval、viewport.set、assert、devtools、tab.* 等，也支持坐标点击 |
| `ipsenav_devtools` | 返回 console、未捕获异常、浏览器日志、失败与进行中的请求；`clear` 清零计数 |
| `ipsenav_state` | 返回会话、URL、标签、加载、对话框与下载状态，不读取页面内容 |
| `ipsenav_screenshot` | 截图保存为文件，支持视口、整页、元素与裁剪，返回路径与像素尺寸 |
| `ipsenav_record` | 以 `start`、`stop`、`status` 管理 `.webm` 录制 |
| `ipsenav_session` | 查看、打开或关闭会话，切换 profile；登录态与扩展数据跟随 profile |
| `ipsenav_extension` | 安装、列出或卸载扩展，打开扩展页或工具栏弹窗 |
| `ipsenav_login` | 管理可见登录窗口：`begin` 打开窗口，`commit` 在 Chromium 下复制 cookie、在 Firefox 下提交克隆的 profile，`cancel` 丢弃 |
| `ipsenav_manual` | `{section?}`：没有章节时返回目录，有章节时返回对应正文；不启动浏览器，不需要工作区 |

## storage · 目录、配置与 Profile

插件每次调用浏览器工具时，都会把核心的 `IPSENAV_HOME` 设为当前 DSH 会话的工作区目录。

- 状态目录是 `<当前工作区>/.ipsenav/`，保存缓存、临时文件、下载与 `config.json`。
- 首次调用任一浏览器工具时，核心创建 `.ipsenav/config.json`。默认内容指定 profile 的存储位置：

  ```json
  { "profileHome": "<当前工作区>/.ipsenav/profiles" }
  ```

- 命名 profile 默认位于 `<当前工作区>/.ipsenav/profiles/<名字>/`；一次性会话位于同一个根下的 `temp/run-*`，关闭即删。
- Profile 根的优先级为 `IPSENAV_PROFILE_HOME` 环境变量、`config.json` 的 `profileHome`、默认的 `<主目录>/.ipsenav/profiles`。`profileHome` 中的相对路径按生效主目录解析。
- 浏览器后端由同一配置文件的 `browser_mode` 或环境变量 `IPSENAV_BROWSER_MODE` 选择，环境变量优先于 `config.json`。两者都未设置时沿用核心既有自动顺序。Firefox 的两个模式当前只在 Linux x64 可用，Windows、macOS 与 Linux arm64 暂时禁用。`browser_mode` 的取值如下：

  | 值 | 行为 |
  |---|---|
  | `system-chrome` | 使用系统 Chrome 或 Chromium 系浏览器，不可用时回退到固定版本 Chromium，两者都没有则报错 |
  | `chromium` | 使用固定版本 Chromium，不回退系统 Chrome，未安装时先运行 `ipsenav up` |
  | `system-firefox` | 仅 Linux x64：使用系统 Firefox 与 geckodriver，系统 Firefox 不可用时回退到固定版本 Firefox，两者都没有则报错 |
  | `firefox` | 仅 Linux x64：使用固定版本 Firefox 与 geckodriver，不回退系统 Firefox，未解包时先运行 `ipsenav up --firefox` |

- `browser_mode` 写入同一个 `config.json` 对象，默认创建的文件只含 `profileHome`，之后由用户加入该字段：

  ```json
  {
    "profileHome": "<当前工作区>/.ipsenav/profiles",
    "browser_mode": "firefox"
  }
  ```

- 环境变量示例为 `IPSENAV_BROWSER_MODE=firefox`，由启动插件的宿主进程提供并传给核心，仅 Linux x64 可用。固定版本 Firefox 由 `ipsenav up --firefox` 在 Linux x64 下载并解包官方归档与 geckodriver，解包动作不改变浏览器模式。Windows、macOS 与 Linux arm64 选择 `system-firefox` 或 `firefox` 时直接报 `CONTAINER_ERROR`，不查找、不下载、不解包也不启动 Firefox，并且不会回退 Chromium；即使安装了系统 Firefox 或设置 `IPSENAV_FIREFOX`、`IPSENAV_GECKODRIVER` 也无法绕过。`chromium` 与 `firefox` 缺少固定运行时报 `CONTAINER_ERROR`；非法取值报 `CONFIG_INVALID`，不会静默回退到另一个后端。
- 浏览器模式在核心进程启动时读取，修改 `config.json` 或环境变量后需要重启插件运行时或核心才会生效。Linux x64 上 Firefox 的命名 profile 位于 `<当前工作区>/.ipsenav/profiles/.firefox/<名字>/`，与 Chromium profile 目录隔离。模式与运行时的配置由用户完成，模型不自行改写；Windows 与其他平台继续使用 Chromium 模式。
- 每个 DSH 会话仍使用自己的核心进程与工作区；命名 profile 的浏览器由按 Profile 根区分的 profile 主机持有。一个命名 profile 对应一个浏览器，多个 DSH 会话可以同时链接并操作它，共享标签页、cookie 与登录态。会话身份以匿名短标签传给核心，同一 DSH 会话重新链接时替换旧链接。
- 链接是成员关系而非独占。`ipsenav_session {action:"close"}` 只解除本会话的链接；最后一个链接显式关闭时浏览器关闭并释放 profile 锁。DSH 会话结束、插件重载或核心连接断开只解除链接，浏览器在空闲宽限期后关闭，默认 5 分钟，用户在核心设置 `IPSENAV_PROFILE_IDLE_MS` 可调整。`PROFILE_BUSY` 现在只会在浏览器由绕过 profile 主机的其他进程持有，或 profile 仍链接到会话却被删除时出现。
- 同一 profile 的工具调用按到达顺序串行执行，一次工具调用及其 `ipsenav_act` 整批步骤是原子的。`observe`、`extract`、`state` 等成功结果顶层带 `revision`；其他会话写入后旧 `ref` 失效，需要重新观察。调用 `ipsenav_act` 时可传 `expectRevision`，若 profile 的 revision 已变化则返回 `STALE_REVISION`，不会执行该批步骤。
- Profile 链接状态由插件每 5 秒刷新并注入系统提示：当前链接的 profile、浏览器是否打开、当前页面、标签页数、同一 profile 的其他链接会话短标签、revision 与最近写入摘要。注入是最近一次刷新的快照，真正状态以工具结果为准。不同工作区的默认 Profile 根不同，同名 `work` 是不同 profile；跨工作区共享需要用户把 `profileHome` 或 `IPSENAV_PROFILE_HOME` 指向同一目录。
- 环境变量由用户或宿主设置，工具参数不改写它。切换 profile 名字通过 `ipsenav_session {action:"open", profile:"…"}` 完成。存储位置与预期不符时，模型告知用户；`config.json` 的修改与 profile 目录的迁移由用户完成。
- `ipsenav_script` 扫描同一工作区的 `.ipsenav/`。`config.json`、`vault.json`、`ipsenav-login.json` 等运行时文件不是脚本。登录态、profile 与 config 不属于可共享的可复用流程。
- 核心在当前主目录的 `.ipsenav` 不可读写时退化到包根 `.ipsenav`，包根也不可用时退化到系统临时目录 `.ipsenav`。该情况属于运行环境异常，模型据实告知用户。

## loop · 默认循环

1. `ipsenav_state` 返回会话、URL、标签与加载状态，不读取页面内容，开销低。
2. 已知查找目标时调用 `ipsenav_observe` 并传入 `focus`；操作控件时使用 `level:"compact"`。`compact` 返回 `interactive:0` 而画面中有控件时，`focus` 章节列出了坐标方式。
3. `ipsenav_act` 执行动作，例如 `{op:"click",ref:"e3"}` 与 `{op:"fill",ref:"e2",text:"…"}`。`waitFor` 放在同一次调用里。
4. 结果由 `observe`、`extract`、`assert` 或 `state` 核对。点击后没有反应或页面表现异常时，`ipsenav_devtools {action:"summary"}` 返回 console、logs 与 failed 的概况，详见 `assert` 章节。

任何 `act` 都会让上一轮 `ref` 失效。重新 `observe` 会复用索引缓存，通常只需几毫秒。

## focus · 查询与定位

`focus` 支持两种写法。

```js
// 字符串：正则源码，匹配 name 与 value
observe({ focus: "登录|提交" })
observe({ focus: "订单\\s*\\d{5}" })

// 对象：结构化条件，字段之间为 AND
observe({ focus: { role: "button", regex: "删除|编辑", flags: "i" } })
observe({ focus: { text: "订单 123" } })
observe({ focus: { role: "textbox" } })
observe({ focus: { interactive: true, visible: true } })
observe({ focus: { region: [0, 0, 1280, 800] } })  // 文档坐标
observe({ focus: { all: [{ role: "button" }, { not: { text: "取消" } }] } })
```

- 字符串是正则源码，圆括号、竖线、点号、星号等按正则语法解释。源码不超过 256 字符，flags 只允许 `i`、`m`、`s`。
- 匹配对象是可访问名与 value，适用于中文文案、按钮文字与表单项。
- `focus` 在全页索引上查询，离屏节点也会命中；结果中的 `box` 是视口坐标，`visible:false` 表示节点位于视口外。
- 分页由 `total`、`shown`、`next` 表示，下一页查询使用 `offset`；`depth:1` 为每个命中附带祖先与子节点。
- `focus` 是只读查询，不滚动页面；点击 `ref` 时才滚动到目标。
- `focus` 没有 CSS 选择器字段。对象里的字段是声明式条件，字段之间为 AND，`all`、`any`、`not` 用于组合条件，不接受 JavaScript。按 DOM 选择器批量读取使用 `ipsenav_extract` 的 `scope` 或只读 `eval`。
- 自定义脚本通过 `ipsenav_act {op:"eval", expression:"…", world:"isolated"}` 执行，只用于读取数据，不用于调用 `.click()`、修改 `value` 或写入 HTML。

### 定位方式的选择

1. **ref**：最新一次 `observe` 返回的 `e3` 等标识，速度和稳定性最好。
2. **selector**：页面存在稳定 id 或 name 时使用 `#submit` 等 CSS 选择器。
3. **role + name**：`{role:"button",name:"提交"}`。多匹配时取第一个可交互元素，`strict:true` 返回 `TARGET_AMBIGUOUS`。
4. **text**：启发式回退，优先寻找可交互控件，也可能命中标题或包裹层。`matches` 是不同目标的数量，不是包含该文本的元素数量。值为 1 以上时结果带 `candidates`，每条含可直接作为 `selector` 使用的 `path`。同名控件通过 `path` 点击，或重新 `observe({level:"compact"})` 取得 `ref`。
5. **point**：`{op:"click", point:[x,y]}`，用于 Canvas、视频、跨域 iframe 中的第三方组件等 DOM 无法触达的控件。坐标是顶层视口 CSS 像素；视口截图保持 1:1，可用 `ipsenav_screenshot` 量取。`observe({level:"thumb"})` 的图更小，坐标需除以 `image.scale`。坐标写在 `x` 与 `y` 字段会报 `INVALID_ARGUMENT`。

`click` 或 `fill` 的结果出现 `hint`、`covered:true` 或 `matches>1` 时，定位可能不精确。下一步可以取 `candidates[].path` 作为 `selector` 点击，或重新 `observe({level:"compact"})` 取得 `ref` 后重试；`eval` 内的 DOM 点击不属于替代方式。

### 跨域 iframe、封闭 shadow DOM 与 Canvas

`observe({level:"compact"})` 返回 `interactive:0` 而画面中存在按钮或验证码时，按以下顺序判断。

1. `frame.list` 列出同进程 iframe；`frame.select` 后重新 `observe`。跨域 iframe 可能不在列表中，只剩一个 `about:blank` 的 1×1 探针。
2. 只有探针或计数仍为 0 时，组件位于 OOPIF、封闭 shadow root 内的 iframe 或 Canvas 中。顶层 DOM 与 AX 树无法访问它，`eval` 也取不到跨域或封闭 shadow root 的内容。
3. 使用 `ipsenav_screenshot` 截取视口，不使用 `fullPage`，量出控件中心的视口坐标，再以 `ipsenav_act {op:"click", point:[x,y]}` 执行点击。该动作仍按拟人轨迹移动并发送真实按下与抬起。
4. 点击结果由 `waitFor`、`extract` 或再次截图核对。坐标随布局变化而失效，只适合一次性兜底，不写入固定脚本。

## forms · 填表、上传、键盘

- `fill` 接受 `ref` 或 `selector`，先点击、清空，再逐字输入，触发真实 `input` 与 `keydown` 事件。
- `text` 中的真换行会按一次回车。`{op:"fill",ref:"e1",text:"搜索词\n"}` 在一次调用中完成填入与提交；单行输入框会提交表单，`textarea` 与富文本会换行或换段。
- `text` 是 JSON 解码后的明文，不进行二次转义。JSON 中的 `\n` 到达工具时是换行，`\\` 是单个反斜杠。再套一层转义会多出反斜杠，或把 `C:\temp` 中的 `\t` 变成制表符。
  - 字面 `C:\temp` 在 JSON 中写作 `"C:\\temp"`，`text` 收到 `C:\temp`，页面得到同样的字符串。
  - 字面反斜杠加 `n` 在 JSON 中写作 `"\\n"`，`text` 收到 `\n` 两个字符，页面得到 `\n`，不触发回车。
- `"Enter"` 与 `"Tab"` 是字面字母。`key.text` 不把它们解释为键名，`text:"Enter"` 会在输入框中打出 E-n-t-e-r。按键名使用 `key.down` 与 `key.up`，例如 `{op:"key.down",key:"Tab"}`。
- `contenteditable` 与带工具栏的富文本编辑器中，Markdown 是普通字符，`**加粗**` 不会变成粗体，编辑器源码视图还可能把星号存成反斜杠转义。需要排版时先切换到编辑器自己的「源码 / Markdown」视图；`fill` 不渲染 Markdown。
- `upload` 通过 CDP 提交文件，例如 `{op:"upload",ref:"e3",files:["C:\\path\\a.pdf"]}`，不弹出系统文件选择器。
- 自定义下拉框与级联菜单的操作顺序是点击可见触发器、用 `observe({level:"compact"})` 查看选项、按 `ref` 点击。隐藏 input 的值不直接修改。
- `observe` 看不到的隐藏 `<input>` 通常是自定义控件的底层字段。操作对象是可见控件，文件上传由 `upload` 完成。
- 提交后可把等待条件放在同一次 `act` 中：`{op:"waitFor",selector:".toast"}`、`{op:"waitFor",text:"已保存"}`、`{op:"waitFor",expression:"window.__done"}` 或 `{op:"waitFor",networkIdle:true}`。

## read · 读数据

- `ipsenav_webfetch {url, focus}` 在一次调用中完成打开网页与返回命中，适合读取页面的一部分。
- `extract` 的模式为 `fields`、`table`、`links` 与 `text`，支持 `scope`、`limit` 与 `maxChars`，返回紧凑 JSON，不产生 `ref`。
- `eval` 只用于工具无法提供的数据，例如 `localStorage`、页面全局变量或少量计算。表达式返回小结果，`document.body.innerHTML` 不属于合适的返回内容。
- 大段正文、表格与链接列表优先通过 `extract` 读取，不使用 `observe semantic` 或截图让模型阅读。

## search · 搜索与可达性

- `ipsenav_search` 默认使用 `engine:"auto"`，依次尝试 bing、chinaso 中国搜索、brave、duckduckgo、ecosia 与 google。
- 2026-12 的验证网络位于中国大陆。bing 跳转到 cn.bing.com，与 chinaso 都能返回结果；brave、duckduckgo 连接超时，ecosia 重定向到 Bing 首页，google 连接被重置。其他网络的可用性不同，这些结果不是普适结论。用户点名引擎时才传 `engine`，此时只尝试该引擎。
- `auto` 跳过 10 分钟内失败过的引擎，全部引擎处于冷却时仍按原顺序重试，并把上次成功的引擎排在下一次首位。Bing 查询串用 `+` 分隔空格，不带 `count`；`limit` 只是上限，Bing 默认一页约 10 条。Brave 与 Ecosia 的解析器按公开页面结构编写，本次网络没有取得真实结果页，尚未端到端验证。
- 解析不到结果或页面打不开时，`auto` 尝试下一个引擎。被拦截的引擎不反复重试，拦截情况如实告知用户。
- 浏览器在导航前断开并已自动恢复时，错误为 `SESSION_LOST` 且 `executed:0`。`ipsenav_search` 与 `ipsenav_webfetch` 对这种情况自动重试一次，成功结果带 `recovered:true`。该结果不是引擎失败，不需要换引擎。错误写明「自动恢复后再次中断」时，保留原文并告知用户，不循环重试。
- 搜索结果全文通过 `ipsenav_webfetch` 打开对应 URL 读取。

## errors · 错误与下一步

| 现象或错误 | 含义 | 下一步 |
|---|---|---|
| `TARGET_GONE` 或「ref 已失效」 | 页面重渲染或 ref 过期 | 重新 `observe({level:"compact"})`，使用新 ref |
| `TARGET_NOT_FOUND` | selector、role 或 text 没有匹配 | 先用 `observe({focus:…})` 确认名称，不猜 selector |
| `TARGET_AMBIGUOUS` | 角色加名字多匹配 | 增加 `selector`，或 `observe compact` 后按 ref 点击 |
| 「需要 ref / selector / role+name / text / point」 | 目标参数缺失或写错 | 坐标使用 `{op:"click", point:[x,y]}`，其他情况补齐定位字段 |
| `UNSUPPORTED` 与跨进程 iframe | 父页面无法进入 OOPIF | 截图量坐标后使用 `point`，或由用户在该 frame 内操作 |
| `covered:true` 或点击后无变化 | 点到遮挡层或包裹层 | 处理弹层或滚动后按 ref 重试，并查看结果中的 `hint` |
| `TIMEOUT` | `waitFor` 条件未出现 | 检查条件，改用 `networkIdle` 或更长的 `timeout` |
| `DIALOG_BLOCKING` | 原生 alert 或 confirm 阻塞 | 第一步使用 `{op:"dialog",accept:true}` 处理 |
| `NO_SESSION` 或 `POPUP_MISSING` | 会话或扩展弹窗不存在 | 先 `ipsenav_session {action:"open"}`，或重新打开 `popup` |
| `PROFILE_BUSY` | profile 浏览器由绕过 profile 主机的进程持有，或删除仍被链接的 profile | 查看错误中的占用 PID 或链接会话；不并发重试同一名字；需要时用 `ipsenav_session {action:"open", profile:"…"}` 换一个名字，或等占用者关闭 |
| `STALE_REVISION` | `expectRevision` 与当前 profile revision 不一致，观察后页面已被其他会话改动 | 重新 `ipsenav_state` 或 `observe` 读取最新状态与 `revision`，确认页面变化后再操作；不要用旧 revision 重放 |
| 验证码或风控页 | 站点阻止自动化访问 | 不硬刷；如实告知用户，或通过 `ipsenav_login` 由用户亲自完成 |
| `SEARCH_UNAVAILABLE` | 所有尝试均无结果，信息中含各引擎原因 | 按原因更换 `engine`，或直接用 `ipsenav_webfetch` 打开结果页 |
| `SCRIPT_NOT_FOUND` 或 `SCRIPT_PARAM_MISSING` | 脚本名或参数不正确 | `ipsenav_script {action:"list"}` 查看可用脚本，补齐缺失参数 |
| `ASSERTION_FAILED` | `assert` 条件不成立，`checks` 含逐条 expected 与 actual | 检查 `actual`；渲染未完成时增加 `timeout`，页面确实异常时修正流程或页面 |
| `WORKSPACE_UNKNOWN` | 调用没有当前会话的工作区目录 | 不猜路径；在工作区会话中重试，仍然失败时告知用户 |
| `CONFIG_INVALID` | 工作区 `.ipsenav/config.json` 损坏或 `profileHome` 不合法 | 把错误中的文件与原因告知用户，由用户修正或删除；不静默覆盖 |

`ipsenav_act` 不自动重试。失败结果包含失败步骤的 `index` 与已执行步数；已执行的步骤不回滚，带副作用的操作不盲目重放。只有 `ipsenav_search` 与 `ipsenav_webfetch` 的只读导航会在 `executed:0` 的自动恢复后显式重试一次。

## frames · 标签页、iframe 与扩展

- 标签页操作包括 `tab.list`、`tab.open {url}`、`tab.switch {targetId}` 与 `tab.close {targetId}`。目标以 `targetId` 为准，不按 URL 推测。
- iframe 操作顺序是 `frame.list` 查找 frameId、`frame.select {frameId}` 进入、再执行 `observe` 与 `act`；`frame.select {frameId:"top"}` 返回顶层。跨域 iframe 即 OOPIF 可能不在 `frame.list` 中，只剩 `about:blank` 探针，此时使用截图与 `point`。
- 扩展列表由 `ipsenav_extension {action:"list"}` 返回，Chromium 下包含 `id` 与 `pages`。扩展页可作为标签打开，例如 `tab.open chrome-extension://<id>/popup.html`；工具栏弹窗使用 `{action:"popup",id}` 打开，失焦即关闭，需要时重新打开。Firefox 下的原生 WebExtension 安装、扩展页地址与弹窗不套用这套 `chrome-extension://` 流程。
- 扩展是可执行代码，只安装用户信任的来源。`chrome.commands` 快捷键、原生右键菜单与地址栏输入不在操作范围。

## login · 登录态

- `ipsenav_login` 只在用户明确提出登录请求后使用。
- `begin` 打开可见的临时窗口，由用户完成登录并回复。Chromium 使用无痕上下文，`commit` 读取 cookie 写进持久 profile；Firefox 克隆目标 profile，提交与取消行为见 `firefox` 章节。`cancel` 丢弃窗口或克隆。
- 密码不向用户索取，cookie 值不读取、不输出、不回显。

## firefox · Firefox 后端的优势与已知缺陷

- Firefox 后端当前只在 Linux x64 可用；Windows、macOS 与 Linux arm64 选择 `firefox` 或 `system-firefox` 会直接报平台限制，不查找、下载或启动 Firefox，模型应使用 Chromium 后端。Linux x64 上，`browser_mode` 或 `IPSENAV_BROWSER_MODE` 为 `firefox` 或 `system-firefox` 时，当前会话使用桌面 Firefox，`ipsenav_state` 返回的 `engine` 为 `firefox`。以下任务优先选择 Firefox 后端：验证页面在 Firefox 中的真实行为、使用 Firefox 原生 WebExtension、录制 Firefox 原生 WebM，或验证 Linux 私有 Xvfb 中的运行结果。
- Firefox 后端直接使用 WebDriver BiDi，不把命令翻译成 CDP。`click` 的 `clicks:2/3` 在一条动作链内完成，双击或三击直接使用 `clicks` 字段，不拆成多次 `click` 步骤。
- 显式输入法组合不可用，`key.text` 的 `mode:"ime"` 返回 `UNSUPPORTED`。输入最终文本使用默认 `commit` 或 `fast` 模式。任务必须验证 `compositionstart`、`compositionupdate` 或 `compositionend` 时，模型告知用户 Firefox 后端无法完成，建议由用户在可见窗口使用系统输入法，或由用户切换 Chromium 后端；模型不使用页面脚本伪造组合事件。
- 可信 HTML5 拖放不可用，`drag` 的 `mode:"html5"` 返回 `UNSUPPORTED`。画布、滑块或自定义指针拖拽使用默认 `drag`。任务必须验证 `drop` 或 `dataTransfer` 时，模型告知用户改用 Chromium 后端；模型不通过页面脚本派发 `DragEvent` 冒充真实拖放。
- Chrome 扩展不可直接安装。`.crx`、Web Store URL 与 32 位 Web Store ID 在 Firefox 下返回 `UNSUPPORTED`。`ipsenav_extension` 的扩展管理流程面向 Chromium；Firefox 原生 WebExtension 只能通过核心 `extensions.install` 使用本地已签名 XPI 或未打包目录。需要安装 Chrome 扩展时，模型说明需移植为 Firefox 扩展或由用户切换 Chromium 后端；`moz-extension://` 扩展页的顶层访问不默认开启，模型不假设该能力存在。
- 触摸会话由启动配置决定。普通 Firefox 会话调用 `viewport.set` 的 `device`、`mobile` 或 `touch` 返回 `UNSUPPORTED`，模型不重复重试，也不以 User-Agent 或页面脚本冒充触摸设备。宿主已设置 `IPSENAV_FIREFOX_TOUCH=1` 并重启运行时，或核心调用方已传 `touch:true` 时，`viewport.set` 可使用 5 个触点、`pointer: coarse` 与 `hover: none` 的会话；触点数量不能改为其他值，会话中不能切回鼠标主设备。任务需要动态切换设备或非 5 个触点时，建议用户切换 Chromium 后端。
- Firefox 登录窗口克隆目标 profile，提交时保留持久 Cookie、Partitioned 分区属性、localStorage 与 IndexedDB，取消不修改目标。该路径不适用 `replace`。非 Secure 的 session Cookie 转为 30 天后过期；仅剩 Secure 状态的 session Cookie 时提交返回 `UNSUPPORTED` 并保留窗口，结果中的 `skippedSecureSession` 表示未持久化的数量。模型据实说明哪些 Cookie 没有保留，不声称登录态完整；需要这类登录态时建议用户切换 Chromium 后端或在持久 Firefox profile 中手动登录。
- `navigator.webdriver` 在 Firefox 中保持为 `true`，没有可用的关闭开关，本仓库不注入伪装。模型不承诺隐藏自动化特征，也不以脚本改写该值冒充真实环境。
- Linux 私有 Xvfb 的 WebGL 由 Mesa llvmpipe 提供；封闭 shadow root 无法枚举，跨源 iframe 应切换到子 frame 上下文操作，Firefox 的完整辅助功能树依赖 classic 端点补全，截图 `scale` 只接受 1。遇到这些边界时，模型按 `errors` 与 `frames` 章节的替代路径处理；需要原生 GPU 渲染时使用 Linux 可见桌面或 Chromium。
- 需要显式输入法组合、可信 HTML5 拖放、Chrome 扩展或会话内动态切换设备时，模型建议用户改用 Chromium 后端，不自行改写 `browser_mode` 或 `IPSENAV_BROWSER_MODE`。

## scripts · 工作区脚本 .ipsenav/

工作区根目录下的 `.ipsenav/` 保存可复用脚本，`.Ipsenav` 同样被识别。扫描最多向下两层，跳过 `profiles`、`extensions`、`tmp`、`downloads`、`node_modules`、`.git` 与点开头的目录；`config.json`、`vault.json`、`ipsenav-login.json` 等运行时文件会被忽略。重复的多步流程保存为脚本后，下次通过一条 `run` 执行，无需逐次重放。

- `ipsenav_script {action:"list"}` 返回所有脚本的名字、说明与参数。
- `{action:"run", name:"…", params:{q:"…"}}` 执行脚本，`params` 按脚本声明校验。
- `{action:"save", name:"…", definition:{…}}` 保存脚本。同名文件已存在时需传 `overwrite:true`。`{action:"show"}` 返回全文，`{action:"remove"}` 删除脚本。

一个文件可以保存一个脚本，也可以使用 `{"scripts": {"名字": {…}}}` 集合，或顶层直接写“名字→脚本”的映射：

```json
{
  "description": "在 Bing 上搜索，把标题和链接读回来",
  "params": { "q": { "description": "关键词", "required": true } },
  "steps": [
    { "op": "navigate", "url": "https://www.bing.com/search?q={{q:plus}}" },
    { "op": "waitFor", "selector": "#b_results > li.b_algo", "timeout": 8000 }
  ],
  "extract": { "mode": "links", "scope": "#b_results", "limit": 10, "maxChars": 4000 }
}
```

- `steps` 使用 `ipsenav_act` 的动作原语。字符串中的 `{{q}}` 原样替换为参数，`{{q:enc}}` 做 URL 编码，空格为 `%20`；`{{q:plus}}` 把空格编码成 `+`。直接拼接 Bing 查询串时使用 `plus`，`%20` 可能让 Bing 误读查询。只需要搜索结果时优先使用 `ipsenav_search`。
- 步骤中可以使用 `{ "op": "assert", "text": "…" }` 与 `{ "op": "devtools", "action": "clear" }`。脚本自带成功判据，条件失败时 `run` 返回 `ASSERTION_FAILED`。
- 模板参数需在 `params` 中声明；引用未声明的参数会在保存时报错。
- `extract` 在全部步骤成功后自动执行，效果等于随后调用一次 `ipsenav_extract`。
- 保存前后都会校验 op 名、参数引用、名字与体积；无效脚本不会写入工作区，也不影响其他脚本。
- 脚本权限与 `ipsenav_act` 相同，包括 `eval` 读取数据、上传与打开标签页。来源不明的脚本先通过 `show` 查看；只运行自己编写或用户提供的脚本。

## assert · 断言、诊断与移动端

页面是否“看起来对”由 `assert` 变成可检查的步骤；页面底层的错误由 `devtools` 查看。

```js
ipsenav_act({ steps: [
  { op: "devtools", action: "clear" },                 // 从这一步起重新计数
  { op: "navigate", url: "https://example.com/post/1" },
  { op: "assert", url: "/post/1", title: "帖子", timeout: 5000 },
  { op: "assert", text: "发布成功", consoleErrors: 0, cspViolations: 0 },
  { op: "assert", count: { selector: ".comment", min: 1, max: 50 } }
]})
```

- `assert` 的条件包括 `text`、`absent`、`selector`、`count:{selector, eq|min|max}`、`url`、`urlRegex`、`title` 与 `expression`。计数上限包括 `consoleErrors`、`pageErrors`、`cspViolations` 与 `networkFailures`，含义为不超过给定数量。
- 计数只增不减，`{op:"devtools", action:"clear"}` 将其归零。判断一段操作是否引入新错误时，先归零再断言。
- 条件失败返回 `ASSERTION_FAILED`，CLI 下以非零状态退出，因此它同时是给 agent 的判定与 CI 入口。Ipsenav 不提供测试框架，断言就是这一步。
- `ipsenav_devtools` 的 `action` 包括 `summary`、`console`、`logs`、`network` 与 `clear`。`summary` 为默认值，返回计数与各少量条目；`console` 包含页面 JS 的 console 与未捕获异常；`logs` 是浏览器级日志，CSP 违规、被拦请求与弃用警告只出现在这里；`network` 返回失败与进行中的请求；`clear` 清零计数与缓冲。
- 检查“0 控制台错误、0 CSP 违规”时，`ipsenav_devtools {action:"logs"}` 返回明细，`assert {consoleErrors:0, cspViolations:0}` 给出判定；`ipsenav_state` 也包含 `counts`。

移动端视口通过 `{op:"viewport.set", device:"iphone-13"}` 设置，另有 `iphone-se`、`pixel-5`、`ipad-mini` 预设，用于同时设置视口、DPR 与 touch。需要连同 UA 一起更换时传 `userAgent:"…"`。布局宽度取决于页面自己的 viewport meta；缺少 meta 时为 980，不是设备宽度。`{op:"viewport.set", reset:true}` 恢复默认视口。

`assert` 与 `devtools` 不替代 `observe` 与 `extract`：它们判断页面有没有坏，内容读取由后两者完成。

## economy · 上下文与往返次数

- 多个页面动作合并在一次 `act` 中，`waitFor` 放在同一次调用里，减少往返。
- 观察优先使用 `focus` 与 `compact`，最后才使用 `outline` 或 `semantic`；整页重复观察的开销更高。
- 输出通过 `limit` 与 `maxChars` 压缩，大段内容使用 `extract`。
- 页面变化通过 `observe({base:上一次 snapshotId})` 只取差异。
- 点击效果优先由 `waitFor` 或 `extract` 核对，截图只在需要视觉判断时使用。
- DOM 看不到的控件先截图或取 thumb，再用 `point`；反复 `semantic` 或 `eval` 硬抓不产生新信息。
- 失败后先读取 `hint` 与 `error.code`。原样重试整段可能重复提交，带副作用的动作不自动重放。
- `text` 字符串无需手工转义：JSON 已解码，`\n` 是换行，`\\` 是单个反斜杠，详见 `forms` 章节。
- 同一套步骤需要重复执行时保存为脚本，使用方式见 `scripts` 章节。

## examples · 最小示例

```js
// 读取可能挡爬虫的页面，只取正文里的价格
ipsenav_webfetch({ url: "https://example.com/item/123", focus: "价格|¥|库存" })
// 搜索后打开第一条结果
ipsenav_search({ query: "ipsenav 浏览器", limit: 5 })
ipsenav_webfetch({ url: "<第一条的 url>", focus: "标题|作者|发布时间" })
// 查找登录表单
ipsenav_observe({ focus: { role: "textbox" } })
// 填邮箱与密码，提交并等待提示
ipsenav_act({ steps: [
  { op: "fill", ref: "e1", text: "me@example.com" },
  { op: "fill", ref: "e2", text: "…" },
  { op: "click", ref: "e3" },
  { op: "waitFor", selector: "[role=status]" }
]})
// 读取状态文本
ipsenav_extract({ mode: "text", scope: "[role=status]" })
```

DOM 中不可见、截图中可见的控件位于跨域 iframe 或 Canvas 时，先通过 `ipsenav_screenshot` 截取视口并量出控件中心的顶层视口 CSS 坐标，再执行 `ipsenav_act({ steps: [{ op: "click", point: [478, 341] }] })`。

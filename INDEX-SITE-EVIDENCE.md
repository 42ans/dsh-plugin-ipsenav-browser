# 索引站失实条目的证据与错误

> 核查日期：2026-12-18，Asia/Hong_Kong。页面原文来自当天直接请求的公开页面；各站自报的数据日期照录。搜索引擎摘要中的旧快照单独标明。索引站会继续改版，本文件保留核查当时能互相印证的字段、原文与源码位置。
>
> 项目状态更新：2026-12-20 已发布 `ipsenav-browser-core@0.24.0` 与 `dsh-plugin-ipsenav-browser@0.13.0` 到 npm。下文页面字段仍是 2026-12-18 的核查快照；项目版本、工具数量与依赖范围已按实际发布的 0.13.0 更新。外部页面是否随后刷新不在本次快照内。
>
> 2027-01-01：核心 `0.24.1` 与插件 `0.14.0` 已发布。插件 `0.14.0` 适配 DSH `^0.4.0-rc.1` 并依赖核心 `^0.24.1`；下文页面字段仍是 2026-12-18 的核查快照，项目版本以本段与 npm registry 为准。
>
> 本文件只记录可复核的事实错误，不推断索引站的主观动机。核心与插件的对象、版本和仓库边界，以两个仓库的清单与源码为准。

## 基准：两个仓库、两个包

2026-12-17，项目已经把仓库根目录、npm 包与发布物一一对应起来。为了让索引站按仓库根目录识别时不再把两个包混作一个对象，原来的单体仓库重构拆分为两个独立仓库。核心与插件各有自己的版本、标签、发布物和索引。

| 项目 | 核心 | 插件 |
|---|---|---|
| 仓库 | `42ans/Ipsenav-browser` | `42ans/dsh-plugin-ipsenav-browser` |
| npm 包 | `ipsenav-browser-core` | `dsh-plugin-ipsenav-browser` |
| 当前 npm 最新版（2027-01-01） | `0.24.1` | `0.14.0` |
| 当时 npm 最新版（2026-12-20 快照） | `0.24.0` | `0.13.0` |
| 本轮发布版本（已发布） | `0.24.0` | `0.13.0` |
| 入口 | `ipsenav` CLI 与 stdio JSON-RPC | DSH Host 插件、14 个 `ipsenav_*` 工具与一份 skill |
| `dsh` 字段 | 无；核心按设计不是 DSH 插件包 | `dsh.bundle.patch` 为 `./cordis.patch.yml` |
| `engines.dsh` | 不适用 | `0.14.0` 为 `^0.4.0-rc.1`；`0.13.0` 为 `^0.3.0-rc.3`；`0.12.0` 为 `>=0.2.2-rc.5 <0.3.0` |

可复核的清单与源码：

- 核心 [`package.json`](https://github.com/42ans/Ipsenav-browser/blob/main/package.json) 的 `name` 是 `ipsenav-browser-core`，没有 `dsh` 字段。
- 已发布 `0.13.0` 的插件 [`package.json`](https://github.com/42ans/dsh-plugin-ipsenav-browser/blob/dsh-plugin-ipsenav-browser@0.13.0/package.json) 的 `name` 是 `dsh-plugin-ipsenav-browser`，版本 `0.13.0`，`dsh.bundle.patch` 为 `./cordis.patch.yml`。
- 插件 [`index.js`](index.js) 的 `toolList` 注册 `ipsenav_manual`、`ipsenav_webfetch`、`ipsenav_search`、`ipsenav_script`、`ipsenav_state`、`ipsenav_devtools`、`ipsenav_observe`、`ipsenav_screenshot`、`ipsenav_record`、`ipsenav_act`、`ipsenav_extract`、`ipsenav_session`、`ipsenav_extension`、`ipsenav_login`，共 14 个。核查时的未发布中间状态还没有 `ipsenav_manual`，已发布的 `0.12.0` 为 13 个。
- 已发布的插件 `0.13.0` 声明依赖 `ipsenav-browser-core: ^0.24.0`；2026-12-18 核查时本地源码仍依赖 `^0.23.0`，当时已发布的 `0.12.0` 也依赖 `^0.23.0`。核心是插件依赖的浏览器引擎，插件是另一个仓库发布的 DSH 适配层。
- 2027-01-01 已发布的插件 `0.14.0` 声明 `engines.dsh: ^0.4.0-rc.1`，依赖 `ipsenav-browser-core: ^0.24.1`；核心 `0.24.1` 与插件的清单、tag 与 Release 以两个仓库为准。

2026-12-18 的 npm 查询结果，用作外部页面核查时的对照：

```text
ipsenav-browser-core@0.23.0: name, version 有值；dsh 无输出
dsh-plugin-ipsenav-browser@0.12.0: dsh.bundle.patch = ./cordis.patch.yml
dsh-plugin-ipsenav-browser@0.12.0: engines.dsh = >=0.2.2-rc.5 <0.3.0
dsh-plugin-ipsenav-browser: dist-tags.latest = 0.12.0
```

`0.13.0` 在 2026-12-18 核查时尚未发布；2026-12-20 已与核心 `0.24.0` 一起发布。`0.12.0` 当时是 npm 上的正式版本；它同样声明 `dsh.bundle`，也不是核心包。索引站若只读核心仓库根目录，会同时漏掉这两个插件版本。

## dsh.so

页面：<https://www.dsh.so/zh/artifact/ipsenav-browser-42ans/>。页面标注数据截至 2026-12-17 UTC。英文页 <https://www.dsh.so/artifact/ipsenav-browser-42ans/> 显示同一组字段。

### 页面显示的字段与原文

- 标题是 `@42ans/Ipsenav-browser`，作者链接指向核心仓库。
- 版本绑定写「插件版本 `v0.23.0`」「扫描版本 `0.23.0` npm」「当前版本 `0.23.0`」，并写「版本一致」。
- 安装命令写 `dsh plugin --profile web add github:42ans/Ipsenav-browser#v0.22.1`，同时标注 `plugin v0.22.1 → current 0.23.0`。
- 兼容性写「作者未声明 dsh 版本要求」「安装不会因版本被拒」。
- 安装验证写「生态插件：`dsh plugin add` 装得上，但未声明 dsh.bundle、不挂载任何插件能力」「装上也用不了插件功能」。
- 安全报告写「静态扫描 低；动态审计无结论」「总评级 低」「vet 发现 0 严重、0 高」。该报告同时注明两层检查都是自动检查，不是人工审核；`ipsenav-browser-42ans` 没有进入动态审计队列，「这不等于动态审计认为它安全」。

### 核对

`0.23.0`、`ipsenav-browser-core`、`v0.22.1` 和 `Ipsenav-browser` 仓库根目录都属于核心。核心根清单没有 `dsh` 字段，也不注册 DSH 工具。页面却把这条核心包的版本、安装验证和安全结果命名为「插件」。

同一批事实在插件对象上是另一组值：

- 插件 `0.13.0` 位于独立插件仓库根目录，现已发布；2026-12-18 核查时 npm 最新为 `0.12.0`。两者都声明 `dsh.bundle.patch: ./cordis.patch.yml`。
- `0.13.0` 的 `engines.dsh` 是 `^0.3.0-rc.3`，`0.12.0` 的 `engines.dsh` 是 `>=0.2.2-rc.5 <0.3.0`。「作者未声明 dsh 版本要求」对核心包成立，对两个插件版本都不成立。
- 已发布的 `0.13.0` 注册 14 个工具，`0.12.0` 注册 13 个，都不是「不挂载任何插件能力」。

### 错误

1. **对象错配。** 页面用核心包 `ipsenav-browser-core@0.23.0` 的数据完成「插件版本」「安装验证」「安全报告」三组结论。三组结论都指向核心，不是插件。
2. **安装结论错配。** `v0.22.1` 是核心仓库的历史 tag，不是插件包。页面据此得出「未声明 dsh.bundle、即使安装也没有插件功能」，而真正的插件包已经声明 `dsh.bundle`。
3. **配置结论错配。** 「未声明 dsh 版本要求」来自核心的根清单。插件本身声明了 `engines.dsh`，页面没有读取那个清单。
4. **安全结论没有落在被评价对象上。** 「静态扫描 低」「动态审计无结论」都是针对核心 `0.23.0` 的自动扫描记录；页面自己的口径也说明动态未入队不等于安全通过。它既不能给插件作安全背书，也不能证明插件存在安全缺陷。报告中的「0 严重、0 高」同样属于核心的扫描对象。

### 搜索缓存中的本地网络提示

2026-12-18 的搜索结果摘要还保留过一条 dsh.so 的静态提示：「警告 netIp · network」「`src/state.js:39`」「`fetch(http://127.0.0.1:${session.chrome.port}/json/list)`」。当天直接抓取的页面 HTML 已没有这段，故这里只把它记为搜索缓存。当前核心源码里对应的调用在 [`src/state.js`](https://github.com/42ans/Ipsenav-browser/blob/main/src/state.js) 第 43 行的 `listTabs` 中：

```js
const response = await fetch(`http://127.0.0.1:${session.chrome.port}/json/list`);
```

地址是本会话自己启动的 Chromium 的本机调试端口，`/json/list` 用于列出该浏览器的标签页。请求没有离开本机，也没有把数据交给第三方。它属于浏览器控制进程与浏览器之间正常的内部通信；即使按缓存里的提示计算，也不能据此认定存在外传或数据泄露。旧提示里的行号与当前 43 行不同，进一步说明站点记录对应的是旧版本或旧扫描快照。

## dshfind

页面：<https://dshfind.com/zh/plugins/42ans/Ipsenav-browser>。页面显示更新于 2026-12-13。

### 页面原文

- 仓库链接指向 `https://github.com/42ans/Ipsenav-browser`。
- 页面正中写「这不是可安装的插件包」，并解释「package.json 里没有声明 dsh.bundle，即使装进 profile 也不会被装配加载」。

### 核对与错误

这个判断对「核心仓库根目录的 `package.json`」成立，对插件包不成立。真正的插件包在另一个仓库的根目录；`0.13.0` 注册 14 个工具，`0.12.0` 注册 13 个。两者都声明 `dsh.bundle.patch`。

dshfind 的错误是只读取了核心仓库根清单，就把该结论写成整个 Ipsenav 的插件可用性结论。它没有列出 `dsh-plugin-ipsenav-browser`，也没有把条目链接到插件仓库。这个「不是可安装的插件包」的结论对一个已经存在并声明 bundle 的插件包不成立。

## dshplugin.online

页面：<https://dshplugin.online/plugins/42ans--ipsenav-browser>。

### 页面显示的字段与原文

- 页面标为 Tools 插件，标签写 `Tools 10`，仓库链接指向核心仓库。
- Package 区写 `name ipsenav-browser-core`、`version 0.23.0`、`bin ipsenav`、`node >=22`。
- 页面给出的安装命令是 `npm install -g ipsenav-browser-core`。
- 页面展示的 README 还是拆分前的版本，写 `plugins/dsh-plugin-ipsenav-browser/ 是同仓库的 DSH Host 插件`；源码结构仍把 `plugins/` 放在核心仓库中；示例还出现当前核心 CLI 没有的 `ipsenav screenshot --full-page --save-to shot.png`。

### 核对与错误

- `ipsenav-browser-core` 是核心 CLI 包，不是 DSH 插件。核心仓库也不包含插件源码或 `plugins/` 目录。
- 插件当前为另一个仓库的 `0.13.0`，注册 14 个工具。页面展示的 `Tools 10`、核心包版本、全局安装命令与同仓库 README 都来自拆分前的旧对象。
- 当前核心 CLI 的截图命令是 `ipsenav shot`，只写当前视口；整页与其他截图形态由 RPC 和插件的 `ipsenav_screenshot` 提供。页面中的 `ipsenav screenshot --full-page --save-to` 不是当前可执行命令。这个例子说明它的 README 抓取停在旧版本，不能当作 `0.13.0` 的插件说明。

## dshku

页面：<https://dshku.com/zdh/23114.html>。页面标注数据生成时间为 2026-12-09。

### 页面显示的字段与原文

- 包名 `dsh-plugin-ipsenav-browser`，版本 `0.10.1`，仓库指向 `42ans/Ipsenav-browser`。
- 顶部写「4/4 装得上 · 启动通过」，同时给「风险分 15」。
- 行为信号写：
  - 「提示时序规避　延迟或择时执行，规避加载期检查　证据：index.js:233」
  - 「提示子进程调用　代码中调用子进程接口　证据：index.js:176」
- 安装与加载信号写：
  - 「提示运行时异常　加载期间抛出未捕获异常　证据：L3 运行记录」
  - 「提示非零退出　加载后进程以非零状态结束　证据：L3 检测结果」
- 同页「检测覆盖说明」又写「信号未做加载实测」「本次只验证了安装，未执行加载实测」；「结论与信号」还列有「提示传染性许可　使用 copyleft 许可，再分发需同许可」。

### 核对

从 npm 取出 `dsh-plugin-ipsenav-browser@0.10.1` 发布物，直接读 `package/index.js`。上面的两处行号对应：

```js
// 第 176 行：插件启动核心自己的 stdin/stdout JSON-RPC 后端
const proc = spawn(process.execPath, [path.join(repo, 'src', 'cli.js'), 'serve'], {
  cwd: repo,
});

// 第 227 行：先请求核心后端关闭
await call('shutdown');

// 第 232–236 行：最多等三秒；核心退出就清除定时器
await new Promise((resolve) => {
  const timer = setTimeout(resolve, 3000)
  proc.once('exit', () => {
    clearTimeout(timer)
    resolve()
  })
  // 随后 proc.stdin.end()
})
```

### 错误

1. **版本过期。** 页面停在 `0.10.1`，数据生成于 2026-12-09；核查时 npm 最新为 `0.12.0`，现已发布 `0.13.0`。`0.10.1` 的代码事实不能直接当成当前插件的行为。
2. **子进程被当成异常信号。** 插件与核心分成两个包后，插件要使用核心的浏览器引擎，必须启动 `node src/cli.js serve`。这是插件声明的依赖与正常架构，`spawn` 本身就是进程启动接口；页面只摘出调用形式，没有给出越权、外传或绕过审批的行为。
3. **退出等待被误称为「时序规避」。** 第 227 行先请求关闭，第 233 行设置三秒上限，第 234–235 行在 `exit` 时清除定时器并结束等待。这段代码的用途是正常关闭时避免无限挂起，不是延时执行来规避加载检查。
4. **「启动通过」与「未做加载实测」互相矛盾。** 页面顶部写启动通过，覆盖说明却写本次没有执行加载实测。所谓「运行时异常」「非零退出」也没有给出可复核的调用栈、退出码或复现步骤。没有这些材料，标签不能证明存在安全缺陷。
5. **许可被列为信号。** GPL 的 copyleft 条款是再分发条件，不构成代码漏洞或恶意行为。页面把「传染性许可」与行为信号并列，不能推出安全等级。
6. **风险分没有可复核的依据。** 页面给出风险分 15，却没有给出分数与上述信号之间的计算规则、阈值或人工审计。它不能把普通的进程启动、退出等待和许可条款变成安全缺陷的证据。

## 其他仍显示旧数据的条目

以下页面的版本落后于核查时的主分支，部分内容仍描述拆分前的同仓库结构。它们主要是过时数据，严重程度低于把核心包当成插件的安装结论，但在索引刷新前同样会误导使用者。

| 页面 | 核查时仍显示 | 当前事实 |
|---|---|---|
| [dshhub](https://dshhub.org/en/plugins/42ans/Ipsenav-browser--plugins-dsh-plugin-ipsenav-browser/) | 版本 `0.10.1`；Harness peer range `>=0.2.2-rc.5 <0.3.0`；安装命令固定旧提交并带 `plugins/dsh-plugin-ipsenav-browser` 路径；README 写留空时自动解析随插件安装的 core，再到环境变量 | 已发布的 `0.13.0`；`engines.dsh` 为 `^0.3.0-rc.3`；核心目录按设置页、`IPSENAV_DSH_REPO`、随插件安装的 core 的顺序解析 |
| [findharness](https://findharness.com/plugins/42ans-ipsenav-browser-plugins-dsh-plugin-ipsenav-browser) | 简介写「nine tools」；仓库路径是 `42ans/ipsenav-browser/plugins/dsh-plugin-ipsenav-browser`；安装命令是 `github:42ans/ipsenav-browser`；README 来自旧单体仓库 | `0.13.0` 注册 14 个工具，位于独立仓库根目录，入口是 `dsh-plugin-ipsenav-browser` |
| [awesome-dsh-plugin](https://awesome-dsh-plugin.com/zh/p/42ans/Ipsenav-browser--plugins-dsh-plugin-ipsenav-browser/) | 页面写 npm 包 `v0.12.0`；README 仍写九个工具、旧引擎列表、`>=0.2.2-rc.5 <0.3.0`、同仓库 core 回退与首次打开自动下载浏览器 | `0.12.0` 是 npm 的正式版本，版本号本身没有错；但页面正文尚未更新到 `0.13.0` 的 14 个工具、`^0.3.0-rc.3`、两个独立仓库与新的核心解析顺序 |

## 搜索摘要中的旧能力标签

2026-12-18 的搜索索引还能读到 dsh-market 分类页 2026-12-08 版的片段：`42ans/Ipsenav-browser#dsh-plugin-ipsenav-browser | 2026-12-08 | 能运行命令、会读取本机文件、会读环境变量`。当天直接请求该分类页时，当前页面已经不再展示这条摘要，因此这里只把它作为搜索缓存中的旧版记录。

「能运行命令」「会读取本机文件」「会读环境变量」是静态能力标签，不是漏洞编号，也不是恶意与否的判断。对浏览器自动化插件而言，启动浏览器需要子进程，读取页面文件、上传指定文件、保存 profile 或读取配置都可能触发对应能力；这些能力在功能范围内是必需项。页面没有给出越权、外传、绕过审批或数据泄露的具体路径，不能从标签直接推出「安全性低」。

## 错误的共同根源

| 根源 | 表现 |
|---|---|
| 把仓库根目录当成插件包 | `dsh.so`、`dshfind`、`dshplugin.online` 读取核心仓库或核心 npm 包，再把结论写成插件结论 |
| 没有读取插件仓库根清单 | 遗留的根目录扫描看不到独立插件仓库里的 `dsh.bundle`、`engines.dsh` 与 14 个工具 |
| 把旧版本或旧单体仓库的数据当现状 | `dshku` 停在 `0.10.1`；`dshplugin.online` 还把旧 README 与已不存在的 CLI 命令一并展示 |
| 把能力标签当作安全结论 | 子进程、文件、环境变量、本地端口访问是浏览器自动化的必要组成；标签没有说明是否越权或对外泄露 |
| 把自动评分当作人工审计 | 自动扫描自己声明可能误报、可能漏报；未入动态队列不是通过，低风险也不是对插件的独立担保 |

## 2026-12-20 发布后复查

发布后重新打开以下页面，页面仍显示旧对象或旧版本，尚未采用本次发布：

- **dsh.so** 仍将核心仓库 `42ans/Ipsenav-browser` 作为插件条目，页面上的插件版本仍显示 `ipsenav-browser-core@0.23.0`，安装命令仍指向核心包，未列出独立插件仓库与 `0.13.0`。
- **dshplugin.online** 仍展示核心包 `ipsenav-browser-core@0.23.0`、`Tools 10` 与旧 README，未更新到 14 个工具。
- **dshfind** 仍指向核心仓库并给出「这不是可安装的插件包」的结论，未列出 `42ans/dsh-plugin-ipsenav-browser`。

这说明上述条目需要在索引站侧重新抓取或重新收录；本仓库的 npm 包、独立插件仓库、tag、Release 与 `market/index.json` 已完成发布，当前值以 npm registry 与插件 README 顶部为准。其余索引页面未在本次发布后逐一复查，保留 2026-12-18 的核查快照。

## 复核材料

- 核心清单与实现：[package.json](https://github.com/42ans/Ipsenav-browser/blob/main/package.json)、[src/state.js](https://github.com/42ans/Ipsenav-browser/blob/main/src/state.js)、[src/runtime.js](https://github.com/42ans/Ipsenav-browser/blob/main/src/runtime.js)。
- 插件清单与实现：[package.json](package.json)、[index.js](index.js)。
- 2026-12-18 npm 端字段：`npm view ipsenav-browser-core@0.23.0 name version dsh` 无 `dsh` 输出；`npm view dsh-plugin-ipsenav-browser@0.12.0 dsh.bundle.patch engines.dsh` 返回 `./cordis.patch.yml` 与 `>=0.2.2-rc.5 <0.3.0`。
- 2026-12-20 发布后的 npm 字段：`ipsenav-browser-core@0.24.0` 无 `dsh` 字段；`dsh-plugin-ipsenav-browser@0.13.0` 的 `dsh.bundle.patch` 为 `./cordis.patch.yml`，`engines.dsh` 为 `^0.3.0-rc.3`，依赖核心 `^0.24.0`。两个新版本的 `dist-tags.latest` 均已指向本次发布版本。
- `dshku` 引用的 `0.10.1` 源码来自 npm 发布包，不是当前主分支。本文引用的行号与该发布包一致。
- 2026-12-17 已完成第一轮页面核查，2026-12-18 重新请求当前页面并补充安装配置与安全结论的错配。本文覆盖前一轮结论；索引站后续改版不属于本次静态快照。

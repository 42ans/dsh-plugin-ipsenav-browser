# AGENTS

这个仓库只维护 **`dsh-plugin-ipsenav-browser`**：DeepSeek Harness 的 Host 插件、Client 设置页、随包 skill，以及 DSH 插件索引。

浏览器引擎在另一个仓库 [42ans/Ipsenav-browser](https://github.com/42ans/Ipsenav-browser)，npm 包名是 `ipsenav-browser-core`。插件不包含 CDP、输入、截图或 profile 实现，只通过 core 的 `node src/cli.js serve`（stdio JSON-RPC）驱动它。

本次拆仓的提交、验证与周末待办记在核心仓库的
[15-repository-split.md](https://github.com/42ans/Ipsenav-browser/blob/main/docs/15-repository-split.md)；压缩上下文后先读它。

## 边界

- 插件运行时只按这个顺序找 core：设置页的 `repo` → `IPSENAV_DSH_REPO` → 随插件安装的 `ipsenav-browser-core`。不要再加“同仓库的 core”回退，两个包已经分开。
- 第三方依赖只允许 `@deepseek-ai/schemastery` 与 `ipsenav-browser-core`。跨仓库升级 core 时，同时更新 `package.json` 的 `dependencies`、`package-lock.json` 与 `engines.dsh`（如果 DSH 兼容范围也变了）。
- `market/` 是本仓库自己的 DSH 插件索引；它的 `repository` 必须指向本仓库根目录，不要写 `directory`。
- `files` 白名单决定 npm 包内容：只发插件运行文件、assets、locale、skill、README 与 LICENSE。`docs/`、`test/`、`market/`、`package-lock.json` 不进包。
- 公开物不写本机绝对路径、Windows 用户名、临时目录实路径或凭据。凭据、登录态、`node_modules/`、`out/`、`*.log` 不入库。

## 本地验证

```sh
npm ci
npm test
npm pack --dry-run
```

测试不启动浏览器。`npm ci` 会安装锁定版本的 `ipsenav-browser-core` 与 schemastery；从源码用 `dsh plugin --profile <profile> add .` 安装前也要先跑 `npm ci`，因为目录安装是 `link:`，不会替插件装依赖。

版本、发版顺序、tag 与索引用法见 [docs/release.md](docs/release.md)。

## 许可

GPL-3.0-or-later。改动代码即表示同意按同一许可分发。

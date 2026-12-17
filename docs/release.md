# 发布

本仓库只发布 `dsh-plugin-ipsenav-browser`。浏览器引擎 `ipsenav-browser-core` 在另一个仓库 [42ans/Ipsenav-browser](https://github.com/42ans/Ipsenav-browser) 发布；插件通过 npm 依赖取得它。

拆仓的本地提交、验证与尚未完成的发布步骤见核心仓库的
[15-repository-split.md](https://github.com/42ans/Ipsenav-browser/blob/main/docs/15-repository-split.md)。

## 发布顺序

1. **需要新 core 时**：先在 [核心仓库](https://github.com/42ans/Ipsenav-browser) 升版本、发布 `ipsenav-browser-core`。没有发布新 core 就不要先把插件依赖改成那个版本。
2. 在本仓库把 `ipsenav-browser-core` 的依赖范围与锁文件对齐到已发布的 core 版本。
3. 在本仓库跑测试、检查打包清单。
4. 发布 `dsh-plugin-ipsenav-browser` 到 npm。
5. 打插件 tag、按需发 GitHub Release，再刷新 `market/index.json`。

只改插件且不需要新 core 时，可以跳过第 1 步。

## 改版本与 core 依赖

只升插件：

```sh
npm version <new-version> --no-git-tag-version
```

只改插件行为时也要改 `package.json` 和 `package-lock.json` 的版本；这条命令会一起更新，是否提交由维护者决定。

升级 core 依赖：

```sh
npm install ipsenav-browser-core@0.24.0
```

然后确认 `package.json` 里是 `^0.24.0`、`package-lock.json` 也锁定到 0.24.0。测试会比较 manifest 的依赖范围与锁文件里锁定的 core 版本；配置与运行时用例还需要已安装的依赖。若 DSH 兼容范围也变化，同步更新 `engines.dsh` 和插件索引的版本条目（索引的 `engines.dsh` 由构建脚本从 npm 元数据刷新）。

## 发布前检查

```sh
npm ci
npm test
npm pack --dry-run
git status --short
```

`npm ci` 必须通过，说明锁文件和 manifest 一致。`npm pack --dry-run` 的清单里应有 `index.js`、`act-result.js`、`search.js`、`scripts.js`、`client.js`、`cordis.patch.yml`、`locale/`、`icon.svg`、`assets/`、`skills/`、`README.md` 与 `LICENSE`；不应有 `docs/`、`test/`、`market/`、`node_modules/` 或 `package-lock.json`。

CI 在每次 push 与 pull request 上运行同样的 `npm ci`、`npm test`、`npm pack --dry-run`。

## npm

```sh
npm publish
```

发布前确认本机 npm 登录的是 `42ans`。账号开了安全密钥 2FA：`npm publish` 会返回 `EOTP` 和 `authUrl` / `doneUrl`，在浏览器里用安全密钥确认后，用 `doneUrl` 返回的一次性 token 执行 `npm publish --otp=<token>`；具体流程见核心仓库 [发布文档](https://github.com/42ans/Ipsenav-browser/blob/main/docs/14-release.md) 的 npm 一节。`202 Your package is being processed` 是异步处理中，等版本真出现在 registry 再判断。

验证产物：

```sh
npm view dsh-plugin-ipsenav-browser dist-tags.latest
npm view dsh-plugin-ipsenav-browser dist.tarball
```

插件依赖的 core 已经发布是安装前提：`npm i dsh-plugin-ipsenav-browser` 与 `dsh plugin add dsh-plugin-ipsenav-browser` 都会解析它的 `dependencies`。

## tag 与 GitHub Release

本仓库的 tag 使用带包名的形式，延续拆分前的三个插件 tag：

```sh
git tag -a "dsh-plugin-ipsenav-browser@0.13.0" -m "dsh-plugin-ipsenav-browser 0.13.0"
git push origin "dsh-plugin-ipsenav-browser@0.13.0"
```

拆分时，`0.10.0` / `0.10.1` / `0.12.0` 三个旧 tag 已在本仓库对应的只含插件内容的提交上重建（仍是 annotated tag）；核心仓库里的同名旧 tag 指向拆分前的 monorepo 提交，保留不动。拆分前的 GitHub Release 与附件也留在核心仓库作为历史记录。以后的插件 release 在本仓库发布，核心包的 tag 是 `v<core 版本>`，只在核心仓库出现。

需要离线安装附件时：

```sh
npm pack
gh release create "dsh-plugin-ipsenav-browser@0.13.0" dsh-plugin-ipsenav-browser-0.13.0.tgz --title "Ipsenav browser plugin 0.13.0"
```

## DSH 插件索引

索引就在本仓库的 `market/`，不随 npm 包发布；DSH 从静态 URL 读取：

```text
https://cdn.jsdelivr.net/gh/42ans/dsh-plugin-ipsenav-browser@main/market/index.json
```

GitHub Pages 的可选地址是 `https://42ans.github.io/dsh-plugin-ipsenav-browser/market/index.json`。旧的 `Ipsenav-browser` 地址不再指向新的索引。

每次发布 npm 后刷新 `versions`（按 npm 发布时间与 `engines.dsh` 重建）：

```sh
node market/build.mjs
node market/build.mjs --check
```

该脚本只改 `versions`；标题、描述、分类、关键词与 `repository` 仍手改。插件索引中的 `repository` 必须只有本仓库的 URL，不带 `directory`。

## 从源码安装与本地联调

从本仓库目录联调时先装依赖，再让 DSH 链接这个目录：

```sh
npm ci
dsh plugin --profile <profile> add .
```

目录安装是 `link:`，不会代为安装依赖，所以 `npm ci` 不能省。插件运行时会从自己的 `node_modules` 解析 `ipsenav-browser-core`。要使用另一个 core checkout，可在设置页填写「核心目录」或设置 `IPSENAV_DSH_REPO`，两者都优先于随插件安装的 core。

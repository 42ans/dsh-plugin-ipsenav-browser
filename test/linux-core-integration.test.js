/**
 * 可选的 Linux 真浏览器联调：用插件的工具定义驱动工作区里的核心。
 *
 * 设置 IPSENAV_TEST_CORE_REPO（核心源码目录）与 IPSENAV_TEST_CHROME（Linux
 * Chrome for Testing 可执行文件）后运行。普通 npm test 没有这两个变量时跳过，
 * 不要求发布中的 core 已经包含 Linux 支持。
 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import test from 'node:test'

const repo = process.env.IPSENAV_TEST_CORE_REPO
let chrome = process.env.IPSENAV_TEST_CHROME
if (!chrome && repo) {
  try {
    const runtime = await import(pathToFileURL(path.join(repo, 'src', 'runtime.js')).href)
    const pinned = await runtime.resolvePinnedChrome({ cacheDir: path.join(repo, '.ipsenav', 'cache') })
    chrome = pinned?.path
  } catch {
    chrome = undefined
  }
}
const skip = process.platform !== 'linux'
  || !repo
  || !chrome
  || !existsSync(path.join(repo, 'src', 'cli.js'))
  || !existsSync(chrome)

test('Linux 真核心：状态、导航、观察、截图与关闭都经过插件工具', { skip, timeout: 120000 }, async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'ipsenav-plugin-linux-'))
  const workspace = path.join(home, 'workspace')
  await mkdir(workspace, { recursive: true })
  const previous = { home: process.env.IPSENAV_HOME, chrome: process.env.IPSENAV_CHROME }
  process.env.IPSENAV_HOME = home
  process.env.IPSENAV_CHROME = chrome
  // CI 的 /tmp/.X11-unix 可写，不会走回退；WSLg 上显式允许本次测试用带 cookie 的 TCP 显示。
  process.env.IPSENAV_XVFB_TCP = '1'
  const plugin = await import('../index.js')
  const tools = new Map()
  let cleanup = null
  const ctx = {
    inject(names, callback) {
      if (names.includes('skills')) callback({ skills: { register() {} } })
    },
    effect(callback) {
      cleanup = callback()
    },
    on() {
      return () => {}
    },
    tools: {
      register(definition) {
        tools.set(definition.name, definition)
        return () => tools.delete(definition.name)
      },
    },
  }
  const values = {
    repo,
    profile: 'plugin-linux',
    mediaDir: path.join(home, 'media'),
    actTimeoutSeconds: 120,
    openOnStart: false,
  }
  const config = Object.fromEntries(Object.keys(values).map((key) => [key, { get: () => values[key] }]))
  plugin.apply(ctx, config)
  const exec = { agent: { session: { header: { cwd: workspace } } } }
  const call = (name, args = {}, context = exec) => tools.get(name).execute(args, context)
  let opened = false
  try {
    assert.equal(tools.size, 13, `工具数不对: ${[...tools.keys()].join(', ')}`)
    const initial = await call('ipsenav_state')
    opened = true
    assert.equal(initial.alive, true)

    const url = `data:text/html;charset=utf-8,${encodeURIComponent(
      '<!doctype html><title>Plugin Linux</title><button id="go">开始</button>',
    )}`
    const acted = await call('ipsenav_act', { steps: [{ op: 'navigate', url }] })
    assert.equal(acted.ok, true, JSON.stringify(acted.error))
    const observed = await call('ipsenav_observe', { level: 'outline' })
    assert.equal(observed.level, 'outline')
    assert.match(JSON.stringify(observed), /Plugin Linux|开始/)
    const extracted = await call('ipsenav_extract', { mode: 'text' })
    assert.match(JSON.stringify(extracted), /开始/)
    const devtools = await call('ipsenav_devtools', { action: 'summary' })
    assert.equal(typeof devtools, 'object')

    const state = await call('ipsenav_state')
    assert.match(state.url, /^data:text\/html/)
    const shot = await call('ipsenav_screenshot', { format: 'png' })
    assert.ok(shot.bytes > 100)
    const image = await readFile(shot.path)
    assert.equal(image.length, shot.bytes)

    const flow = {
      description: 'Linux 上层脚本联调',
      steps: [
        { op: 'navigate', url: `data:text/html;charset=utf-8,${encodeURIComponent(
          '<!doctype html><title>Script Flow</title><p id="out">script-ok</p>',
        )}` },
        { op: 'waitFor', selector: '#out', timeout: 2000 },
      ],
      extract: { mode: 'text', scope: '#out', maxChars: 500 },
    }
    const saved = await call('ipsenav_script', { action: 'save', name: 'linux-flow', definition: flow })
    assert.equal(saved.saved, true)
    assert.match(saved.file, /\.ipsenav\/linux-flow\.ipsenav$/)
    const listed = await call('ipsenav_script', { action: 'list' })
    assert.ok(listed.scripts.some((item) => item.name === 'linux-flow'))
    const shown = await call('ipsenav_script', { action: 'show', name: 'linux-flow' })
    assert.equal(shown.steps.length, 2)
    const ran = await call('ipsenav_script', { action: 'run', name: 'linux-flow' })
    assert.equal(ran.ok, true, JSON.stringify(ran.error))
    assert.match(JSON.stringify(ran.output), /script-ok/)
    const removed = await call('ipsenav_script', { action: 'remove', name: 'linux-flow' })
    assert.equal(removed.removed, true)
  } finally {
    if (opened) await call('ipsenav_session', { action: 'close' }).catch(() => {})
    cleanup?.()
    await new Promise((resolve) => setTimeout(resolve, 500))
    if (previous.home === undefined) delete process.env.IPSENAV_HOME
    else process.env.IPSENAV_HOME = previous.home
    if (previous.chrome === undefined) delete process.env.IPSENAV_CHROME
    else process.env.IPSENAV_CHROME = previous.chrome
    await rm(home, { recursive: true, force: true }).catch(() => {})
  }
})

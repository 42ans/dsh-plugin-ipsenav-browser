/**
 * 独立插件仓库的硬约束：
 * - 五个设置字段必须是 volatile，否则 settings.describe 投影不出 form；
 * - volatile 保存只重建运行时、不重挂插件：工具注销/重注册，且多次保存串行。
 *
 * 不启动浏览器、不连 CLI：createRuntime 在第一次 RPC 前不会 spawn 子进程。
 */
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import test from 'node:test'

// 先让 npm ci 装好 schemastery 与 core；这样配置与运行时用例才可执行。
let plugin
let skip
try {
  plugin = await import('../index.js')
} catch (error) {
  if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error
  skip = `插件依赖未安装：${error.message}`
}
const { Config, apply } = plugin ?? {}

const FIELDS = ['repo', 'profile', 'mediaDir', 'actTimeoutSeconds', 'openOnStart']
const SKILL_DESCRIPTION =
  '提供使用 Ipsenav 浏览器工具访问和操作网页、观察页面状态、核对结果与排查问题的方法。'
const TOOL_COUNT = 14

test('独立仓库：manifest、索引和双语显示名都指向插件自己', () => {
  const root = new URL('../', import.meta.url)
  const manifest = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
  const index = JSON.parse(readFileSync(new URL('market/index.json', root), 'utf8'))
  const zh = JSON.parse(readFileSync(new URL('locale/zh.json', root), 'utf8'))
  const en = JSON.parse(readFileSync(new URL('locale/en.json', root), 'utf8'))
  const repository = 'https://github.com/42ans/dsh-plugin-ipsenav-browser'

  assert.equal(manifest.name, 'dsh-plugin-ipsenav-browser')
  assert.equal(manifest.repository.url, `git+${repository}.git`)
  assert.equal(manifest.repository.directory, undefined, '独立仓库不能再指向前 monorepo 子目录')
  assert.equal(manifest.bugs.url, `${repository}/issues`)
  assert.equal(index.plugins[0].repository.url, repository)
  assert.equal(index.plugins[0].repository.directory, undefined)
  assert.equal(manifest.exports['./locale/*.json'], './locale/*.json')
  assert.ok(manifest.files.includes('locale/*.json'))
  assert.ok(manifest.files.includes('act-result.js'), 'act 结果分类模块必须随插件发布')
  assert.equal(zh.meta.title, 'Ipsenav 浏览器')
  assert.equal(en.meta.title, 'Ipsenav Browser')
  assert.match(en.meta.description, /Firefox on Linux x64/)
  assert.match(en.meta.description, /clones the target profile/)
  assert.match(zh.meta.description, /Linux x64/)
  assert.match(zh.meta.description, /克隆目标 profile/)
})

test('可发布：不设 private、声明 engines.dsh，依赖范围对齐锁定的 core', () => {
  const root = new URL('../', import.meta.url)
  const manifest = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
  const lock = JSON.parse(readFileSync(new URL('package-lock.json', root), 'utf8'))
  const coreVersion = lock.packages['node_modules/ipsenav-browser-core']?.version

  assert.equal(manifest.private, undefined, 'private 会让 npm publish 与 DSH 索引都跳过它')
  assert.ok(manifest.engines?.dsh, '没有 engines.dsh 时 DSH 只能退回检查 @deepseek-ai/dsh* peer')
  assert.equal(manifest.engines.dsh, '^0.4.0-rc.1', '接受 DSH 0.4.0-rc.1 与 0.4.x，不接受 0.3 或 0.5')
  assert.ok(manifest.engines?.node)
  // 跨仓库升级 core 时，package.json 与 lock 必须一起更新；CI 的 npm ci 还会再核对一次。
  assert.ok(coreVersion, '锁文件里必须有 ipsenav-browser-core')
  assert.equal(manifest.dependencies?.['ipsenav-browser-core'], `^${coreVersion}`)
  assert.equal(manifest.version, lock.version)
  assert.equal(manifest.version, lock.packages[''].version)
  assert.equal(manifest.dsh?.bundle?.patch, './cordis.patch.yml')
})

test('Config：设置字段全部是 volatile，默认值可解析', { skip }, () => {
  for (const field of FIELDS) {
    assert.equal(Config.dict[field].meta.volatile, true, `${field} 必须是 volatile`)
  }
  const value = Config({})
  assert.equal(value.repo.get(), '')
  assert.equal(value.profile.get(), 'work')
  assert.equal(value.mediaDir.get(), '')
  assert.equal(value.actTimeoutSeconds.get(), 180)
  assert.equal(value.openOnStart.get(), false)
})

test('skill：id 为 ipsenav，正文与注册文案一致', () => {
  const source = readFileSync(new URL('../skills/ipsenav/SKILL.md', import.meta.url), 'utf8')
  const frontmatter = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/)
  assert.ok(frontmatter, 'skill 需要 frontmatter')
  const field = (name) => frontmatter[1].match(new RegExp(`^${name}: (.*)$`, 'm'))?.[1]
  assert.equal(field('name'), 'ipsenav')
  assert.equal(field('description'), SKILL_DESCRIPTION)
  assert.doesNotMatch(SKILL_DESCRIPTION, /[你您()（）]/)
  assert.match(source, /用户调用 `ipsenav` 技能时，要求本次任务使用 Ipsenav 浏览器工具/)
  assert.match(source, /完整说明书由 `ipsenav_manual` 按章节提供/)
  assert.match(source, /无参数调用返回目录/)
  assert.doesNotMatch(source, /[你您（）]/)
  assert.doesNotMatch(source, /## focus ·/, '完整手册放在 manual/，skill 只保留调用要求与读取入口')
})

test('manual：章节可枚举、可单独读取，storage 覆盖主目录与 profile 优先级', async () => {
  const { loadManual, outlineManual, readManual } = await import('../manual.js')
  const manual = loadManual()
  assert.match(manual.title, /Ipsenav/)
  const source = readFileSync(new URL('../manual/ipsenav.md', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /[你您（）？！]/, '说明书采用第三人称信息式语言，不用括号、问句或感叹句')
  assert.doesNotMatch(source, /## 0\.|Playbook|一句话/, '指南不复述摘要或加载旧编号')
  const ids = manual.sections.map((section) => section.id)
  assert.deepEqual(ids, [
    'start', 'tools', 'storage', 'loop', 'focus', 'forms', 'read', 'search',
    'errors', 'frames', 'login', 'firefox', 'scripts', 'assert', 'economy', 'examples',
  ])
  assert.equal(new Set(ids).size, ids.length)
  const outline = outlineManual(manual)
  assert.equal(outline.sections.length, ids.length)
  assert.equal(Object.hasOwn(outline, 'content'), false)
  assert.ok(outline.hint.includes('ipsenav_manual'))
  assert.equal(readManual(manual, 'missing'), null)

  const storage = readManual(manual, 'storage')
  assert.equal(storage.id, 'storage')
  assert.match(storage.content, /IPSENAV_HOME/)
  assert.match(storage.content, /当前 DSH 会话的工作区目录/)
  assert.match(storage.content, /每个 DSH 会话仍使用自己的核心进程/)
  assert.match(storage.content, /profile 主机/)
  assert.match(storage.content, /PROFILE_BUSY/)
  assert.match(storage.content, /revision/)
  assert.match(storage.content, /expectRevision/)
  assert.match(storage.content, /STALE_REVISION/)
  assert.match(storage.content, /config\.json/)
  assert.match(storage.content, /profileHome/)
  assert.match(storage.content, /IPSENAV_PROFILE_HOME/)
  assert.match(storage.content, /环境变量/)
  assert.match(storage.content, /\.ipsenav\/profiles/)
  assert.match(storage.content, /包根/)
  assert.match(storage.content, /临时目录/)
  assert.match(storage.content, /browser_mode/)
  assert.match(storage.content, /IPSENAV_BROWSER_MODE/)
  assert.match(storage.content, /system-chrome/)
  assert.match(storage.content, /system-firefox/)
  assert.match(storage.content, /ipsenav up --firefox/)
  assert.match(storage.content, /`firefox`/)
  const firefox = readManual(manual, 'firefox')
  assert.equal(firefox.id, 'firefox')
  assert.match(firefox.content, /UNSUPPORTED/)
  assert.match(firefox.content, /skippedSecureSession/)
  assert.match(firefox.content, /navigator\.webdriver/)
  const tools = readManual(manual, 'tools')
  assert.match(tools.content, /ipsenav_manual/)
})

test('apply：volatile 保存重建运行时，工具不重复且卸载后清空', { skip }, async () => {
  const values = { repo: '', profile: 'work', mediaDir: '', actTimeoutSeconds: 180, openOnStart: false }
  const config = Object.fromEntries(FIELDS.map((key) => [key, { get: () => values[key] }]))

  const events = new Map()
  const active = new Set()
  const definitions = new Map()
  let removed = 0
  let skills = 0
  let skillRegistration = null
  let promptRegistration = null
  let cleanup = null

  const ctx = {
    inject(names, callback) {
      if (names.includes('skills')) {
        callback({
          skills: {
            register: (definition) => {
              skills += 1
              skillRegistration = definition
            },
          },
        })
      }
    },
    effect(callback) {
      cleanup = callback()
    },
    on(name, listener) {
      events.set(name, [...(events.get(name) ?? []), listener])
      return () => events.set(name, (events.get(name) ?? []).filter((item) => item !== listener))
    },
    systemPrompt: {
      section(definition) {
        promptRegistration = definition
        return () => {}
      },
    },
    tools: {
      register(definition) {
        active.add(definition.name)
        definitions.set(definition.name, definition)
        return () => {
          active.delete(definition.name)
          definitions.delete(definition.name)
          removed += 1
        }
      },
    },
  }
  const emit = (name) => {
    for (const listener of events.get(name) ?? []) listener()
  }
  const waitFor = async (predicate) => {
    for (let i = 0; i < 100; i += 1) {
      if (predicate()) return
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    throw new Error('等待 volatile 重建超时')
  }

  apply(ctx, config)
  assert.equal(active.size, TOOL_COUNT)
  assert.ok(active.has('ipsenav_manual'))
  assert.match(definitions.get('ipsenav_login').description, /copies cookies only/)
  assert.match(definitions.get('ipsenav_login').description, /clones the target profile/)
  assert.match(definitions.get('ipsenav_extension').description, /Firefox native WebExtensions/)
  assert.equal(skills, 1)
  assert.ok(plugin.inject.includes('systemPrompt'), '工具说明不依赖 skill 目录发现，需要 systemPrompt 注入')
  assert.equal(skillRegistration.name, 'ipsenav')
  assert.equal(skillRegistration.description, SKILL_DESCRIPTION)
  assert.equal(promptRegistration.name, 'tool:ipsenav')
  assert.equal(promptRegistration.interpolate, false)
  assert.match(promptRegistration.text, /网站前端/)
  assert.match(promptRegistration.text, /人机验证/)
  assert.match(promptRegistration.text, /403、429/)
  assert.match(promptRegistration.text, /截图留证、录屏/)
  assert.match(promptRegistration.text, /当前会话提供 Ipsenav 浏览器工具/)
  assert.match(promptRegistration.text, /大致流程/)
  assert.match(promptRegistration.text, /ipsenav_manual/)
  assert.match(promptRegistration.text, /第一次使用、参数不确定或需要确认配置与 profile 位置时，先获取目录/)
  assert.doesNotMatch(promptRegistration.text, /[你您（）]/)
  assert.equal((events.get('loader/volatile-update') ?? []).length, 1)

  const outline = await definitions.get('ipsenav_manual').execute({}, {})
  assert.ok(outline.sections.some((section) => section.id === 'storage'))
  const chapter = await definitions.get('ipsenav_manual').execute({ section: 'storage' }, {})
  assert.equal(chapter.id, 'storage')
  assert.match(chapter.content, /IPSENAV_PROFILE_HOME/)
  await assert.rejects(
    () => definitions.get('ipsenav_manual').execute({ section: 'no-such-section' }, {}),
    /INVALID_ARGUMENT.*可用章节/,
  )

  values.profile = 'alt'
  emit('loader/volatile-update')
  await waitFor(() => removed === TOOL_COUNT && active.size === TOOL_COUNT)

  // 连续两次保存必须排队，不能重叠成 26 个活动工具。
  values.actTimeoutSeconds = 240
  emit('loader/volatile-update')
  values.mediaDir = 'D:\\media'
  emit('loader/volatile-update')
  await waitFor(() => removed === TOOL_COUNT * 3 && active.size === TOOL_COUNT)
  assert.equal((events.get('loader/volatile-update') ?? []).length, 1)

  cleanup()
  await waitFor(() => active.size === 0)
  assert.equal(removed, TOOL_COUNT * 4)
})

test('工具调用自动把 IPSENAV_HOME 设为会话工作区，换工作区会重启核心', { skip, timeout: 30000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ipsenav-plugin-home-'))
  const repo = path.join(root, 'fake-core')
  const workspaceA = path.join(root, 'workspace-a')
  const workspaceB = path.join(root, 'workspace-b')
  const mediaDir = path.join(root, 'media')
  const logFile = path.join(root, 'spawns.ndjson')
  await mkdir(path.join(repo, 'src'), { recursive: true })
  await mkdir(workspaceA, { recursive: true })
  await mkdir(workspaceB, { recursive: true })
  await mkdir(path.join(workspaceA, '.ipsenav'), { recursive: true })
  await writeFile(
    path.join(workspaceA, '.ipsenav', 'config.json'),
    JSON.stringify({ profileHome: path.join(workspaceA, '.ipsenav', 'profiles') }),
    'utf8',
  )
  const fakeCore = [
    "import { appendFileSync } from 'node:fs'",
    "import readline from 'node:readline'",
    "const log = process.env.IPSENAV_TEST_FAKE_LOG",
    "appendFileSync(log, JSON.stringify({ home: process.env.IPSENAV_HOME ?? null }) + '\\n')",
    'const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })',
    "rl.on('line', (line) => {",
    '  const msg = JSON.parse(line)',
    '  let result = { ok: true }',
    "  if (msg.method === 'session.open') result = { sessionId: 'fake-session-' + process.pid }",
    "  if (msg.method === 'state') result = { alive: true, url: 'data:text/html,fake', tabs: [{ active: true, url: 'data:text/html,fake', title: 'fake' }] }",
    "  if (msg.method === 'shutdown') result = { closed: true }",
    "  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }) + '\\n')",
    "  if (msg.method === 'shutdown') { rl.close(); setTimeout(() => process.exit(0), 10) }",
    '})',
  ].join('\n')
  await writeFile(path.join(repo, 'src', 'cli.js'), fakeCore, 'utf8')

  const previous = {
    home: process.env.IPSENAV_HOME,
    log: process.env.IPSENAV_TEST_FAKE_LOG,
  }
  process.env.IPSENAV_HOME = path.join(root, 'host-home-should-not-win')
  process.env.IPSENAV_TEST_FAKE_LOG = logFile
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
    systemPrompt: { section: () => () => {} },
    tools: {
      register(definition) {
        tools.set(definition.name, definition)
        return () => tools.delete(definition.name)
      },
    },
  }
  const values = { repo, profile: 'work', mediaDir, actTimeoutSeconds: 30, openOnStart: false }
  const config = Object.fromEntries(FIELDS.map((key) => [key, { get: () => values[key] }]))
  plugin.apply(ctx, config)
  const execFor = (cwd) => ({ agent: { session: { header: { cwd } } } })
  try {
    const first = await tools.get('ipsenav_state').execute({}, execFor(workspaceA))
    assert.equal(first.alive, true)
    const listed = await tools.get('ipsenav_script').execute({ action: 'list' }, execFor(workspaceA))
    assert.deepEqual(listed.errors, [], '运行时 config.json 不应被当成脚本')
    const second = await tools.get('ipsenav_state').execute({}, execFor(workspaceB))
    assert.equal(second.alive, true)
    const spawns = (await readFile(logFile, 'utf8')).trim().split(/\r?\n/).map((line) => JSON.parse(line))
    assert.deepEqual(spawns.map((item) => item.home), [workspaceA, workspaceB])
    assert.notEqual(spawns[0].home, process.env.IPSENAV_HOME)
  } finally {
    cleanup?.()
    await new Promise((resolve) => setTimeout(resolve, 400))
    if (previous.home === undefined) delete process.env.IPSENAV_HOME
    else process.env.IPSENAV_HOME = previous.home
    if (previous.log === undefined) delete process.env.IPSENAV_TEST_FAKE_LOG
    else process.env.IPSENAV_TEST_FAKE_LOG = previous.log
    await rm(root, { recursive: true, force: true, maxRetries: 5 }).catch(() => {})
  }
})

test('不同 DSH 会话各自使用独立核心，互不停机，会话释放只关闭自己的核心', { skip, timeout: 30000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ipsenav-plugin-sessions-'))
  const repo = path.join(root, 'fake-core')
  const workspaceA = path.join(root, 'workspace-a')
  const workspaceB = path.join(root, 'workspace-b')
  const workspaceBusy = path.join(root, 'workspace-busy')
  const mediaDir = path.join(root, 'media')
  const logFile = path.join(root, 'events.ndjson')
  await mkdir(path.join(repo, 'src'), { recursive: true })
  await mkdir(workspaceA, { recursive: true })
  await mkdir(workspaceB, { recursive: true })
  await mkdir(workspaceBusy, { recursive: true })
  const fakeCore = [
    "import { appendFileSync } from 'node:fs'",
    "import readline from 'node:readline'",
    'const log = process.env.IPSENAV_TEST_FAKE_LOG',
    'const home = process.env.IPSENAV_HOME ?? null',
    'const pid = process.pid',
    "const record = (event) => appendFileSync(log, JSON.stringify({ event, home, pid }) + '\\n')",
    "record('start')",
    'const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })',
    "rl.on('line', (line) => {",
    '  const msg = JSON.parse(line)',
    '  const reply = (result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }) + "\\n")',
    "  if (msg.method === 'session.open') return reply({ sessionId: 'fake-session-' + pid })",
    "  if (msg.method === 'state' && home?.endsWith('busy')) return process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32000, message: 'profile \\\"work\\\" 正被占用', data: { code: 'PROFILE_BUSY' } } }) + '\\n')",
    "  if (msg.method === 'state') return reply({ alive: true, pid, url: 'data:text/html,fake', tabs: [{ active: true, url: 'data:text/html,fake', title: 'fake' }] })",
    "  if (msg.method === 'act') {",
    '    const result = { ok: true, executed: msg.params.steps.length, pid, steps: msg.params.steps.map((step, index) => ({ index, op: step.op, ok: true })) }',
    "    if (msg.params.steps.some((step) => step.op === 'navigate')) return setTimeout(() => reply(result), 600)",
    '    return reply(result)',
    '  }',
    "  if (msg.method === 'shutdown') {",
    "    record('shutdown')",
    '    reply({ closed: true })',
    '    rl.close()',
    '    setTimeout(() => process.exit(0), 10)',
    '    return',
    '  }',
    '  reply({ ok: true })',
    '})',
  ].join('\n')
  await writeFile(path.join(repo, 'src', 'cli.js'), fakeCore, 'utf8')

  const previous = { log: process.env.IPSENAV_TEST_FAKE_LOG }
  process.env.IPSENAV_TEST_FAKE_LOG = logFile
  const tools = new Map()
  const listeners = new Map()
  let cleanup = null
  const ctx = {
    inject(names, callback) {
      if (names.includes('skills')) callback({ skills: { register() {} } })
    },
    effect(callback) {
      cleanup = callback()
    },
    on(name, listener) {
      listeners.set(name, [...(listeners.get(name) ?? []), listener])
      return () => listeners.set(name, (listeners.get(name) ?? []).filter((item) => item !== listener))
    },
    systemPrompt: { section: () => () => {} },
    tools: {
      register(definition) {
        tools.set(definition.name, definition)
        return () => tools.delete(definition.name)
      },
    },
  }
  const values = { repo, profile: 'work', mediaDir, actTimeoutSeconds: 30, openOnStart: false }
  const config = Object.fromEntries(FIELDS.map((key) => [key, { get: () => values[key] }]))
  const execFor = (cwd, sessionId) => ({ agent: { session: { id: sessionId, header: { cwd } } } })
  const readEvents = async () => {
    try {
      const text = (await readFile(logFile, 'utf8')).trim()
      return text ? text.split(/\r?\n/).map((line) => JSON.parse(line)) : []
    } catch (error) {
      if (error?.code === 'ENOENT') return []
      throw error
    }
  }
  const waitFor = async (predicate, label) => {
    for (let i = 0; i < 200; i += 1) {
      if (await predicate()) return
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
    throw new Error(`等待超时：${label}`)
  }
  plugin.apply(ctx, config)
  try {
    // A 的导航故意比 B 的调用慢。旧实现由所有会话共用同一个运行时；B 换工作区会
    // 关掉 A 的 serve，A 随即收到 CLI_EXITED。独立运行时下两个调用都应成功。
    const pendingA = tools.get('ipsenav_act').execute(
      { steps: [{ op: 'navigate', url: 'data:text/html,a' }] },
      execFor(workspaceA, 'session-a'),
    )
    await waitFor(async () => (await readEvents()).filter((event) => event.event === 'start').length === 1, 'A 启动')
    const resultB = await tools.get('ipsenav_state').execute({}, execFor(workspaceB, 'session-b'))
    const resultA = await pendingA

    assert.equal(resultA.ok, true)
    assert.equal(resultB.alive, true)
    assert.notEqual(resultA.pid, resultB.pid, '两个 DSH 会话必须由不同的核心进程服务')
    const starts = (await readEvents()).filter((event) => event.event === 'start')
    assert.deepEqual(starts.map((event) => event.home).sort(), [workspaceA, workspaceB].sort())

    // DSH 会为关闭的会话发出 session/disposed；只释放该会话自己的核心进程。
    for (const listener of listeners.get('session/disposed') ?? []) listener({ id: 'session-a' })
    await waitFor(async () => (await readEvents()).some((event) => event.event === 'shutdown' && event.pid === resultA.pid), 'A 收尾')
    assert.equal(
      (await readEvents()).some((event) => event.event === 'shutdown' && event.pid === resultB.pid),
      false,
      '关闭 A 不能停掉 B 的核心',
    )
    const stillB = await tools.get('ipsenav_state').execute({}, execFor(workspaceB, 'session-b'))
    assert.equal(stillB.pid, resultB.pid)
    await assert.rejects(
      () => tools.get('ipsenav_state').execute({}, execFor(workspaceBusy, 'session-busy')),
      /\[PROFILE_BUSY\].*ipsenav_session \{action:"open", profile:"<另一个名字>"\}/,
    )
  } finally {
    cleanup?.()
    await new Promise((resolve) => setTimeout(resolve, 500))
    if (previous.log === undefined) delete process.env.IPSENAV_TEST_FAKE_LOG
    else process.env.IPSENAV_TEST_FAKE_LOG = previous.log
    await rm(root, { recursive: true, force: true, maxRetries: 5 }).catch(() => {})
  }
})

test('共享 profile：会话身份与 expectRevision 传给核心，profile 状态注入系统提示', { skip, timeout: 30000 }, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ipsenav-plugin-shared-'))
  const repo = path.join(root, 'fake-core')
  const workspace = path.join(root, 'workspace')
  const mediaDir = path.join(root, 'media')
  const logFile = path.join(root, 'events.ndjson')
  await mkdir(path.join(repo, 'src'), { recursive: true })
  await mkdir(workspace, { recursive: true })
  const fakeCore = [
    "import { appendFileSync } from 'node:fs'",
    "import readline from 'node:readline'",
    'const log = process.env.IPSENAV_TEST_FAKE_LOG',
    'const pid = process.pid',
    "const record = (event, data) => appendFileSync(log, JSON.stringify({ event, pid, ...data }) + '\\n')",
    'const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })',
    "rl.on('line', (line) => {",
    '  const msg = JSON.parse(line)',
    '  const reply = (result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }) + "\\n")',
    "  if (msg.method === 'session.open') {",
    "    record('open', { clientId: msg.params.clientId ?? null, clientLabel: msg.params.clientLabel ?? null, profile: msg.params.profile ?? null })",
    "    return reply({ sessionId: 'fake-' + pid, profile: { name: 'work', persistent: true }, revision: 0 })",
    '  }',
    "  if (msg.method === 'profile.status') {",
    "    return reply({",
    "      profile: 'work',",
    "      browser: { open: true, alive: true, url: 'https://example.test/page', title: 'Example', tabs: [{ url: 'https://example.test/page', title: 'Example', active: true }] },",
    '      revision: 7,',
    "      clients: [{ id: 'dsh-other', label: 'session-other' }],",
    "      changes: [{ revision: 7, by: { label: 'session-other' }, method: 'act', summary: 'act(click)' }],",
    '    })',
    '  }',
    "  if (msg.method === 'act') {",
    "    record('act', { sessionId: msg.params.sessionId ?? null, expectRevision: msg.params.expectRevision ?? null, stopOnError: msg.params.stopOnError ?? null })",
    '    return reply({ ok: true, executed: 1, steps: [{ index: 0, op: "click", ok: true }] })',
    '  }',
    "  if (msg.method === 'state') return reply({ alive: true, url: 'https://example.test/page', tabs: [{ active: true, url: 'https://example.test/page', title: 'Example' }] })",
    "  if (msg.method === 'shutdown') { reply({ closed: true }); rl.close(); setTimeout(() => process.exit(0), 10); return }",
    '  reply({ ok: true })',
    '})',
  ].join('\n')
  await writeFile(path.join(repo, 'src', 'cli.js'), fakeCore, 'utf8')

  const previous = { log: process.env.IPSENAV_TEST_FAKE_LOG }
  process.env.IPSENAV_TEST_FAKE_LOG = logFile
  const tools = new Map()
  let promptContext = null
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
    systemPrompt: {
      section() {
        return () => {}
      },
      context(definition) {
        promptContext = definition
        return () => {}
      },
    },
    tools: {
      register(definition) {
        tools.set(definition.name, definition)
        return () => tools.delete(definition.name)
      },
    },
  }
  const values = { repo, profile: 'work', mediaDir, actTimeoutSeconds: 30, openOnStart: false }
  const config = Object.fromEntries(FIELDS.map((key) => [key, { get: () => values[key] }]))
  const execFor = (sessionId) => ({ agent: { session: { id: sessionId, header: { cwd: workspace } } } })
  const readEvents = async () => {
    try {
      const text = (await readFile(logFile, 'utf8')).trim()
      return text ? text.split(/\r?\n/).map((line) => JSON.parse(line)) : []
    } catch (error) {
      if (error?.code === 'ENOENT') return []
      throw error
    }
  }
  const waitFor = async (predicate, label) => {
    for (let i = 0; i < 200; i += 1) {
      if (await predicate()) return
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    throw new Error(`等待超时：${label}`)
  }
  plugin.apply(ctx, config)
  try {
    assert.equal(promptContext?.name, 'ipsenav:profile')
    assert.equal(promptContext.required, true)
    assert.equal(promptContext.interpolate, false)
    assert.equal(promptContext.text({ session: { id: 'session-a' } }), '', '尚未链接时不注入')

    await tools.get('ipsenav_state').execute({}, execFor('session-a'))
    await waitFor(
      () => /session-other/.test(promptContext.text({ session: { id: 'session-a' } })),
      'profile 状态注入',
    )
    const injected = promptContext.text({ session: { id: 'session-a' } })
    assert.match(injected, /profile `work`/)
    assert.match(injected, /session-other/)
    assert.match(injected, /revision 7/)
    assert.match(injected, /expectRevision/)
    assert.equal(promptContext.text({ session: { id: 'session-b' } }), '', '另一个未链接会话不应看到该状态')

    await tools.get('ipsenav_state').execute({}, execFor('session-b'))
    const beforeAct = await tools.get('ipsenav_act').execute(
      { steps: [{ op: 'click', selector: '#x' }], expectRevision: 5 },
      execFor('session-a'),
    )
    assert.equal(beforeAct.ok, true)
    const events = await readEvents()
    const opens = events.filter((event) => event.event === 'open')
    assert.equal(opens.length, 2)
    assert.notEqual(opens[0].clientId, opens[1].clientId, '不同 DSH 会话是不同的客户端')
    assert.match(opens[0].clientId, /^dsh-[0-9a-f]{10}$/)
    assert.match(opens[0].clientLabel, /^session-[0-9a-f]{6}$/)
    const act = events.find((event) => event.event === 'act')
    assert.equal(act.expectRevision, 5, 'expectRevision 必须原样传给核心')
    assert.equal(act.stopOnError, true)
  } finally {
    cleanup?.()
    await new Promise((resolve) => setTimeout(resolve, 400))
    if (previous.log === undefined) delete process.env.IPSENAV_TEST_FAKE_LOG
    else process.env.IPSENAV_TEST_FAKE_LOG = previous.log
    await rm(root, { recursive: true, force: true, maxRetries: 5 }).catch(() => {})
  }
})

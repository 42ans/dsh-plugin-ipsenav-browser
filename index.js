/**
 * Ipsenav 浏览器插件（DSH Host 插件，包名 dsh-plugin-ipsenav-browser）。
 *
 * Copyright (C) 2026 42ANS WORKSHOP
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * 十四个面向模型的工具：`ipsenav_manual` 读取随包说明书，其余十三个通过
 * `node src/cli.js serve` 的 stdio NDJSON JSON-RPC 驱动：
 *   ipsenav_webfetch / ipsenav_search / ipsenav_script                ← 网页获取与复用脚本
 *   ipsenav_state / ipsenav_devtools / ipsenav_observe / ipsenav_screenshot / ipsenav_record
 *   ipsenav_act / ipsenav_extract / ipsenav_session / ipsenav_extension / ipsenav_login
 * 每次浏览器工具调用都把核心的 IPSENAV_HOME 指向当前工作区；说明书由系统提示
 * 告知入口，模型再调用 ipsenav_manual 按章节读取，工具描述只留路由信息。
 *
 * 设计约束（第一版）：
 * - 一个插件进程一个浏览器会话，首次调用时惰性 open，之后复用；
 * - 普通会话走 Ipsenav 默认的隔离桌面（不可见）；
 * - 登录窗口可见且临时：Chromium 使用无痕上下文并只导 cookie，Linux x64 Firefox 克隆目标 profile；两条路径都不读密码；
 * - 录屏在同一个浏览器里开一个离屏窗口做编码，不新增用户可见标签（D33）；
 * - act 不自动重试：重放可能重复提交。
 *
 * 说明：本包以「链接的工作区目录」安装，裸导入 `@deepseek-ai/dsh-tools` 解析不到，
 * 所以这里直接写原始的 ToolDefinition（`parameters` 用受支持的 JSON Schema 子集）；
 * 第三方依赖只有 schemastery（设置页字段的 schema）。
 */

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import z from '@deepseek-ai/schemastery'
import {
  SCRIPT_DIR_NAMES,
  SCRIPT_EXTENSIONS,
  ScriptError,
  normalizeScriptName,
  parseScriptDocument,
  renderScript,
  resolveParams,
  serializeScript,
  summarizeScript,
  validateScript,
} from './scripts.js'
import { createSearch } from './search.js'
import { actFailureMessage, sessionRecoveredBeforeStep } from './act-result.js'
import { loadManual, outlineManual, readManual } from './manual.js'

export const name = 'ipsenav-browser'
export const inject = ['tools', 'systemPrompt']

/**
 * 设置页保存的字段。空字符串表示「跟随自动检测或环境变量」，
 * 这样已有的 IPSENAV_DSH_* 配置不会被设置页悄悄覆盖。
 */
export const Config = z.object({
  repo: z.string().default('').volatile().description('ipsenav-browser-core 所在目录的绝对路径。留空时先读 IPSENAV_DSH_REPO，再使用随插件安装的 core。'),
  profile: z.string().default('work').volatile().description('默认浏览器 Profile 名称。登录态与扩展数据保存在这个 Profile 里。'),
  mediaDir: z.string().default('').volatile().description('截图与录屏的保存目录。留空时使用 IPSENAV_DSH_MEDIA_DIR 或系统临时目录下的 ipsenav-dsh。'),
  actTimeoutSeconds: z.natural().min(10).max(600).default(180).volatile().description('单次 ipsenav_act 的超时时间，单位秒，默认 180。'),
    openOnStart: z.boolean().default(false).volatile().description('开启后，首次工具调用确定工作区，再在后台预先打开浏览器会话；默认关闭。'),
})

const DEFAULT_PROFILE = 'work'
const CORE_PACKAGE = 'ipsenav-browser-core'

/** DSH 会话的稳定匿名标识：其他会话只能看到短标签，看不到完整会话 id。 */
function clientIdentityOf(exec) {
  const raw = exec?.agent?.session?.id ?? exec?.agent?.sessionId
  const source = typeof raw === 'string' && raw ? raw : 'default'
  const digest = createHash('sha1').update(source).digest('hex').slice(0, 10)
  return {
    clientId: `dsh-${digest}`,
    clientLabel: raw ? `session-${digest.slice(0, 6)}` : 'session-default',
  }
}

const requireFromPlugin = createRequire(import.meta.url)

/** 读取一个可能被 schemastery 包装成 volatile 引用的字段。 */
function fieldValue(field) {
  return field && typeof field.get === 'function' ? field.get() : field
}

/** 随插件安装的 core：npm 装的插件会把它作为依赖带下来。 */
function installedCore() {
  try {
    return path.dirname(requireFromPlugin.resolve(`${CORE_PACKAGE}/package.json`))
  } catch {
    return null
  }
}

/**
 * 设置值 > 环境变量 > 随插件安装的 core。
 * 都找不到时返回空串：调用工具时报 CORE_NOT_FOUND，而不是去猜一个路径。
 */
function resolveRepo(config) {
  const value = fieldValue(config.repo)
  const explicit = typeof value === 'string' ? value.trim() : ''
  if (explicit) return explicit
  if (process.env.IPSENAV_DSH_REPO) return process.env.IPSENAV_DSH_REPO
  return installedCore() ?? ''
}

/** core 找不到时的统一报错：告诉用户缺什么、怎么补。 */
function coreMissingError() {
  return Object.assign(
    new Error(
      `找不到 ${CORE_PACKAGE}：插件没有在本机解析到这个包，也没有配置核心目录。`
      + '重新安装插件（会带上 core 依赖），或在插件设置页填写「核心目录」、设置环境变量 IPSENAV_DSH_REPO。',
    ),
    { code: 'CORE_NOT_FOUND' },
  )
}

function resolveProfile(config) {
  const value = fieldValue(config.profile)
  return (typeof value === 'string' ? value.trim() : '') || process.env.IPSENAV_DSH_PROFILE || DEFAULT_PROFILE
}

function resolveMediaDir(config) {
  const value = fieldValue(config.mediaDir)
  return (typeof value === 'string' ? value.trim() : '') || process.env.IPSENAV_DSH_MEDIA_DIR || path.join(os.tmpdir(), 'ipsenav-dsh')
}

function resolveActTimeoutMs(config) {
  const value = Number(fieldValue(config.actTimeoutSeconds))
  return (Number.isFinite(value) ? value : 180) * 1000
}

function resolveOpenOnStart(config) {
  return fieldValue(config.openOnStart) === true
}

/** `ipsenav` 是显式调用入口；完整手册位于 manual/，由 ipsenav_manual 按章节读取。 */
const SKILL_NAME = 'ipsenav'
const SKILL_DIR = fileURLToPath(new URL('./skills/ipsenav/', import.meta.url))
const SKILL_DESCRIPTION =
  '提供使用 Ipsenav 浏览器工具访问和操作网页、观察页面状态、核对结果与排查问题的方法。'

const GUIDANCE_TEXT =
  '当前会话提供 Ipsenav 浏览器工具，工具名以 `ipsenav_` 开头。'
  + '适用任务包括网站前端开发、验收与全量测试，可能触发人机验证、需要登录或交互的网站，'
  + '提交表单、下载文件等改变站点状态的网络操作，内置 web_fetch 或 web_search 返回 403、429、验证码、登录页、空壳或截断内容，'
  + '以及核对页面显示、截图留证、录屏、检查控制台或网络失败与复用登录状态。'
  + '只读取公开且无需渲染的文本时不需要启动浏览器。'
  + '大致流程：`ipsenav_webfetch` 或 `ipsenav_observe` 取得节点和 ref，`ipsenav_act` 执行操作，'
  + '`ipsenav_extract` 读取数据，`assert` 或 `ipsenav_devtools` 核对结果；`ipsenav_webfetch` 的 `focus` 为必填参数。'
  + '完整说明书由 `ipsenav_manual` 按章节提供，不占用每次请求的上下文。'
  + '第一次使用、参数不确定或需要确认配置与 profile 位置时，先获取目录，再读取相关章节。'
  + '一个命名 profile 对应核心持有的唯一浏览器，多个 DSH 会话可以同时链接并操作它；'
  + '链接状态会注入上下文，其他会话写入后旧 ref 失效，模型可重新 observe 或用带 expectRevision 的 ipsenav_act 检测冲突。'
const GUIDANCE_ORDER = 3050

const MAX_TEXT = 60000
const CALL_TIMEOUT_MS = 60000

/** 脚本名与工具名冲突会让模型分不清"工具还是脚本"，直接禁止。 */
const RESERVED_SCRIPT_NAMES = new Set([
  'ipsenav_webfetch', 'ipsenav_search', 'ipsenav_script', 'ipsenav_state', 'ipsenav_devtools',
  'ipsenav_observe', 'ipsenav_screenshot', 'ipsenav_record', 'ipsenav_act', 'ipsenav_extract',
  'ipsenav_session', 'ipsenav_extension', 'ipsenav_login', 'list', 'run', 'save', 'show', 'remove',
])

/** 不当作脚本的运行时文件：核心会往 `.ipsenav/` 里写这些。 */
const RESERVED_SCRIPT_FILES = new Set(['config.json', 'vault.json', 'ipsenav-login.json', 'state.json', 'lock.json', 'history.json'])

/** 递归找脚本时跳过的目录：核心运行态（profiles / extensions / tmp / downloads）。 */
const SCRIPT_SKIP_DIRS = new Set(['profiles', 'extensions', 'tmp', 'downloads', 'node_modules', '.git'])

const SCRIPT_SCAN_DEPTH = 2

function clampInt(value, min, max, fallback) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(number)))
}

/* ------------------------------------------------------------------ *
 * 工作区脚本：定位、扫描、写入
 * ------------------------------------------------------------------ */

/** 工作区 = 当前 DSH 会话的 cwd；拿不到时退回宿主进程目录。 */
function workspaceOf(exec) {
  const cwd = exec?.agent?.session?.header?.cwd
  if (typeof cwd === 'string' && cwd.trim()) return path.resolve(cwd)
  const fallback = process.cwd()
  return fallback && path.isAbsolute(fallback) ? fallback : null
}

function scriptDirIn(root) {
  for (const name of SCRIPT_DIR_NAMES) {
    const candidate = path.join(root, name)
    if (existsSync(candidate)) return candidate
  }
  return path.join(root, SCRIPT_DIR_NAMES[0])
}

/** 递归收集脚本文件；只往 `scripts/` 这种普通子目录里下一层，不进运行态目录。 */
function collectScriptFiles(dir, depth, out) {
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (depth <= 0 || SCRIPT_SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue
      collectScriptFiles(full, depth - 1, out)
      continue
    }
    if (!entry.isFile()) continue
    if (RESERVED_SCRIPT_FILES.has(entry.name.toLowerCase())) continue
    if (!SCRIPT_EXTENSIONS.some((ext) => entry.name.toLowerCase().endsWith(ext))) continue
    out.push(full)
  }
}

/**
 * 读一个工作区里所有脚本。返回 `{dir, scripts, errors}`：
 * 坏文件不影响好文件，错误单独报给模型（带上文件名和原因）。
 */
function loadWorkspaceScripts(root) {
  const dir = scriptDirIn(root)
  const scripts = []
  const errors = []
  const seen = new Map()
  if (!existsSync(dir)) return { dir, scripts, errors }

  const files = []
  collectScriptFiles(dir, SCRIPT_SCAN_DEPTH, files)
  for (const file of files) {
    const relative = path.relative(root, file).split(path.sep).join('/')
    let text
    try {
      if (statSync(file).size > 128 * 1024) {
        errors.push({ file: relative, code: 'SCRIPT_TOO_LARGE', message: '超过 128 KB' })
        continue
      }
      text = readFileSync(file, 'utf8')
    } catch (error) {
      errors.push({ file: relative, code: 'SCRIPT_UNREADABLE', message: String(error?.message ?? error) })
      continue
    }
    const parsed = parseScriptDocument(text, { file: relative, fallbackName: path.basename(file).replace(/\.(ipsenav|json)$/i, '') })
    for (const script of parsed.scripts) {
      if (RESERVED_SCRIPT_NAMES.has(script.name)) {
        errors.push({ file: relative, code: 'SCRIPT_NAME_RESERVED', message: `${script.name} 与工具名冲突，换一个` })
        continue
      }
      if (seen.has(script.name)) {
        errors.push({ file: relative, code: 'SCRIPT_DUPLICATE', message: `${script.name} 已在 ${seen.get(script.name)} 里定义` })
        continue
      }
      seen.set(script.name, relative)
      scripts.push({ ...script, file: relative })
    }
    errors.push(...parsed.errors)
  }
  return { dir, scripts, errors }
}

function findScriptFile(root, name) {
  const dir = scriptDirIn(root)
  if (!existsSync(dir)) return null
  const files = []
  collectScriptFiles(dir, SCRIPT_SCAN_DEPTH, files)
  for (const file of files) {
    try {
      const text = readFileSync(file, 'utf8')
      const parsed = parseScriptDocument(text, { file, fallbackName: path.basename(file).replace(/\.(ipsenav|json)$/i, '') })
      if (parsed.scripts.some((script) => script.name === name)) return { file, dir }
    } catch {
      // 坏文件跳过：删除时也不能因为别的文件坏了就失败
    }
  }
  return null
}

function safeRelative(root, target) {
  return path.relative(root, target).split(path.sep).join('/')
}

function mediaPath(dir, kind, extension) {
  // 到毫秒，避免同一秒里连续两次截图/录屏互相覆盖。
  const stamp = new Date().toISOString().slice(0, 23).replace('T', '-').replace(/:/g, '')
  return path.join(dir, `${kind}-${stamp}.${extension}`)
}

/* ------------------------------------------------------------------ *
 * NDJSON JSON-RPC 客户端
 * ------------------------------------------------------------------ */

function createRpc(repo) {
  let child = null
  /** 核心进程的 IPSENAV_HOME；启动前由当前 DSH 工作区设置。 */
  let home = null
  let nextId = 1
  let stderrTail = ''
  const pending = new Map()

  function rejectAll(error) {
    for (const entry of pending.values()) entry.reject(error)
    pending.clear()
  }

  function onLine(line) {
    const text = line.trim()
    if (!text) return
    let message
    try {
      message = JSON.parse(text)
    } catch {
      return // 非协议输出（理论上没有）：忽略，不打断管道
    }
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id)
    if (message.error) {
      const error = new Error(message.error.message || 'Ipsenav RPC 失败')
      const code = message.error.data?.code
      if (typeof code === 'string') error.code = code
      entry.reject(error)
      return
    }
    entry.resolve(message.result)
  }

  function start() {
    if (child) return child
    if (!repo) throw coreMissingError()
    if (!home) {
      throw Object.assign(
        new Error('还没有确定当前会话的工作区目录，无法启动 Ipsenav 核心'),
        { code: 'WORKSPACE_UNKNOWN' },
      )
    }
    const env = { ...process.env, IPSENAV_HOME: home }
    const proc = spawn(process.execPath, [path.join(repo, 'src', 'cli.js'), 'serve'], {
      cwd: repo,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      env,
    })
    child = proc
    stderrTail = ''
    proc.stdout.setEncoding('utf8')
    createInterface({ input: proc.stdout, crlfDelay: Infinity }).on('line', onLine)
    proc.stderr.setEncoding('utf8')
    proc.stderr.on('data', (chunk) => {
      stderrTail = (stderrTail + chunk).slice(-4000)
    })
    // 子进程退出后管道写会 EPIPE；不要让未处理的 error 事件带崩宿主。
    proc.stdin.on('error', () => {})
    proc.on('error', (error) => {
      child = null
      rejectAll(error)
    })
    proc.on('exit', (code, signal) => {
      child = null
      const detail = stderrTail.trim()
      const error = new Error(
        `ipsenav serve 已退出（code=${code ?? '-'}${signal ? `, signal=${signal}` : ''}）${detail ? `：${detail}` : ''}`,
      )
      error.code = 'CLI_EXITED'
      rejectAll(error)
    })
    return proc
  }

  function call(method, params = {}) {
    const proc = start()
    const id = nextId++
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      try {
        proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
      } catch (error) {
        pending.delete(id)
        reject(error)
      }
    })
  }

  /** 先 shutdown 让浏览器正常收尾，再让子进程退出；超时就强杀。 */
  async function stop() {
    const proc = child
    if (!proc) return
    try {
      await call('shutdown')
    } catch {
      // 已经退出或不可用：继续收尾
    }
    if (child !== proc) return
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 3000)
      proc.once('exit', () => {
        clearTimeout(timer)
        resolve()
      })
      try {
        proc.stdin.end()
      } catch {
        // ignore
      }
    })
    if (child === proc) {
      try {
        proc.kill()
      } catch {
        // ignore
      }
    }
  }

  /** 切换下一次启动使用的 IPSENAV_HOME；已有子进程必须先由运行时 stop。 */
  function setHome(next) {
    home = next
  }

  return { call, stop, setHome }
}

/* ------------------------------------------------------------------ *
 * 运行时：会话状态 + 工具实现
 * ------------------------------------------------------------------ */

function createRuntime(options) {
  const rpc = createRpc(options.repo)
  let sessionId = null
  let profile = options.profile
  let disposed = false
  let opening = null
  /** 本 DSH 会话在核心 profile 主机上的匿名身份；由第一次工具调用确定。 */
  let client = null
  /** 最近一次 `profile.status` 的缓存，供系统提示注入。 */
  let profileStatus = null
  let statusRefreshing = false
  let statusTimer = null
  /** 未提交的登录窗口：{ loginId, profile }。 */
  let login = null
  /** 当前核心进程使用的 DSH 工作区；首次工具调用前为 null。 */
  let workspaceHome = null

  /**
   * 扩展支持：运行时安装要求会话在启动时带 `extensionRuntime`（启动参数
   * `--enable-unsafe-extension-debugging`）。默认不开，第一次装扩展时重开一次会话，
   * 之后这个会话一直支持扩展。装过的 spec 记下来，会话重开时自动重装
   * （运行时装的扩展不会跨浏览器进程存活）。
   */
  let sessionRuntime = false
  let sessionUntrusted = false
  /** 已安装扩展的来源，按安装顺序；重开时用来重装。 */
  const desiredExtensions = []
  /** 扩展 id -> 来源 spec（卸载时反查）。 */
  const extensionIds = new Map()

  async function openSession() {
    const params = { profile }
    if (client) {
      params.clientId = client.clientId
      params.clientLabel = client.clientLabel
    }
    if (sessionRuntime || desiredExtensions.length > 0) params.extensionRuntime = true
    if (sessionUntrusted) params.allowUntrustedExtensions = true
    const result = await rpc.call('session.open', params)
    sessionId = result.sessionId
    await reinstallExtensions()
    startStatusPolling()
    void refreshProfileStatus()
    return result
  }

  function startStatusPolling() {
    if (statusTimer || disposed) return
    statusTimer = setInterval(() => {
      void refreshProfileStatus({ refresh: true })
    }, 5000)
    statusTimer.unref?.()
  }

  /**
   * 刷新共享 profile 的状态，供系统提示注入。旧版本核心没有 profile.status 时
   * 静默忽略，不影响工具调用。
   */
  async function refreshProfileStatus({ refresh = false } = {}) {
    if (disposed || !workspaceHome || !client || !sessionId) return null
    if (statusRefreshing) return profileStatus
    statusRefreshing = true
    try {
      const value = await rpc.call('profile.status', {
        profile,
        clientId: client.clientId,
        refresh,
      })
      if (value && typeof value === 'object' && typeof value.profile === 'string') {
        profileStatus = { ...value, fetchedAt: Date.now() }
      }
      return profileStatus
    } catch (error) {
      if (error?.code === 'CLI_EXITED' || error?.code === 'HOST_DISCONNECTED' || /未知方法/.test(error?.message ?? '')) return null
      return null
    } finally {
      statusRefreshing = false
    }
  }

  /** 会话重开后把之前装过的扩展补回去；失败的跳过并记到 stderr（不阻塞会话）。 */
  async function reinstallExtensions() {
    if (desiredExtensions.length === 0) return
    extensionIds.clear()
    const alive = []
    for (const spec of [...desiredExtensions]) {
      try {
        const result = await rpc.call('extensions.install', { sessionId, spec })
        if (typeof result?.id === 'string') extensionIds.set(result.id, spec)
        alive.push(spec)
      } catch (error) {
        console.error(`[dsh-plugin-ipsenav-browser] 重装扩展失败（已跳过）: ${spec}：${error?.message ?? error}`)
      }
    }
    desiredExtensions.length = 0
    desiredExtensions.push(...alive)
  }

  /** 并发调用（同一批工具）只开一次会话。 */
  async function ensureSession() {
    if (sessionId) return sessionId
    if (!opening) opening = openSession().finally(() => { opening = null })
    const result = await opening
    return result.sessionId
  }

  /** 工作区已知时，在后台先开会话；失败只记日志，等第一次工具调用再报。 */
  async function warmupNow() {
    if (disposed) return
    return ensureSession().catch((error) => {
      console.error(`[dsh-plugin-ipsenav-browser] 预打开浏览器失败: ${error?.message ?? error}`)
    })
  }

  /**
   * 设置里启用「预打开」时调用。尚不知道会话工作区时不启动，
   * 等第一次工具调用确定工作区后再开始。
   */
  function warmup() {
    if (disposed || !workspaceHome) return Promise.resolve()
    return warmupNow()
  }

  /**
   * 让核心的 IPSENAV_HOME 跟随当前 DSH 会话工作区。
   *
   * 核心在启动时读取主目录，因此换了工作区只能重启 serve：旧会话和未提交的登录
   * 窗口随 shutdown 关闭，下次调用按新工作区的 config.json 重新开会话。
   */
  async function prepareWorkspace(exec) {
    const next = workspaceOf(exec)
    if (!next) {
      throw Object.assign(
        new Error('拿不到当前会话的工作区目录；浏览器状态与 profile 需要按工作区定位（DSH 会话会带 cwd）'),
        { code: 'WORKSPACE_UNKNOWN' },
      )
    }
    const identity = clientIdentityOf(exec)
    if (next === workspaceHome) {
      client = identity
      return
    }
    if (opening) await opening.catch(() => {})
    if (workspaceHome !== null) {
      sessionId = null
      login = null
      profileStatus = null
      if (statusTimer) {
        clearInterval(statusTimer)
        statusTimer = null
      }
      await rpc.stop()
    }
    workspaceHome = next
    client = identity
    profileStatus = null
    rpc.setHome(next)
    if (options.openOnStart) void warmupNow()
  }

  async function closeSession() {
    if (!sessionId) return { closed: false, sessionId: null, profile }
    const id = sessionId
    sessionId = null
    const result = await rpc.call('session.close', { sessionId: id })
    profileStatus = null
    return { ...result, sessionId: null, profile }
  }

  /** 服务端不认识这个会话（比如 serve 重启过）：清掉本地缓存，下次调用自动重开。 */
  function forgetIfStale(error) {
    if (
      error?.code === 'CLI_EXITED'
      || error?.code === 'HOST_DISCONNECTED'
      || /未知会话/.test(error?.message ?? '')
    ) {
      sessionId = null
      login = null
      profileStatus = null
      return true
    }
    return false
  }

  async function request(method, params = {}) {
    const id = await ensureSession()
    try {
      const result = await rpc.call(method, { ...params, sessionId: id })
      if (method !== 'profile.status') void refreshProfileStatus()
      return result
    } catch (error) {
      forgetIfStale(error)
      throw error
    }
  }

  /** 只读工具：活动标签刚被关掉时（例如扩展弹窗失焦）自动重试一次。 */
  async function requestRead(method, params = {}) {
    try {
      return await request(method, params)
    } catch (error) {
      const retryable = (error?.code === 'TARGET_GONE' && /当前标签页已关闭/.test(error?.message ?? ''))
        || error?.code === 'HOST_DISCONNECTED'
        || /未知会话/.test(error?.message ?? '')
      if (retryable) {
        return request(method, params)
      }
      throw error
    }
  }

  async function status() {
    if (!sessionId) return { open: false, profile }
    try {
      const state = await rpc.call('state', { sessionId })
      const active = state.tabs?.find((tab) => tab.active) ?? state.tabs?.[0] ?? null
      return {
        open: true,
        sessionId,
        profile,
        alive: state.alive !== false,
        url: state.url ?? active?.url ?? null,
        title: active?.title ?? null,
        loading: state.loading === true,
        tabs: state.tabs?.length ?? 0,
      }
    } catch (error) {
      forgetIfStale(error)
      return { open: false, profile, error: toolError(error).message }
    }
  }

  /** 注入模型上下文的 profile 状态摘要；没有链接过时不注入。 */
  function profileContextText() {
    if (!client || !workspaceHome || !sessionId) return ''
    if (!profileStatus) {
      return `Ipsenav Profile 状态：当前 DSH 会话已链接 profile \`${profile}\`（状态尚未刷新）。`
    }
    const lines = []
    const browser = profileStatus.browser ?? {}
    const others = (profileStatus.clients ?? []).filter((item) => item.id !== client.clientId)
    const tabs = Array.isArray(browser.tabs) ? browser.tabs : []
    const refreshed = profileStatus.fetchedAt ? new Date(profileStatus.fetchedAt).toISOString() : '未知'
    lines.push(`Ipsenav Profile 状态（最近刷新 ${refreshed}；共享状态可能略滞后）：`)
    lines.push(`- 当前 DSH 会话链接 profile \`${profile}\`；该 profile 由核心持有唯一的浏览器，多个会话可同时链接并操作它。`)
    const browserText = browser.open
      ? (browser.alive ? '已打开' : '已打开但连接异常')
      : '未启动'
    lines.push(
      `- 浏览器：${browserText}`
      + `${browser.url ? `；当前页面 ${browser.url}` : ''}`
      + `${browser.title ? `（${browser.title}）` : ''}`
      + `${tabs.length ? `；标签页 ${tabs.length} 个` : ''}`,
    )
    if (others.length) lines.push(`- 同一 profile 的其他链接会话：${others.map((item) => item.label).join('、')}`)
    else lines.push('- 目前没有其他会话链接这个 profile。')
    lines.push(`- revision ${profileStatus.revision ?? 0}。observe/state 等结果带 revision；在 act 传入 expectRevision 可拒绝观察后被其他会话改动的操作。`)
    const changes = (profileStatus.changes ?? []).slice(-3)
    if (changes.length) {
      lines.push(`- 最近写入：${changes.map((item) => `r${item.revision} ${item.by?.label ?? '未知'} ${item.summary ?? item.method}`).join('；')}`)
    }
    lines.push('- 同一 profile 的工具调用由核心按到达顺序串行执行；其他会话写入后，旧 ref 会失效，需要重新 observe。')
    return lines.join('\n')
  }

  async function state() {
    return requestRead('state')
  }

  /** 开发者工具面：控制台 / 浏览器日志 / 网络失败 / 清零计数。 */
  async function devtools(args = {}) {
    const params = { action: args.action ?? 'summary' }
    for (const key of ['source', 'level', 'limit']) {
      if (args[key] !== undefined && args[key] !== null) params[key] = args[key]
    }
    return requestRead('devtools', params)
  }

  async function observe(args = {}) {
    const params = {}
    for (const key of ['level', 'focus', 'task', 'limit', 'offset', 'depth', 'region', 'maxChars', 'ocr', 'lang', 'fresh', 'base', 'saveTo']) {
      if (args[key] !== undefined && args[key] !== null) params[key] = args[key]
    }
    return requestRead('observe', params)
  }

  async function act(args = {}) {
    const steps = args.steps
    if (!Array.isArray(steps) || steps.length === 0) {
      throw Object.assign(new Error('steps 必须是非空数组，每项是一个动作原语'), { code: 'INVALID_ARGUMENT' })
    }
    const params = { steps, stopOnError: args.stopOnError !== false }
    if (args.seed !== undefined) params.seed = args.seed
    if (args.expectRevision !== undefined && args.expectRevision !== null) {
      params.expectRevision = args.expectRevision
    }
    return request('act', params)
  }

  async function extract(args = {}) {
    const params = {}
    for (const key of ['mode', 'scope', 'fields', 'rows', 'limit', 'maxChars']) {
      if (args[key] !== undefined && args[key] !== null) params[key] = args[key]
    }
    return requestRead('extract', params)
  }

  async function screenshot(args = {}) {
    const format = args.format === 'jpeg' ? 'jpeg' : 'png'
    const params = {
      format,
      saveTo: args.path || mediaPath(options.mediaDir, 'shot', format === 'jpeg' ? 'jpg' : 'png'),
    }
    for (const key of ['quality', 'fullPage', 'selector', 'clip', 'scale']) {
      if (args[key] !== undefined && args[key] !== null) params[key] = args[key]
    }
    return requestRead('screenshot', params)
  }

  async function record(args = {}) {
    const action = args.action ?? 'status'
    if (action === 'start') {
      const params = {}
      for (const key of ['fps', 'quality', 'bitrate', 'maxMs']) {
        if (args[key] !== undefined && args[key] !== null) params[key] = args[key]
      }
      const result = await request('record.start', params)
      return {
        ...result,
        hint: '录屏已开始：接下来做页面动作，结束时调用 ipsenav_record {action:"stop"} 落盘（到 maxMs 也会自动停）。',
      }
    }
    if (action === 'stop') {
      return request('record.stop', { path: args.path || mediaPath(options.mediaDir, 'recording', 'webm') })
    }
    if (action === 'status') return requestRead('record.status')
    throw Object.assign(new Error(`未知 action: ${action}（start / stop / status）`), { code: 'INVALID_ARGUMENT' })
  }

  async function sessionAction(args = {}) {
    const action = args.action ?? 'status'
    if (action === 'open') {
      if (sessionId && (!args.profile || args.profile === profile)) return status()
      if (sessionId) await closeSession()
      if (args.profile) profile = args.profile
      await ensureSession()
      return status()
    }
    if (action === 'close') return closeSession()
    if (action === 'status') return status()
    throw Object.assign(new Error(`未知 action: ${action}（open / close / status）`), { code: 'INVALID_ARGUMENT' })
  }

  /** 重开会话以启用扩展支持（cookie/profile 保留，页面需要重新导航）。 */
  async function reopenForExtensions({ runtime = true, untrusted = sessionUntrusted } = {}) {
    if (sessionId) await closeSession()
    sessionRuntime = runtime
    sessionUntrusted = untrusted
    await ensureSession()
  }

  function rememberExtension(spec, id) {
    if (!desiredExtensions.includes(spec)) desiredExtensions.push(spec)
    if (typeof id === 'string' && id) extensionIds.set(id, spec)
  }

  function forgetExtension(id) {
    const spec = extensionIds.get(id)
    extensionIds.delete(id)
    if (!spec) return
    const index = desiredExtensions.indexOf(spec)
    if (index >= 0) desiredExtensions.splice(index, 1)
  }

  /**
   * 浏览器扩展：list / install / remove / popup。
   * 安装时若会话还没开扩展支持，重开一次会话；之后安装不再重开。
   * popup 打开扩展真正的工具栏弹窗（浏览器 UI），先开一个 popup 页标签作为调用上下文。
   */
  async function extensionAction(args = {}) {
    const action = args.action
    if (action === 'list') {
      const result = await request('extensions.list')
      const items = result.extensions ?? []
      return {
        extensions: items,
        ...(items.length === 0
          ? { hint: '当前没有加载任何扩展。用 ipsenav_extension {action:"install", spec:"<目录|.zip|.crx|32 位 Web Store ID>"} 装一个。' }
          : items.some((item) => item.pages?.popup || item.pages?.options)
            ? { hint: '扩展页面可以用 ipsenav_act {op:"tab.open", url:"chrome-extension://<id>/<page>"} 打开成标签页；'
              + '工具栏弹窗用 ipsenav_extension {action:"popup", id:"<id>"} 打开。' }
            : {}),
      }
    }

    if (action === 'popup') {
      if (!sessionId) {
        throw Object.assign(new Error('没有打开的浏览器会话：先 install 或 list 扩展'), { code: 'NO_SESSION' })
      }
      const wanted = typeof args.id === 'string' ? args.id.trim() : ''
      const listed = await request('extensions.list')
      const items = listed.extensions ?? []
      const target = wanted
        ? items.find((item) => item.id === wanted)
        : items.length === 1
          ? items[0]
          : null
      if (!target) {
        throw Object.assign(
          new Error(wanted
            ? `没有找到扩展 ${wanted}（用 ipsenav_extension {action:"list"} 看已加载的扩展）`
            : `会话里有 ${items.length} 个扩展：用 id 指定要打开哪个`),
          { code: 'INVALID_ARGUMENT' },
        )
      }
      const popup = target.pages?.popup
      if (!popup) {
        throw Object.assign(
          new Error(`扩展 ${target.name ?? target.id} 没有声明 action.default_popup：没有工具栏弹窗可开（可以用 tab.open 打开它的 options 页）`),
          { code: 'UNSUPPORTED' },
        )
      }
      const url = `chrome-extension://${target.id}/${popup}`
      const before = await request('act', { steps: [{ op: 'tab.list' }] })
      const beforeTabs = before.steps?.[0]?.tabs ?? []
      const known = new Set(beforeTabs.map((item) => item.targetId))
      // 已经有同 URL 的标签就复用，避免每次 popup 都多开一个标签。
      const existing = beforeTabs.find((item) => item.url === url) ?? null
      let helperId = existing?.targetId ?? null
      if (helperId) {
        await request('act', { steps: [{ op: 'tab.switch', targetId: helperId }] })
      } else {
        const helper = await request('act', { steps: [{ op: 'tab.open', url }] })
        helperId = helper.steps?.[0]?.tab?.targetId ?? null
      }
      const opened = await request('act', {
        steps: [{
          op: 'eval',
          expression: "chrome.action.openPopup().then(() => 'opened', (error) => 'error: ' + error.message)",
          awaitPromise: true,
        }],
      })
      const value = opened.steps?.[0]?.value
      if (typeof value === 'string' && value.startsWith('error: ')) {
        throw Object.assign(
          new Error(`chrome.action.openPopup() 失败：${value.slice(7)}（可以先用 tab.open 打开 ${url} 当标签页操作）`),
          { code: 'UNSUPPORTED' },
        )
      }
      let tab = null
      const deadline = Date.now() + 1500
      while (!tab && Date.now() < deadline) {
        const listedTabs = await request('act', { steps: [{ op: 'tab.list' }] })
        const tabs = listedTabs.steps?.[0]?.tabs ?? []
        tab = tabs.find((item) => item.targetId !== helperId && !known.has(item.targetId)) ?? null
        if (!tab) await new Promise((resolve) => setTimeout(resolve, 50))
      }
      if (!tab) {
        throw Object.assign(
          new Error('chrome.action.openPopup() 返回 opened，但没有找到弹窗目标（可能被立即关闭）；可以先用 tab.open 打开 popup 页当标签页操作'),
          { code: 'POPUP_MISSING' },
        )
      }
      await request('act', { steps: [{ op: 'tab.switch', targetId: tab.targetId }] })
      return {
        id: target.id,
        name: target.name,
        popup: url,
        targetId: tab.targetId,
        hint: '工具栏弹窗已打开并切换过去；接下来用 observe / act 操作弹窗里的界面。'
          + '弹窗失去焦点会自动关闭（切回别的标签就没了），需要时再调用 popup。',
      }
    }

    if (action === 'install') {
      const spec = typeof args.spec === 'string' ? args.spec.trim() : ''
      if (!spec) {
        throw Object.assign(
          new Error('install 需要 spec：解压目录 / .zip / .crx / 32 位 Chrome Web Store ID'),
          { code: 'INVALID_ARGUMENT' },
        )
      }
      const untrusted = args.allowUntrusted === true
      let reopened = false
      if (!sessionId) {
        sessionRuntime = true
        if (untrusted) sessionUntrusted = true
        await ensureSession()
      } else if (!sessionRuntime || (untrusted && !sessionUntrusted)) {
        await reopenForExtensions({ runtime: true, untrusted: untrusted || sessionUntrusted })
        reopened = true
      }
      const result = await request('extensions.install', { spec })
      rememberExtension(spec, result?.id)
      return {
        ...result,
        ...(reopened ? { sessionReopened: true } : {}),
        hint: reopened
          ? '扩展已安装。为了启用扩展支持，浏览器会话重开了一次：cookie/profile 保留，之前打开的页面需要重新导航。'
          : '扩展已安装。已打开的页面需要重新加载（ipsenav_act 里 navigate 或 reload）才会执行 content script。',
      }
    }

    if (action === 'remove') {
      const id = typeof args.id === 'string' ? args.id.trim() : ''
      if (!id) throw Object.assign(new Error('remove 需要 id（用 ipsenav_extension {action:"list"} 拿）'), { code: 'INVALID_ARGUMENT' })
      if (!sessionId) {
        throw Object.assign(new Error('没有打开的浏览器会话：先 list 或 install'), { code: 'NO_SESSION' })
      }
      if (!sessionRuntime) {
        throw Object.assign(
          new Error('当前会话没有扩展支持；先 install 一个扩展（会自动重开会话），再 remove'),
          { code: 'UNSUPPORTED' },
        )
      }
      const result = await request('extensions.remove', { id })
      forgetExtension(id)
      return { ...result, hint: '已卸载。页面需要重新加载才会移除 content script 的效果。' }
    }

    throw Object.assign(new Error(`未知 action: ${action}（list / install / remove / popup）`), { code: 'INVALID_ARGUMENT' })
  }

  async function loginAction(args = {}) {
    const action = args.action
    if (action === 'begin') {
      if (login) {
        throw Object.assign(new Error('已经有一个未结束的登录窗口：先 commit 或 cancel'), { code: 'LOGIN_OPEN' })
      }
      const target = args.profile || profile
      const params = { profile: target, mode: 'visible' }
      if (args.url) params.url = args.url

      const result = await rpc.call('login.begin', params)
      login = { loginId: result.loginId, profile: result.profile ?? target }
      return {
        ...result,
        surface: 'window',
        hint: '登录窗口已经打开（临时窗口、关闭即删；Chromium 使用无痕上下文并只复制 cookie，Linux x64 上的 Firefox 克隆目标 profile 并在提交时替换）。请用户在那个窗口里完成登录并回复；'
          + '然后调用 ipsenav_login {action:"commit"} 提交登录态并关窗。',
      }
    }

    const loginId = args.loginId || login?.loginId
    if (action === 'commit') {
      if (!loginId) {
        throw Object.assign(new Error('没有待提交的登录窗口：先 action:"begin"'), { code: 'LOGIN_MISSING' })
      }
      try {
        // 共享 profile 的浏览器由核心持有：Chromium 直接把 cookie 写进运行中的实例，
        // Firefox 由核心在提交前关闭并替换 profile；插件不再自行关闭浏览器。
        const result = await rpc.call('login.commit', { loginId, replace: args.replace === true })
        login = null
        return result
      } catch (error) {
        if (error?.code === 'SESSION_LOST' || /未知登录会话/.test(error?.message ?? '')) login = null
        throw error
      }
    }
    if (action === 'cancel') {
      login = null
      if (!loginId) return { cancelled: false }
      return rpc.call('login.cancel', { loginId })
    }
    throw Object.assign(new Error(`未知 action: ${action}（begin / commit / cancel）`), { code: 'INVALID_ARGUMENT' })
  }

  /* ------------------------------------------------------------------ *
   * ipsenav_webfetch：一次调用打开网页 + 按 focus 只回命中
   * ------------------------------------------------------------------ */

  async function webfetch(args = {}) {
    const url = typeof args.url === 'string' ? args.url.trim() : ''
    if (!/^https?:\/\//i.test(url)) {
      throw invalid('webfetch 需要 http(s) URL')
    }
    const focus = args.focus
    if (focus === undefined || focus === null || (typeof focus === 'string' && !focus.trim())) {
      throw invalid('webfetch 需要 focus：说清要从页面里取什么（正则源码，或 {role|text|all|any|not} 对象）')
    }
    const timeout = clampInt(args.timeout ?? 20000, 3000, 60000, 20000)
    let opened = await request('act', { steps: [{ op: 'navigate', url, timeout }] })
    let recovered = false
    // 与搜索相同：恢复守卫返回 executed:0 的 SESSION_LOST，导航未执行，可以安全重试一次。
    if (sessionRecoveredBeforeStep(opened)) {
      recovered = true
      opened = await request('act', { steps: [{ op: 'navigate', url, timeout }] })
    }
    if (!opened.ok) {
      const message = actFailureMessage(opened, `打开 ${url} 失败`)
      throw new Error(message)
    }
    const params = { focus }
    for (const key of ['level', 'limit', 'depth', 'maxChars']) {
      if (args[key] !== undefined && args[key] !== null) params[key] = args[key]
    }
    const observed = await requestRead('observe', params)
    const page = observed.page ?? {}
    return {
      url: page.url ?? url,
      title: page.title ?? null,
      focus,
      total: page.total ?? 0,
      shown: page.shown ?? 0,
      nodes: page.nodes ?? [],
      ...(observed.next ? { next: observed.next } : {}),
      ...(observed.truncated ? { truncated: observed.truncated } : {}),
      ...(page.omitted ? { omitted: page.omitted } : {}),
      snapshotId: observed.snapshotId ?? null,
      ...(recovered ? { recovered: true } : {}),
    }
  }

  /* ------------------------------------------------------------------ *
   * ipsenav_search：多引擎搜索 + 可达性回退
   * ------------------------------------------------------------------ */

  const { search } = createSearch({ request })

  /* ------------------------------------------------------------------ *
   * ipsenav_script：工作区 `.ipsenav/` 里的可复用脚本
   * ------------------------------------------------------------------ */

  async function scriptAction(args = {}, exec) {
    const action = typeof args.action === 'string' && args.action.trim() ? args.action.trim() : 'list'
    const root = workspaceOf(exec)
    if (!root) {
      throw Object.assign(
        new Error('拿不到当前会话的工作区目录；脚本只能在工作区里用（DSH 会话会带 cwd）'),
        { code: 'WORKSPACE_UNKNOWN' },
      )
    }

    if (action === 'list') {
      const { dir, scripts, errors } = loadWorkspaceScripts(root)
      const exists = existsSync(dir)
      return {
        dir: safeRelative(root, dir) || dir,
        exists,
        scripts: scripts.map(summarizeScript),
        errors,
        hint: scripts.length === 0
          ? '还没有脚本。用 ipsenav_script {action:"save", name:"my-flow", definition:{description, params, steps, extract}} 存一个；'
            + 'steps 是 ipsenav_act 的动作原语，字符串里可以用 {{param}} / {{param:enc}} / {{param:plus}}（空格编码成 +，供 Bing 查询参数）。格式见 ipsenav_manual。'
          : `工作区里有 ${scripts.length} 个脚本；ipsenav_script {action:"run", name:"…", params:{…}} 直接跑。`,
      }
    }

    if (action === 'show') {
      const { scripts } = loadWorkspaceScripts(root)
      const name = normalizeScriptName(args.name)
      const script = scripts.find((item) => item.name === name)
      if (!script) throw scriptNotFound(name, scripts)
      return script
    }

    if (action === 'run') {
      const { scripts } = loadWorkspaceScripts(root)
      const name = normalizeScriptName(args.name)
      const script = scripts.find((item) => item.name === name)
      if (!script) throw scriptNotFound(name, scripts)
      const params = resolveParams(script, args.params ?? {})
      const { steps, extract } = renderScript(script, params)
      const result = await request('act', {
        steps,
        stopOnError: args.stopOnError !== false,
      })
      const output = extract && result.ok ? await requestRead('extract', extract) : null
      return {
        name: script.name,
        file: script.file,
        ok: result.ok,
        executed: result.executed ?? 0,
        steps: compactSteps(result.steps ?? []),
        ...(result.error ? { error: result.error } : {}),
        ...(output ? { output } : {}),
        durationMs: result.durationMs ?? null,
      }
    }

    if (action === 'save') {
      const name = normalizeScriptName(args.name)
      if (RESERVED_SCRIPT_NAMES.has(name)) {
        throw Object.assign(new Error(`脚本名 ${name} 与工具名冲突，换一个`), { code: 'SCRIPT_NAME_RESERVED' })
      }
      const definition = args.definition
      if (!definition || typeof definition !== 'object' || Array.isArray(definition)) {
        throw invalid('save 需要 definition 对象：{description, params, steps, extract?}')
      }
      const script = validateScript({ ...definition, name }, name)
      const dir = scriptDirIn(root)
      const file = path.join(dir, `${name}.ipsenav`)
      const existing = findScriptFile(root, name)
      if (existing && args.overwrite !== true) {
        throw Object.assign(
          new Error(`脚本 ${name} 已存在（${safeRelative(root, existing.file)}）；覆盖要传 overwrite:true`),
          { code: 'SCRIPT_EXISTS' },
        )
      }
      if (existing && path.resolve(existing.file) !== path.resolve(file)) {
        throw Object.assign(
          new Error(`同名脚本在 ${safeRelative(root, existing.file)} 里，而这次会写到 ${safeRelative(root, file)}；先 remove 再保存`),
          { code: 'SCRIPT_SHADOWED' },
        )
      }
      mkdirSync(dir, { recursive: true })
      writeFileSync(file, serializeScript(script), 'utf8')
      return { saved: true, name, file: safeRelative(root, file), steps: script.steps.length }
    }

    if (action === 'remove') {
      const name = normalizeScriptName(args.name)
      const found = findScriptFile(root, name)
      if (!found) throw scriptNotFound(name, [])
      const dir = scriptDirIn(root)
      const relative = path.relative(dir, found.file)
      if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
        throw Object.assign(new Error('拒绝删除工作区脚本目录之外的文件'), { code: 'SCRIPT_WRITE_DENIED' })
      }
      unlinkSync(found.file)
      return { removed: true, name, file: safeRelative(root, found.file) }
    }

    throw invalid(`未知 action: ${action}（list / run / save / show / remove）`)
  }

  /** 列表里的脚本摘要；steps 只留失败的细节和少量字段，别把整页结果再抄一遍。 */
  function compactSteps(steps) {
    return steps.map((step) => {
      const out = { index: step.index, op: step.op, ok: step.ok }
      for (const [key, value] of Object.entries(step)) {
        if (['index', 'op', 'ok', 'startedAt', 'endedAt', 'checkpoint', 'timing'].includes(key)) continue
        if (typeof value === 'string' && value.length > 500) out[key] = `${value.slice(0, 500)}…`
        else out[key] = value
      }
      return out
    })
  }

  /** 静态说明书：不需要浏览器、会话或工作区，参数错误时列出可用的章节。 */
  function manualAction(args = {}) {
    let manual
    try {
      manual = loadManual()
    } catch (error) {
      throw Object.assign(
        new Error(`读取随包说明书失败：${error?.message ?? error}`),
        { code: 'MANUAL_UNAVAILABLE' },
      )
    }
    const section = typeof args.section === 'string' ? args.section.trim().toLowerCase() : ''
    if (!section) return outlineManual(manual)
    const found = readManual(manual, section)
    if (!found) {
      const available = manual.sections.map((item) => item.id).join(', ')
      throw invalid(`没有手册章节 ${section}；可用章节：${available}`)
    }
    return found
  }

  /** 十三个浏览器工具的公共入口：先让 IPSENAV_HOME 跟随本次调用的工作区。 */
  const browserTool = (definition) => tool({ ...definition, prepare: prepareWorkspace })

  function toolList() {
    return [
      browserTool({
        name: 'ipsenav_webfetch',
        description:
          'Open an http(s) URL in the real browser and return only the nodes matching `focus` — the browser equivalent of web_fetch. '
          + '`focus` is required: say what you want from the page (regex source, or {role|text|all|any|not}); you get matches, not a whole-page dump. '
          + 'Use it instead of web_fetch when the page may be JS-rendered, human-verified, rate-limited or login-walled, '
          + 'or when web_fetch already returned 403, an empty shell, a cookie wall or obviously incomplete text. '
          + 'The browser session is reused, so later calls are cheap. Whole-page text: ipsenav_extract {mode:"text"}; '
          + 'clicking/filling: ipsenav_act. Manual: ipsenav_manual.',
        parameters: {
          type: 'object',
          required: ['url', 'focus'],
          properties: {
            url: { type: 'string', description: 'Absolute http(s) URL to open.' },
            focus: {
              description: 'What to return: regex source string, or an object {regex|text|role|region|visible|interactive|all|any|not}.',
            },
            level: {
              type: 'string',
              enum: ['outline', 'compact', 'focus', 'cursor', 'semantic', 'ocr'],
              description: 'Usually inferred from focus; override only when you know better.',
            },
            limit: { type: 'integer', description: 'Maximum matched nodes (default 20).' },
            depth: { type: 'integer', enum: [0, 1, 2], description: 'Include 0-2 levels of ancestor/descendant context around each hit.' },
            maxChars: { type: 'integer', description: 'Output budget in characters (min 500).' },
            timeout: { type: 'integer', description: 'Navigation timeout in ms (3000-60000, default 20000).' },
          },
        },
        execute: webfetch,
        timeoutMs: 90000,
      }),

      browserTool({
        name: 'ipsenav_search',
        description:
          'Search the web through a real browser and return title / url / snippet. '
          + 'Engines: bing, chinaso (中国搜索, Chinese news), brave, duckduckgo, ecosia, google. '
          + '`engine:"auto"` tries them in fallback order, skips engines that just failed, and remembers the one that worked; '
          + 'bing and chinaso are the most reachable from mainland China; brave / duckduckgo / ecosia / google may be blocked, '
          + 'redirected, or captcha-walled there — pass an explicit engine only when the user asks for it. '
          + 'Use it when web_search is blocked, empty, or you need what a browser sees. '
          + 'Then open a result with ipsenav_webfetch. Manual: ipsenav_manual.',
        parameters: {
          type: 'object',
          required: ['query'],
          properties: {
            query: { type: 'string', description: 'Search query; Chinese is fine.' },
            engine: {
              type: 'string',
              enum: ['auto', 'bing', 'chinaso', 'brave', 'duckduckgo', 'ecosia', 'google'],
              description: 'Which engine to use; default auto (fallback order, with per-engine cooldown).',
            },
            limit: { type: 'integer', description: 'Maximum results (1-20, default 10).' },
          },
        },
        execute: search,
        timeoutMs: 120000,
      }),

      browserTool({
        name: 'ipsenav_script',
        description:
          'Saved browser scripts in this workspace\'s `.ipsenav/` directory (files `*.ipsenav` / `*.json`). '
          + '`list` shows them, `run` executes one with params, `save` writes a new one, `show` / `remove` inspect or delete. '
          + 'A script is JSON `{description, params, steps, extract?}`: `steps` are ipsenav_act primitives, and any string may use '
          + '`{{param}}`, `{{param:enc}}` (URL-encoded), or `{{param:plus}}` (spaces as `+`, for Bing query strings). '
          + 'Use a script when the same multi-step flow repeats — one call instead of many, '
          + 'and the next session can read it too. Format and examples: ipsenav_manual.',
        parameters: {
          type: 'object',
          required: ['action'],
          properties: {
            action: {
              type: 'string',
              enum: ['list', 'run', 'save', 'show', 'remove'],
              description: 'list scripts / run one / save a new one / show its full definition / remove it.',
            },
            name: { type: 'string', description: 'Script name (letters, digits, dot, underscore, hyphen).' },
            params: {
              type: 'object',
              additionalProperties: true,
              description: 'run: values for the script params ({q: "…"}).',
            },
            definition: {
              type: 'object',
              additionalProperties: true,
              description: 'save: {description, params, steps, extract?} — validated before writing.',
            },
            overwrite: { type: 'boolean', description: 'save: replace an existing script with the same name.' },
            stopOnError: { type: 'boolean', description: 'run: stop at the first failing step (default true).' },
          },
        },
        execute: scriptAction,
        timeoutMs: options.actTimeoutMs,
      }),

      browserTool({
        name: 'ipsenav_state',
        description:
          'Read the Ipsenav browser session state: current URL, tabs, loading, dialogs and downloads. '
          + 'Opens the browser session on first use and reuses it afterwards. '
          + 'Cheap connection check — it does not describe page content (use ipsenav_observe or ipsenav_extract).',
        parameters: { type: 'object', properties: {} },
        execute: state,
        timeoutMs: CALL_TIMEOUT_MS,
      }),

      browserTool({
        name: 'ipsenav_devtools',
        description:
          'The DevTools side of the page for a model: console entries, uncaught page errors, browser-level log entries '
          + '(CSP violations, blocked requests, deprecations — these never appear in page console.*), and failed / pending requests. '
          + '`counts` is monotonic until `clear`, which is how you assert "0 console errors / 0 CSP violations since this point". '
          + 'Use it when a click seemed to do nothing, before writing assertions, or to check the page is not broken under the hood. '
          + 'Reading content is ipsenav_extract / ipsenav_observe; this is diagnostics only.',
        parameters: {
          type: 'object',
          properties: {
            action: {
              type: 'string',
              enum: ['summary', 'console', 'logs', 'network', 'clear'],
              description: 'summary (default: counts + a few of each) / console / logs / network / clear (reset counts and buffers).',
            },
            source: {
              type: 'string',
              description: 'logs: filter by CDP LogEntry source, e.g. security / network / javascript / deprecation.',
            },
            level: { type: 'string', description: 'logs: filter by level (verbose / info / warning / error).' },
            limit: { type: 'integer', description: 'Max entries per list (1-200, default 20).' },
          },
        },
        execute: devtools,
        timeoutMs: CALL_TIMEOUT_MS,
      }),

      browserTool({
        name: 'ipsenav_observe',
        description:
          'Observe the current page; returns node refs for ipsenav_act. '
          + 'To find something specific, pass `focus` (a regex string, or {regex|text|role|ref|region|visible|interactive|all|any|not}) '
          + 'and only matches come back; `level` is inferred. '
          + 'To act, use level:"compact" (interactive only, short labels) and pass the ref. '
          + 'If compact reports interactive:0 but the page visibly has controls, they may be in a closed shadow root, '
          + 'a cross-origin iframe or a canvas: screenshot and use ipsenav_act point:[x,y]. '
          + '`outline` (default) is a page map (sections + ≤20 nodes); `cursor` pages; `semantic` is the full viewport (≤200 nodes/20KB); '
          + '`brief` asks a model; `ocr` / `thumb` / `region` are visual. '
          + 'Refs belong to the latest snapshot; any act invalidates them. Use `limit` / `maxChars` to cap output. '
          + 'Read text/tables with ipsenav_extract. Manual: ipsenav_manual.',
        parameters: {
          type: 'object',
          properties: {
            level: {
              type: 'string',
              enum: ['outline', 'compact', 'focus', 'cursor', 'semantic', 'brief', 'ocr', 'thumb', 'region'],
              description: 'Detail level; inferred from focus/task/base when omitted, else outline.',
            },
            focus: {
              description: 'Regex source string, or an object {regex|text|role|ref|region|visible|interactive|all|any|not}. '
                + 'Passing focus selects level:"focus" automatically; only matching nodes are returned.',
            },
            task: { type: 'string', description: 'brief level only: the question to answer from the page.' },
            limit: { type: 'integer', description: 'Maximum nodes to return (focus/cursor, default 20).' },
            offset: { type: 'integer', description: 'Pagination offset for focus/cursor.' },
            depth: { type: 'integer', enum: [0, 1, 2], description: 'focus level: include 0-2 levels of ancestor/descendant context.' },
            region: { description: 'region level: [x, y, w, h] in viewport CSS pixels.' },
            maxChars: { type: 'integer', description: 'Output budget in characters (min 500): trims nodes and marks the result truncated.' },
            ocr: { type: 'boolean', description: 'Attach a short OCR summary to outline/focus/cursor.' },
            lang: { type: 'string', description: 'OCR language tag, e.g. zh-Hans.' },
            fresh: { type: 'boolean', description: 'Rebuild the index instead of reusing the cached one.' },
            base: { type: 'string', description: 'Previous snapshotId: return only what changed since it.' },
            saveTo: {
              type: 'string',
              description: 'Absolute path: write a thumb/region screenshot there and return its path instead of base64.',
            },
          },
        },
        execute: observe,
        timeoutMs: CALL_TIMEOUT_MS,
      }),

      browserTool({
        name: 'ipsenav_screenshot',
        description:
          'Capture the current page or one element to an image file; returns the path, format and pixel size. '
          + 'Use it to measure viewport CSS coordinates for act {op:"click",point:[x,y]} when a control is not in the DOM '
          + '(closed shadow DOM / canvas / cross-origin widget); viewport shots are 1:1 CSS pixels. '
          + 'Use only when appearance matters; for a quick visual check observe level:"thumb" is cheaper. '
          + 'Without options it captures the viewport; `fullPage` captures the whole document (very long pages are clamped); '
          + '`selector` captures one element (scrolled into view); `clip` captures an exact document-coordinate box. '
          + 'The image is written to disk rather than returned inline — link or read the file afterwards.',
        parameters: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description: 'Absolute output path; default <temp>/ipsenav-dsh/shot-<timestamp>.png (or .jpg for jpeg).',
            },
            format: { type: 'string', enum: ['png', 'jpeg'], description: 'Image format; default png.' },
            quality: { type: 'integer', description: 'JPEG quality 0-100; jpeg only.' },
            fullPage: { type: 'boolean', description: 'Capture the whole document instead of the viewport.' },
            selector: { type: 'string', description: 'CSS selector of one element to capture.' },
            clip: {
              type: 'array',
              items: { type: 'number' },
              description: '[x, y, width, height] in document CSS pixels.',
            },
            scale: { type: 'number', description: 'Pixel scale for selector / clip / fullPage; default 1.' },
          },
        },
        execute: screenshot,
        timeoutMs: CALL_TIMEOUT_MS,
      }),

      browserTool({
        name: 'ipsenav_record',
        description:
          'Record the page as a .webm video. `start` begins a recording (default 10 fps; auto-stops at maxMs); '
          + 'run page actions while it records; `stop` finishes the file and returns path, duration, pixel size and frame count; '
          + '`status` reports the running recording. Encoding happens in a separate offscreen window of the same browser, '
          + 'so no extra tab appears and the recorded page keeps focus.',
        parameters: {
          type: 'object',
          required: ['action'],
          properties: {
            action: {
              type: 'string',
              enum: ['start', 'stop', 'status'],
              description: 'begin a recording, finish it, or read its state.',
            },
            path: {
              type: 'string',
              description: 'stop: absolute output path; default <temp>/ipsenav-dsh/recording-<timestamp>.webm.',
            },
            fps: { type: 'integer', description: 'start: frames per second 1-30; default 10.' },
            quality: { type: 'integer', description: 'start: JPEG quality of captured frames 1-100; default 60.' },
            bitrate: { type: 'integer', description: 'start: bitrate in bit/s 200000-20000000; default 2500000.' },
            maxMs: { type: 'integer', description: 'start: auto-stop after this many ms; default 120000, max 600000.' },
          },
        },
        execute: record,
        timeoutMs: CALL_TIMEOUT_MS,
      }),

      browserTool({
        name: 'ipsenav_act',
        description:
          'Run action steps in one call. Target a control by `ref` from the latest observe: {op:"click",ref:"e12"}. '
          + '`selector` is second choice; `text` / `role+name` are heuristic fallbacks — when several targets match, '
          + 'the result lists `candidates` (text / path / box) and you can click one by its `path` selector. '
          + 'Last resort: {op:"click",point:[x,y]} in top-level viewport CSS pixels, for controls the DOM cannot see '
          + '(closed shadow DOM / canvas / cross-origin iframe); use ipsenav_screenshot to measure, not x/y fields. '
          + 'Each step is flat: {op:"navigate",url}, {op:"click",...}, {op:"fill",ref|selector,text}, {op:"key.text",text}, '
          + '{op:"waitFor",selector|text|url|expression|networkIdle}, {op:"upload",ref|selector,files}, '
          + '{op:"eval",expression,world,awaitPromise}, {op:"tab.list|open|switch|close"}, {op:"frame.list|select"}, '
          + '{op:"delay",ms}, {op:"dialog",accept}, {op:"viewport.set",device|width|height|dpr|mobile|touch|userAgent}, '
          + '{op:"assert",text|absent|selector|count|url|title|consoleErrors|cspViolations|...,timeout}, '
          + '{op:"devtools",action:"clear"|"summary"}. '
          + 'assert fails the step (ASSERTION_FAILED, with expected/actual) — use it to make "this page is right" checkable, '
          + 'and devtools clear before the part you want to call clean. '
          + '`fill` / `key.text` type text as-is (the string is already decoded): a real newline presses Enter '
          + '(submits single-line inputs, newline in textarea), and backslashes are written literally — do not escape again. '
          + '"Enter" as letters stays letters; use key.down/key.up for actual keys. '
          + 'fill / upload send real input events; do not set values through eval. eval is for read-only data no tool exposes '
          + '(localStorage, page globals). Batch independent steps (one round trip); a failing step stops the rest; '
          + 'executed steps are never undone. If a click result carries hint / covered / matches, observe({level:"compact"}) '
          + 'and retry by ref. Extension pages open as tabs with tab.open "chrome-extension://<id>/<page>"; '
          + 'the toolbar popup uses ipsenav_extension {action:"popup"}. '
          + 'The profile may be linked by several DSH sessions sharing one browser: calls are serialized, other sessions\' writes invalidate your refs, '
          + 'and passing `expectRevision` (from a previous observe/state result) rejects the act if another session changed the page since. '
          + 'Manual: ipsenav_manual.',
        parameters: {
          type: 'object',
          required: ['steps'],
          properties: {
            steps: {
              type: 'array',
              description: 'Ordered action primitives, executed on one timeline.',
              items: { description: 'One action primitive, e.g. {op:"click",ref:"e12"}.' },
            },
            stopOnError: { type: 'boolean', description: 'Stop at the first failing step; default true.' },
            seed: { type: 'integer', description: 'Determinism seed for human-like curves.' },
            expectRevision: {
              type: 'integer',
              description: 'Optional: reject this act with STALE_REVISION if the profile revision no longer equals this value '
                + '(obtained from a previous observe/state result). Useful when other DSH sessions share the same profile.',
            },
          },
        },
        execute: act,
        timeoutMs: options.actTimeoutMs,
      }),

      browserTool({
        name: 'ipsenav_extract',
        description:
          'Extract deterministic data from the current page: form fields (`fields`), a table (`table`), '
          + 'links (`links`) or body text (`text`). Runs in an isolated world and does not call a model; '
          + 'prefer this over observe for reading content or field values — compact JSON, no refs, no big dump. '
          + 'Use ipsenav_observe with level `brief` only when you need interpretation.',
        parameters: {
          type: 'object',
          properties: {
            mode: {
              type: 'string',
              enum: ['fields', 'table', 'links', 'text'],
              description: 'Extraction shape; default fields.',
            },
            scope: { type: 'string', description: 'CSS selector to extract within; default body.' },
            fields: {
              type: 'array',
              description: 'mode fields: [{name, selector|label, attr?, prop?}].',
              items: { description: 'One field spec.' },
            },
            rows: {
              type: 'object',
              additionalProperties: true,
              description: 'mode table: {selector, fields:[{name, selector?, attr?}]}.',
            },
            limit: { type: 'integer', description: 'Maximum items/rows (default 200).' },
            maxChars: { type: 'integer', description: 'Output budget in characters (default 6000).' },
          },
        },
        execute: extract,
        timeoutMs: CALL_TIMEOUT_MS,
      }),

      browserTool({
        name: 'ipsenav_session',
        description:
          'Inspect, open or close the Ipsenav browser session. All other tools open it lazily, so this is only needed '
          + 'to check status, switch profile, or clean up. The profile persists cookies, localStorage and IndexedDB across sessions.',
        parameters: {
          type: 'object',
          properties: {
            action: {
              type: 'string',
              enum: ['status', 'open', 'close'],
              description: 'What to do; default status.',
            },
            profile: {
              type: 'string',
              description: 'Persistent profile name for `open` (default from IPSENAV_DSH_PROFILE, else work).',
            },
          },
        },
        execute: sessionAction,
        timeoutMs: CALL_TIMEOUT_MS,
      }),

      browserTool({
        name: 'ipsenav_extension',
        description:
          'Install, list, remove or open Chrome extensions in the Ipsenav browser (works on the virtual browser; '
          + 'the user\'s own Chrome is never touched). `install` takes an absolute unpacked directory, '
          + 'a .zip / .crx file, or a 32-character Chrome Web Store ID (http(s) URLs only with allowUntrusted). '
          + 'The first install may restart the browser session with extension support: cookies and the profile survive, '
          + 'but previously open pages must be navigated again; open pages also need a reload before content scripts run. '
          + '`list` / `install` report `pages` (popup, options, sidePanel): open one as a tab with '
          + 'ipsenav_act {op:"tab.open", url:"chrome-extension://<id>/<page>"}. '
          + '`popup` opens the extension\'s real toolbar popup and switches to it, so observe/act can click inside it '
          + '(the popup closes when it loses focus). `remove` takes the `id` from `list`. '
          + 'This tool manages Chromium extensions; on Linux x64, Firefox native WebExtensions are installed through the core extensions.install API instead. '
          + 'Extensions are arbitrary code: only install sources the user trusts.',
        parameters: {
          type: 'object',
          required: ['action'],
          properties: {
            action: {
              type: 'string',
              enum: ['list', 'install', 'remove', 'popup'],
              description: 'List/install/remove an extension, or open its toolbar popup.',
            },
            spec: {
              type: 'string',
              description: 'install: absolute directory, .zip/.crx path, or 32-character Chrome Web Store ID.',
            },
            id: {
              type: 'string',
              description: 'remove/popup: extension id shown by action "list"; optional for popup when only one is loaded.',
            },
            allowUntrusted: {
              type: 'boolean',
              description: 'install: allow an http(s) URL source (only when the user explicitly trusts it).',
            },
          },
        },
        execute: extensionAction,
        timeoutMs: CALL_TIMEOUT_MS,
      }),

      browserTool({
        name: 'ipsenav_login',
        description:
          'Copy the user\'s real login state into the persistent profile without handling passwords. '
          + 'Only call this after the user explicitly asks to log in to a site. '
          + '`begin` opens a visible temporary window and returns loginId and surface "window"; it never uses the user\'s own browser window. '
          + 'On Chromium it uses an incognito context and `commit` copies cookies only into the persistent profile. '
          + 'On Linux x64 Firefox it clones the target profile and `commit` swaps the clone in, preserving existing cookies, partitioned cookie attributes and site storage. '
          + 'Ask the user to log in in that window and to reply when done, then call `commit`; `cancel` closes the window or discards the clone. '
          + 'Neither path reads passwords. `commit` with no captured cookies fails and keeps the login open for retry.',
        parameters: {
          type: 'object',
          required: ['action'],
          properties: {
            action: {
              type: 'string',
              enum: ['begin', 'commit', 'cancel'],
              description: 'begin opens the window; commit writes the login state to the profile and closes it; cancel discards it.',
            },
            url: { type: 'string', description: 'begin: optional start page for the login window.' },
            profile: { type: 'string', description: 'begin: target profile (default the current session profile).' },
            loginId: { type: 'string', description: 'commit/cancel: the id returned by begin; optional when only one is open.' },
            replace: { type: 'boolean', description: 'commit: clear existing profile cookies before importing (Chromium only).' },
          },
        },
        execute: loginAction,
        timeoutMs: CALL_TIMEOUT_MS,
      }),

      tool({
        name: 'ipsenav_manual',
        description:
          'Returns the bundled Ipsenav manual for models. Without `section`, the result is the chapter list; '
          + 'with a section id, the result is that chapter. `storage` explains profiles, configuration and workspace state; '
          + '`tools` maps the browser tools; `errors` maps failures to next steps.',
        parameters: {
          type: 'object',
          properties: {
            section: {
              type: 'string',
              description: 'Chapter id from the outline, e.g. "start", "tools", "storage". Absent for the chapter list.',
            },
          },
        },
        execute: manualAction,
        timeoutMs: 5000,
      }),
    ]
  }

  const actions = {
    ipsenav_webfetch: webfetch,
    ipsenav_search: search,
    ipsenav_script: scriptAction,
    ipsenav_state: state,
    ipsenav_devtools: devtools,
    ipsenav_observe: observe,
    ipsenav_screenshot: screenshot,
    ipsenav_record: record,
    ipsenav_act: act,
    ipsenav_extract: extract,
    ipsenav_session: sessionAction,
    ipsenav_extension: extensionAction,
    ipsenav_login: loginAction,
  }

  return {
    tools: toolList,
    warmup,
    prepare: prepareWorkspace,
    profileContext: () => profileContextText(),
    run: (name, args, exec) => {
      const action = actions[name]
      if (!action) throw Object.assign(new Error(`未知 Ipsenav 工具: ${name}`), { code: 'UNKNOWN_TOOL' })
      return action(args, exec)
    },
    dispose: async () => {
      disposed = true
      if (statusTimer) {
        clearInterval(statusTimer)
        statusTimer = null
      }
      await rpc.stop()
    },
  }
}

/* ------------------------------------------------------------------ *
 * 工具定义、结果与错误
 * ------------------------------------------------------------------ */

/** 组一个原始 ToolDefinition：注册表只校验 output.schema 与 timeoutMs。 */
function tool({ name, description, parameters, execute, timeoutMs, prepare }) {
  return {
    name,
    description,
    parameters,
    output: {
      schema: { description: 'Tool result; JSON text for structured data.' },
      render: (_args, value) => [{ type: 'text', text: asText(value) }],
    },
    execute: async (args, exec) => {
      try {
        if (prepare) await prepare(exec)
        return await execute(args ?? {}, exec)
      } catch (error) {
        throw toolError(error)
      }
    },
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  }
}

function asText(value) {
  if (typeof value === 'string') return value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}\n…（已截断）` : value
  let text
  try {
    text = JSON.stringify(value)
  } catch {
    text = String(value)
  }
  if (typeof text !== 'string') return String(value)
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n…（已截断 ${text.length - MAX_TEXT} 字符）` : text
}

/** RPC 错误带上稳定 code，模型据此决定下一步；不吞掉原始消息。 */
function toolError(error) {
  const code = typeof error?.code === 'string' ? error.code : null
  let message = error?.message ?? String(error)
  if (code === 'PROFILE_BUSY' && !message.includes('ipsenav_session')) {
    message += ' 同一个命名 Profile 现在由核心的共享 profile 主机持有，多个 DSH 会话可以同时链接它；'
      + '若仍报占用，说明浏览器由其他进程持有，可调用 ipsenav_session {action:"open", profile:"<另一个名字>"} 换一个 Profile。'
  }
  if (!code || message.startsWith(`[${code}]`)) return new Error(message)
  return new Error(`[${code}] ${message}`)
}

/** 参数错误：带上 code，模型能分清"该改参数"还是"该重试"。 */
function invalid(message) {
  return Object.assign(new Error(message), { code: 'INVALID_ARGUMENT' })
}

/** 脚本不存在时把可用的名字带上，省一次 list 往返。 */
function scriptNotFound(name, scripts) {
  const available = (scripts ?? []).map((script) => script.name).slice(0, 24)
  return Object.assign(
    new Error(`没有脚本 ${name}${available.length ? `；可用：${available.join(', ')}` : ''}`),
    { code: 'SCRIPT_NOT_FOUND' },
  )
}

/* ------------------------------------------------------------------ *
 * 插件入口
 * ------------------------------------------------------------------ */

/** 把工具可用性和适用场景放进每次组装都会读取的系统提示，不依赖 skill 目录来发现工具。 */
function registerGuidance(ctx) {
  ctx.systemPrompt.section({
    name: 'tool:ipsenav',
    order: GUIDANCE_ORDER,
    text: GUIDANCE_TEXT,
    interpolate: false,
    retirement: 'Ipsenav 浏览器工具已不再可用，相关指引不再适用。',
  })
}

/** 把使用手册注册成 skill：工具描述只留路由信息，细节按需加载。 */
function registerSkill(ctx) {
  ctx.inject(['skills'], (skillsCtx) => {
    const file = path.join(SKILL_DIR, 'SKILL.md')
    let raw
    try {
      raw = readFileSync(file, 'utf8')
    } catch (error) {
      console.error(`[dsh-plugin-ipsenav-browser] 读取 skill 失败（跳过）: ${file}：${error?.message ?? error}`)
      return
    }
    // frontmatter 只给文件预览/未来文件系统发现用；模型正文不重复它。
    const content = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '')
    try {
      skillsCtx.skills.register({
        name: SKILL_NAME,
        description: SKILL_DESCRIPTION,
        whenToUse: '网页可能有人机检测、需要登录/点击，或内置 web_fetch / web_search 拿不到内容时；'
          + '以及要把页面状态写成断言、要看控制台 / CSP / 网络失败、要跑移动端视口时；'
          + '或第一次调用 ipsenav_* 工具前，或不确定观察/定位该用哪种方式时加载。',
        content,
        path: file,
        source: 'runtime',
        invocation: { modelInvocable: true, userInvocable: true },
        resourceBase: { kind: 'directory', path: SKILL_DIR },
      })
    } catch (error) {
      console.error(`[dsh-plugin-ipsenav-browser] 注册 skill 失败（跳过）: ${error?.message ?? error}`)
    }
  })
}

function sessionRuntimeKey(id) {
  return typeof id === 'string' && id ? `session:${id}` : 'session:default'
}

/** 工具调用所属的 DSH 会话；缺少会话身份时退回单运行时，保持旧的换工作区重启行为。 */
function sessionKeyOf(exec) {
  return sessionRuntimeKey(exec?.agent?.session?.id ?? exec?.agent?.sessionId)
}

/**
 * 每个 DSH 会话持有自己的核心进程、浏览器与 Profile 会话。
 * 工作区只属于该会话；一个会话切换工作区或关闭，不得停掉其他会话正在进行的调用。
 */
function createSessionHub(options) {
  const runtimes = new Map()
  let disposed = false

  function forExec(exec) {
    if (disposed) {
      throw Object.assign(new Error('Ipsenav 插件运行时已卸载，请重试'), { code: 'RUNTIME_DISPOSED' })
    }
    const key = sessionKeyOf(exec)
    let runtime = runtimes.get(key)
    if (!runtime) {
      runtime = createRuntime(options)
      runtimes.set(key, runtime)
    }
    return runtime
  }

  async function disposeSession(id) {
    const key = sessionRuntimeKey(id)
    const runtime = runtimes.get(key)
    if (!runtime) return
    runtimes.delete(key)
    await runtime.dispose()
  }

  async function dispose() {
    if (disposed) return
    disposed = true
    const all = [...runtimes.values()]
    runtimes.clear()
    await Promise.allSettled(all.map((runtime) => runtime.dispose()))
  }

  function profileContext(id) {
    const runtime = runtimes.get(sessionRuntimeKey(id))
    return runtime?.profileContext?.() ?? ''
  }

  return { forExec, disposeSession, dispose, profileContext }
}

export function apply(ctx, config) {
  config = config ?? {}
  const options = () => ({
    repo: resolveRepo(config),
    profile: resolveProfile(config),
    mediaDir: resolveMediaDir(config),
    actTimeoutMs: resolveActTimeoutMs(config),
    openOnStart: resolveOpenOnStart(config),
  })
  const initial = options()
  if (!initial.repo) {
    console.error(`[dsh-plugin-ipsenav-browser] ${coreMissingError().message}`)
  } else if (!existsSync(path.join(initial.repo, 'src', 'cli.js'))) {
    console.error(
      `[dsh-plugin-ipsenav-browser] ${initial.repo} 下没有 src/cli.js：它不像一个 ${CORE_PACKAGE} 目录。`
      + '请在插件设置页检查核心目录，本机未安装时先装 core。',
    )
  }
  registerGuidance(ctx)
  registerSkill(ctx)

  let hub = null
  let disposers = []
  let closed = false
  /** 串行化多次 volatile 保存，避免旧会话还没关完就开新会话撞 PROFILE_BUSY。 */
  let rebuilding = Promise.resolve()
  let disposeProfileContext = () => {}
  if (typeof ctx.systemPrompt.context === 'function') {
    try {
      disposeProfileContext = ctx.systemPrompt.context({
        name: 'ipsenav:profile',
        order: 230,
        required: true,
        interpolate: false,
        text: (assembly) => {
          const activeHub = hub
          return activeHub?.profileContext?.(assembly?.session?.id) ?? ''
        },
      }) ?? (() => {})
    } catch (error) {
      console.error(`[dsh-plugin-ipsenav-browser] 注册 profile 状态注入失败（跳过）: ${error?.message ?? error}`)
    }
  }

  const definitionsFor = (activeHub, runtimeOptions) => {
    // 工具注册表只需要一份定义；实际执行按调用所属的 DSH 会话分发到各自运行时。
    const template = createRuntime(runtimeOptions)
    return template.tools().map((definition) => {
      if (definition.name === 'ipsenav_manual') return definition
      return {
        ...definition,
        execute: async (args, exec) => {
          try {
            const runtime = activeHub.forExec(exec)
            await runtime.prepare(exec)
            return await runtime.run(definition.name, args ?? {}, exec)
          } catch (error) {
            throw toolError(error)
          }
        },
      }
    })
  }

  const register = () => {
    const runtimeOptions = options()
    const created = createSessionHub(runtimeOptions)
    hub = created
    disposers = definitionsFor(created, runtimeOptions).map((definition) => ctx.tools.register(definition))
  }

  const rebuild = () => {
    rebuilding = rebuilding.then(async () => {
      const previous = hub
      const oldDisposers = disposers
      hub = null
      disposers = []
      for (const dispose of oldDisposers) dispose()
      // 先让旧 hub 发 shutdown、关掉各会话的浏览器，再按新配置建新的。
      await previous?.dispose()
      if (closed) return
      register()
    }).catch((error) => {
      console.error(`[dsh-plugin-ipsenav-browser] 应用新设置失败: ${error?.message ?? error}`)
    })
    return rebuilding
  }

  ctx.effect(() => {
    register()
    // 所有设置字段都是 volatile：保存只更新运行中的引用，不重挂插件。
    // 仓库 / Profile / 媒体目录 / 超时变化时重建 hub，旧浏览器会话随即关闭。
    const off = ctx.on('loader/volatile-update', () => { void rebuild() })
    // DSH 会话释放时只关掉它自己的核心和浏览器；其他会话继续运行。
    const offDisposed = ctx.on('session/disposed', (session) => {
      const id = session?.id
      const activeHub = hub
      if (!activeHub || typeof id !== 'string' || !id) return
      void activeHub.disposeSession(id).catch((error) => {
        console.error(`[dsh-plugin-ipsenav-browser] 关闭已释放会话的运行时失败: ${error?.message ?? error}`)
      })
    })
    return () => {
      closed = true
      off()
      offDisposed()
      disposeProfileContext()
      void rebuilding.then(async () => {
        const current = hub
        const currentDisposers = disposers
        hub = null
        disposers = []
        for (const dispose of currentDisposers) dispose()
        await current?.dispose()
      })
    }
  })
}

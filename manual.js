/**
 * 随包 LLM 说明书的读取与分节。
 *
 * 文件用 `## <id> · <标题>` 作为章节头；id 只含小写字母、数字和连字符。
 * 不给 section 时只返回目录，模型再按需读取具体章节。
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const MANUAL_PATH = fileURLToPath(new URL('./manual/ipsenav.md', import.meta.url))

const SECTION_HEADING = /^##\s+([a-z][a-z0-9-]*)\s+·\s+(.+?)\s*$/

/** 把说明书原文解析成标题与章节列表。 */
export function parseManual(text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/)
  let title = 'Ipsenav 操作手册'
  const sections = []
  let current = null
  for (const line of lines) {
    const heading = line.match(SECTION_HEADING)
    if (heading) {
      current = { id: heading[1], title: heading[2], lines: [] }
      sections.push(current)
      continue
    }
    if (!current) {
      const pageTitle = line.match(/^#\s+(.+?)\s*$/)
      if (pageTitle) title = pageTitle[1]
      continue
    }
    current.lines.push(line)
  }
  const seen = new Set()
  const result = sections.map((section) => {
    if (seen.has(section.id)) throw new Error(`说明书章节 id 重复: ${section.id}`)
    seen.add(section.id)
    const content = section.lines.join('\n').trim()
    if (!content) throw new Error(`说明书章节为空: ${section.id}`)
    return { id: section.id, title: section.title, content }
  })
  if (result.length === 0) throw new Error('说明书没有可读取的章节')
  return { title, sections: result }
}

export function loadManual(file = MANUAL_PATH) {
  return parseManual(readFileSync(file, 'utf8'))
}

/** 无 section 时返回目录和下一步提示，不把正文整本送进上下文。 */
export function outlineManual(manual) {
  return {
    title: manual.title,
    sections: manual.sections.map((section) => ({ id: section.id, title: section.title })),
    hint: '章节正文由 ipsenav_manual 传入 section 读取。首次使用涉及 start 与 tools。',
  }
}

/** 按 id 读取一章；找不到返回 null，由调用方列出可用 id。 */
export function readManual(manual, id) {
  const found = manual.sections.find((section) => section.id === id)
  return found ? { id: found.id, title: found.title, content: found.content } : null
}

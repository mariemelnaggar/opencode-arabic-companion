export interface TextInline {
  type: "text"
  value: string
}
export interface CodeInline {
  type: "code"
  value: string
}
export interface StrongInline {
  type: "strong"
  children: Inline[]
}
export interface EmInline {
  type: "em"
  children: Inline[]
}
export interface LinkInline {
  type: "link"
  href: string
  children: Inline[]
}
export interface BreakInline {
  type: "break"
}
export type Inline = TextInline | CodeInline | StrongInline | EmInline | LinkInline | BreakInline

export type Align = "left" | "center" | "right" | null

export type Block =
  | { type: "paragraph"; children: Inline[] }
  | { type: "heading"; level: number; children: Inline[] }
  | { type: "code"; lang: string; value: string }
  | { type: "list"; ordered: boolean; start: number; items: Block[][] }
  | { type: "blockquote"; children: Block[] }
  | { type: "hr" }
  | { type: "table"; align: Align[]; header: Inline[][]; rows: Inline[][][] }

/**
 * Restrict links to http(s). Anything else (javascript:, data:, file:, ...)
 * is rejected and rendered as plain text.
 */
export function safeHref(raw: string): string | null {
  const trimmed = raw.trim().replace(/^<|>$/g, "")
  if (!trimmed) return null
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null
  return url.toString()
}

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*(.*)$/
const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))?\s*#*\s*$/
const HR = /^ {0,3}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/
const QUOTE = /^ {0,3}> ?(.*)$/
const LIST_ITEM = /^ {0,3}([-*+]|\d{1,9}[.)])\s+(.*)$/
const TABLE_DELIMITER = /^ {0,3}\|? *:?-{3,}:? *(?:\| *:?-{3,}:? *)+\|? *$/

function isBlockStart(line: string, next?: string): boolean {
  return (
    FENCE.test(line) ||
    HEADING.test(line) ||
    HR.test(line) ||
    QUOTE.test(line) ||
    LIST_ITEM.test(line) ||
    (line.includes("|") && next !== undefined && TABLE_DELIMITER.test(next))
  )
}

function splitTableRow(line: string): string[] {
  let value = line.trim()
  if (value.startsWith("|")) value = value.slice(1)
  if (value.endsWith("|") && !value.endsWith("\\|")) value = value.slice(0, -1)
  const cells: string[] = []
  let current = ""
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]
    if (char === "\\" && value[index + 1] === "|") {
      current += "|"
      index += 1
    } else if (char === "|") {
      cells.push(current.trim())
      current = ""
    } else {
      current += char
    }
  }
  cells.push(current.trim())
  return cells
}

function tableAlign(delimiter: string): Align[] {
  return splitTableRow(delimiter).map((cell) => {
    const left = cell.startsWith(":")
    const right = cell.endsWith(":")
    if (left && right) return "center"
    if (right) return "right"
    if (left) return "left"
    return null
  })
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n")
  const blocks: Block[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index] ?? ""
    if (line.trim() === "") {
      index += 1
      continue
    }

    const fence = FENCE.exec(line)
    if (fence) {
      const marker = fence[1] ?? "```"
      const lang = (fence[2] ?? "").trim().split(/\s+/)[0] ?? ""
      const body: string[] = []
      const fenceChar = marker[0] === "`" ? "`" : "~"
      const closing = new RegExp(`^ {0,3}${fenceChar}{${marker.length},}\\s*$`)
      index += 1
      while (index < lines.length) {
        const candidate = lines[index] ?? ""
        if (closing.test(candidate)) {
          index += 1
          break
        }
        body.push(candidate)
        index += 1
      }
      blocks.push({ type: "code", lang, value: body.join("\n") })
      continue
    }

    const heading = HEADING.exec(line)
    if (heading) {
      blocks.push({
        type: "heading",
        level: (heading[1] ?? "#").length,
        children: parseInline((heading[2] ?? "").trim()),
      })
      index += 1
      continue
    }

    if (HR.test(line)) {
      blocks.push({ type: "hr" })
      index += 1
      continue
    }

    if (QUOTE.test(line)) {
      const inner: string[] = []
      while (index < lines.length) {
        const match = QUOTE.exec(lines[index] ?? "")
        if (!match) break
        inner.push(match[1] ?? "")
        index += 1
      }
      blocks.push({ type: "blockquote", children: parseMarkdown(inner.join("\n")) })
      continue
    }

    const item = LIST_ITEM.exec(line)
    if (item) {
      const ordered = /\d/.test(item[1] ?? "")
      const start = ordered ? Number.parseInt(item[1] ?? "1", 10) : 1
      const items: Block[][] = []
      while (index < lines.length) {
        const match = LIST_ITEM.exec(lines[index] ?? "")
        if (!match || /\d/.test(match[1] ?? "") !== ordered) break
        const itemLines = [match[2] ?? ""]
        index += 1
        while (index < lines.length) {
          const continuation = lines[index] ?? ""
          if (continuation.trim() === "") break
          if (LIST_ITEM.test(continuation)) break
          if (!/^ {2,}/.test(continuation)) break
          itemLines.push(continuation.replace(/^ {1,4}/, ""))
          index += 1
        }
        items.push(parseMarkdown(itemLines.join("\n")))
        if ((lines[index] ?? "").trim() === "") {
          const nextItem = lines[index + 1] ?? ""
          if (LIST_ITEM.test(nextItem) && /\d/.test((LIST_ITEM.exec(nextItem)?.[1] ?? "")) === ordered) {
            index += 1
            continue
          }
          break
        }
      }
      blocks.push({ type: "list", ordered, start, items })
      continue
    }

    if (line.includes("|") && TABLE_DELIMITER.test(lines[index + 1] ?? "")) {
      const header = splitTableRow(line).map((cell) => parseInline(cell))
      const align = tableAlign(lines[index + 1] ?? "")
      index += 2
      const rows: Inline[][][] = []
      while (index < lines.length) {
        const row = lines[index] ?? ""
        if (row.trim() === "" || !row.includes("|")) break
        rows.push(splitTableRow(row).map((cell) => parseInline(cell)))
        index += 1
      }
      blocks.push({ type: "table", align, header, rows })
      continue
    }

    if (/^ {4}/.test(line)) {
      const body: string[] = []
      while (index < lines.length && (/^ {4}/.test(lines[index] ?? "") || (lines[index] ?? "").trim() === "")) {
        const raw = lines[index] ?? ""
        body.push(raw.slice(4))
        index += 1
      }
      while (body.length > 0 && body[body.length - 1] === "") body.pop()
      blocks.push({ type: "code", lang: "", value: body.join("\n") })
      continue
    }

    const paragraph: string[] = []
    while (index < lines.length) {
      const candidate = lines[index] ?? ""
      if (candidate.trim() === "") break
      if (paragraph.length > 0 && isBlockStart(candidate, lines[index + 1])) break
      paragraph.push(candidate)
      index += 1
    }
    blocks.push({ type: "paragraph", children: parseInline(paragraph.join("\n")) })
  }

  return blocks
}

const SPECIAL = new Set(["\\", "`", "*", "_", "[", "<", "\n", " "])

function findRun(text: string, marker: string, from: number): number {
  let index = from
  while (index < text.length) {
    const next = text.indexOf(marker, index)
    if (next < 0) return -1
    let end = next
    while (text[end] === marker[0]) end += 1
    if (end - next === marker.length) return next
    index = end
  }
  return -1
}

export function parseInline(text: string): Inline[] {
  const nodes: Inline[] = []
  let buffer = ""
  const flush = () => {
    if (buffer) {
      nodes.push({ type: "text", value: buffer })
      buffer = ""
    }
  }

  let index = 0
  while (index < text.length) {
    const char = text[index] ?? ""

    if (char === "\\" && index + 1 < text.length) {
      const next = text[index + 1] ?? ""
      if (next === "\n") {
        flush()
        nodes.push({ type: "break" })
        index += 2
        continue
      }
      if (/[!-/:-@[-`{-~]/.test(next)) {
        buffer += next
        index += 2
        continue
      }
    }

    if (char === "`") {
      let runLength = 1
      while (text[index + runLength] === "`") runLength += 1
      const marker = "`".repeat(runLength)
      const close = text.indexOf(marker, index + runLength)
      if (close >= 0) {
        flush()
        let value = text.slice(index + runLength, close)
        if (value.length > 1 && value.startsWith(" ") && value.endsWith(" ")) value = value.slice(1, -1)
        nodes.push({ type: "code", value })
        index = close + runLength
        continue
      }
    }

    if (text.startsWith("**", index) || text.startsWith("__", index)) {
      const marker = text.slice(index, index + 2)
      const close = text.indexOf(marker, index + 2)
      if (close > index + 2) {
        flush()
        nodes.push({ type: "strong", children: parseInline(text.slice(index + 2, close)) })
        index = close + 2
        continue
      }
    }

    if (char === "*" || char === "_") {
      const close = findRun(text, char, index + 1)
      if (close > index + 1) {
        flush()
        nodes.push({ type: "em", children: parseInline(text.slice(index + 1, close)) })
        index = close + 1
        continue
      }
    }

    if (char === "[") {
      const labelEnd = text.indexOf("](", index + 1)
      if (labelEnd > 0) {
        let depth = 0
        let close = -1
        for (let probe = labelEnd + 2; probe < text.length; probe += 1) {
          const candidate = text[probe]
          if (candidate === "(") depth += 1
          else if (candidate === ")") {
            if (depth === 0) {
              close = probe
              break
            }
            depth -= 1
          }
        }
        if (close > 0) {
          const label = text.slice(index + 1, labelEnd)
          const href = safeHref(text.slice(labelEnd + 2, close))
          flush()
          const children = parseInline(label)
          if (href) nodes.push({ type: "link", href, children })
          else nodes.push(...children)
          index = close + 1
          continue
        }
      }
    }

    if (char === "<") {
      const close = text.indexOf(">", index + 1)
      if (close > 0) {
        const href = safeHref(text.slice(index + 1, close))
        if (href) {
          flush()
          nodes.push({ type: "link", href, children: [{ type: "text", value: text.slice(index + 1, close) }] })
          index = close + 1
          continue
        }
      }
    }

    if (char === "\n") {
      if (buffer.endsWith("  ")) {
        buffer = buffer.replace(/ {2,}$/, "")
        flush()
        nodes.push({ type: "break" })
      } else {
        buffer += " "
      }
      index += 1
      continue
    }

    buffer += char
    index += 1
  }

  flush()
  return nodes
}

/** Plain text of an inline tree, useful for search and accessible labels. */
export function inlinePlainText(nodes: Inline[]): string {
  let output = ""
  for (const node of nodes) {
    switch (node.type) {
      case "text":
        output += node.value
        break
      case "code":
        output += node.value
        break
      case "break":
        output += "\n"
        break
      case "strong":
      case "em":
      case "link":
        output += inlinePlainText(node.children)
        break
    }
  }
  return output
}

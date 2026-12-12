import { describe, expect, it } from "vitest"
import { composeCopyText, originalText } from "../src/copy.js"
import { formatCount, formatDateTime, formatRelativeTime } from "../src/format.js"

describe("copy", () => {
  it("preserves bidi controls and Arabic exactly", () => {
    const text = "ملف \u202Etxt.exe\u202C و\u2068OpenCode\u2069"
    expect(originalText(text)).toBe(text)
    expect(composeCopyText([{ text }])).toBe(text)
  })

  it("joins chunks without metadata and skips empty chunks", () => {
    expect(composeCopyText([{ label: "source", text: "أ" }, { text: "" }, { text: "ب" }])).toBe("أ\n\nب")
  })
})

describe("format", () => {
  it("uses Latin digits for counts", () => {
    const formatted = formatCount(1234)
    expect(formatted).toContain("1")
    expect(formatted).not.toMatch(/[\u0660-\u0669\u06F0-\u06F9]/)
  })

  it("formats dates without Arabic-Indic digits", () => {
    const formatted = formatDateTime(Date.UTC(2026, 11, 11, 12, 30))
    expect(formatted.length).toBeGreaterThan(0)
    expect(formatted).not.toMatch(/[\u0660-\u0669]/)
  })

  it("formats relative times", () => {
    const now = Date.UTC(2026, 11, 11, 12, 0, 0)
    const minutes = formatRelativeTime(now - 5 * 60_000, now)
    expect(minutes).toContain("5")
    expect(minutes).toContain("قبل")
    expect(formatRelativeTime(now - 3 * 3600_000, now)).toContain("3")
  })
})

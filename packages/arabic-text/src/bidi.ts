import { findBidiControls } from "@ocac/bidi"

export interface BidiSegment {
  kind: "text" | "control"
  value: string
  /** Present for control segments. */
  name?: string
  /** U+XXXX for control segments. */
  code?: string
  dangerous?: boolean
}

const DANGEROUS = new Set([
  "\u061C", // ARABIC LETTER MARK
  "\u200E", // LEFT-TO-RIGHT MARK
  "\u200F", // RIGHT-TO-LEFT MARK
  "\u202A", // LEFT-TO-RIGHT EMBEDDING
  "\u202B", // RIGHT-TO-LEFT EMBEDDING
  "\u202C", // POP DIRECTIONAL FORMATTING
  "\u202D", // LEFT-TO-RIGHT OVERRIDE
  "\u202E", // RIGHT-TO-LEFT OVERRIDE
])

const ISOLATE = new Set(["\u2066", "\u2067", "\u2068", "\u2069"])

export function isBidiControl(char: string): boolean {
  return DANGEROUS.has(char) || ISOLATE.has(char)
}

export function isDangerousBidi(char: string): boolean {
  return DANGEROUS.has(char)
}

export function hasDangerousBidi(text: string): boolean {
  for (const char of text) if (DANGEROUS.has(char)) return true
  return false
}

/**
 * Split text into plain and bidi-control segments so the UI can render controls
 * as visible chips instead of invisible direction changes. `value` always keeps
 * the original character, and concatenating every segment reproduces the input
 * exactly - copy/export paths use the original string, never this partition.
 */
export function partitionBidiControls(text: string): BidiSegment[] {
  const controls = findBidiControls(text)
  if (controls.length === 0) return [{ kind: "text", value: text }]

  const byIndex = new Map(controls.map((finding) => [finding.index, finding]))
  const segments: BidiSegment[] = []
  let buffer = ""
  let index = 0
  for (const char of text) {
    const finding = byIndex.get(index)
    if (finding) {
      if (buffer) {
        segments.push({ kind: "text", value: buffer })
        buffer = ""
      }
      segments.push({
        kind: "control",
        value: char,
        name: finding.name,
        code: finding.code,
        dangerous: DANGEROUS.has(char),
      })
    } else {
      buffer += char
    }
    index += char.length
  }
  if (buffer) segments.push({ kind: "text", value: buffer })
  return segments
}

/** Whether a control should be shown even when "show bidi controls" is off. */
export function isAlwaysVisibleControl(segment: BidiSegment): boolean {
  return segment.kind === "control" && segment.dangerous === true
}

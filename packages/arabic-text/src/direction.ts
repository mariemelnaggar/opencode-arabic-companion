import { detectDirection, type TextDirection } from "@ocac/bidi"

export type Direction = TextDirection

const RTL_SCRIPT =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Adlam}]/u

const LTR_SCRIPT =
  /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Armenian}\p{Script=Georgian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Thai}\p{Script=Lao}\p{Script=Tibetan}\p{Script=Myanmar}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Ethiopic}\p{Script=Cherokee}]/u

export interface DirectionRun {
  dir: Direction
  text: string
}

const segmenter =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : undefined

function graphemes(text: string): string[] {
  if (!segmenter) return Array.from(text)
  return Array.from(segmenter.segment(text), (part) => part.segment)
}

function classifyGrapheme(grapheme: string): Direction {
  if (RTL_SCRIPT.test(grapheme)) return "rtl"
  if (LTR_SCRIPT.test(grapheme)) return "ltr"
  return "neutral"
}

/**
 * Split text into direction runs for analysis and testing only.
 * The output is never used to reorder or reshape text; rendering always keeps
 * the original logical string and lets the browser's Unicode BiDi engine lay it out.
 */
export function segmentRuns(text: string): DirectionRun[] {
  const runs: DirectionRun[] = []
  for (const grapheme of graphemes(text)) {
    const dir = classifyGrapheme(grapheme)
    const last = runs[runs.length - 1]
    if (last && last.dir === dir) last.text += grapheme
    else runs.push({ dir, text: grapheme })
  }
  return runs
}

/** First-strong direction of a paragraph, mirroring the browser's `dir="auto"`. */
export function blockDirection(text: string): Direction {
  return detectDirection(text)
}

/**
 * Direction hint for a technical line (command, path, URL, log). Latin-only
 * technical lines are forced LTR; anything containing Arabic stays auto so the
 * browser can place the Latin island correctly inside the Arabic sentence.
 */
export function technicalLineDirection(text: string): Direction {
  const base = blockDirection(text)
  if (base === "rtl") return "rtl"
  if (base === "ltr") return "ltr"
  return "ltr"
}

/** True when the string contains no strong right-to-left character. */
export function isLatinOnly(text: string): boolean {
  return blockDirection(text) !== "rtl"
}

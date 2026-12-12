export type TextDirection = "rtl" | "ltr" | "neutral"

/**
 * Strong RTL script ranges. These are the scripts that participate in the Unicode
 * Bidirectional Algorithm as strong right-to-left characters.
 */
const RTL_GRAPHEME =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Adlam}]/u

const LTR_GRAPHEME =
  /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Armenian}\p{Script=Georgian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Thai}\p{Script=Lao}\p{Script=Tibetan}\p{Script=Myanmar}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Ethiopic}\p{Script=Cherokee}]/u

const segmenter =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : undefined

/**
 * First-strong direction hint, mirroring the browser's `dir="auto"` heuristic.
 * This is a hint for pre-render decisions only. It never transforms text.
 */
export function detectDirection(text: string): TextDirection {
  if (!text) return "neutral"
  if (segmenter) {
    for (const { segment } of segmenter.segment(text)) {
      if (RTL_GRAPHEME.test(segment)) return "rtl"
      if (LTR_GRAPHEME.test(segment)) return "ltr"
    }
    return "neutral"
  }
  // Fallback for runtimes without Intl.Segmenter: iterate code points.
  for (const char of text) {
    if (RTL_GRAPHEME.test(char)) return "rtl"
    if (LTR_GRAPHEME.test(char)) return "ltr"
  }
  return "neutral"
}

/** True when the text contains at least one strong RTL character. */
export function containsRtl(text: string): boolean {
  return RTL_GRAPHEME.test(text)
}

/** True when the text contains at least one strong LTR character. */
export function containsLtr(text: string): boolean {
  return LTR_GRAPHEME.test(text)
}

const TASHKEEL_AND_TATWEEL =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200C\u200D\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g
const ALEF_FAMILY = /[\u0622\u0623\u0625\u0671\u0672\u0673\u0675]/g
const ALEF_MAKSURA = /\u0649/g
const TAA_MARBUTA = /\u0629/g
const PERSIAN_YEH = /\u06CC/g
const PERSIAN_KAF = /\u06A9/g

/**
 * Build a folded search key. This is derived data used for matching only;
 * the original source string must always be displayed and exported unchanged.
 */
export function foldArabic(text: string): string {
  return text
    .replace(TASHKEEL_AND_TATWEEL, "")
    .replace(ALEF_FAMILY, "\u0627")
    .replace(ALEF_MAKSURA, "\u064A")
    .replace(TAA_MARBUTA, "\u0647")
    .replace(PERSIAN_YEH, "\u064A")
    .replace(PERSIAN_KAF, "\u0643")
    .toLowerCase()
}

/** Normalize a query or haystack for Arabic-aware search. */
export function searchFold(text: string): string {
  return foldArabic(text)
}

const BIDI_CONTROL_SOURCE = "[\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]"
const BIDI_CONTROL = new RegExp(BIDI_CONTROL_SOURCE, "g")
const BIDI_CONTROL_TEST = new RegExp(BIDI_CONTROL_SOURCE)

export const BIDI_CONTROL_NAMES: Readonly<Record<string, string>> = {
  "\u061C": "ARABIC LETTER MARK",
  "\u200E": "LEFT-TO-RIGHT MARK",
  "\u200F": "RIGHT-TO-LEFT MARK",
  "\u202A": "LEFT-TO-RIGHT EMBEDDING",
  "\u202B": "RIGHT-TO-LEFT EMBEDDING",
  "\u202C": "POP DIRECTIONAL FORMATTING",
  "\u202D": "LEFT-TO-RIGHT OVERRIDE",
  "\u202E": "RIGHT-TO-LEFT OVERRIDE",
  "\u2066": "LEFT-TO-RIGHT ISOLATE",
  "\u2067": "RIGHT-TO-LEFT ISOLATE",
  "\u2068": "FIRST STRONG ISOLATE",
  "\u2069": "POP DIRECTIONAL ISOLATE",
}

export interface BidiControlFinding {
  index: number
  codePoint: number
  code: string
  name: string
}

/** Find bidi control characters that can be abused for Trojan-Source-style spoofing. */
export function findBidiControls(text: string): BidiControlFinding[] {
  const findings: BidiControlFinding[] = []
  let index = 0
  for (const char of text) {
    if (BIDI_CONTROL_TEST.test(char)) {
      const codePoint = char.codePointAt(0) ?? 0
      findings.push({
        index,
        codePoint,
        code: `U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}`,
        name: BIDI_CONTROL_NAMES[char] ?? "BIDI CONTROL",
      })
    }
    index += char.length
  }
  return findings
}

export function containsBidiControls(text: string): boolean {
  return BIDI_CONTROL_TEST.test(text)
}

/**
 * Replace bidi controls with visible `\uXXXX` markers. Used for code, paths,
 * JSON, diffs, and diagnostics. Copy/export paths must use the original text.
 */
export function escapeBidiControls(text: string): string {
  return text.replace(
    BIDI_CONTROL,
    (char) => `\\u${(char.codePointAt(0) ?? 0).toString(16).padStart(4, "0")}`,
  )
}

/** Remove bidi controls from a derived search key. */
export function stripBidiControls(text: string): string {
  return text.replace(BIDI_CONTROL, "")
}

import { describe, expect, it } from "vitest"
import {
  containsBidiControls,
  containsLtr,
  containsRtl,
  detectDirection,
  escapeBidiControls,
  findBidiControls,
  foldArabic,
  searchFold,
  stripBidiControls,
} from "../src/index.js"

describe("detectDirection", () => {
  it("detects Arabic prose as RTL", () => {
    expect(detectDirection("مرحبا بالعالم")).toBe("rtl")
  })

  it("detects English prose as LTR", () => {
    expect(detectDirection("Hello world")).toBe("ltr")
  })

  it("uses the first strong character like dir=auto", () => {
    expect(detectDirection("OpenCode بالعربية")).toBe("ltr")
    expect(detectDirection("بالعربية OpenCode")).toBe("rtl")
  })

  it("ignores digits, punctuation and whitespace", () => {
    expect(detectDirection("12345 — !!!")).toBe("neutral")
  })

  it("is idempotent and never mutates the input", () => {
    const input = "مرحبا OpenCode 123"
    const before = String(input)
    expect(detectDirection(input)).toBe(detectDirection(input))
    expect(input).toBe(before)
  })

  it("reports script presence separately from first-strong direction", () => {
    expect(containsRtl("OpenCode بالعربية")).toBe(true)
    expect(containsLtr("بالعربية OpenCode")).toBe(true)
    expect(containsRtl("Hello")).toBe(false)
  })
})

describe("foldArabic", () => {
  it("strips tashkeel and tatweel", () => {
    expect(foldArabic("مُحَمَّد")).toBe("محمد")
    expect(foldArabic("مـــحـــمـــد")).toBe("محمد")
  })

  it("folds alef, yeh, taa marbuta and Persian letters", () => {
    expect(foldArabic("أحمد")).toBe("احمد")
    expect(foldArabic("إسلام")).toBe("اسلام")
    expect(foldArabic("آمنة")).toBe("امنه")
    expect(foldArabic("مصطفى")).toBe("مصطفي")
    expect(foldArabic("مدرسة")).toBe("مدرسه")
    expect(foldArabic("می‌کند")).toBe(foldArabic("مي كند").replace(" ", ""))
  })

  it("casefolds Latin text", () => {
    expect(foldArabic("OpenCode")).toBe("opencode")
  })

  it("never alters the source string", () => {
    const source = "مُحَمَّد OpenCode"
    foldArabic(source)
    expect(source).toBe("مُحَمَّد OpenCode")
  })

  it("matches tashkeel-bearing queries against plain text", () => {
    expect(searchFold("مُحَمَّد")).toBe(searchFold("محمد"))
  })
})

describe("bidi control hardening", () => {
  const spoof = "if (access) \\u202e } //"

  it("detects bidi controls", () => {
    expect(containsBidiControls("\u202Eevil")).toBe(true)
    expect(containsBidiControls("normal")).toBe(false)
  })

  it("finds controls with positions and names", () => {
    const findings = findBidiControls("a\u202Eb")
    expect(findings).toHaveLength(1)
    expect(findings[0]?.code).toBe("U+202E")
    expect(findings[0]?.index).toBe(1)
    expect(findings[0]?.name).toContain("OVERRIDE")
  })

  it("escapes controls for code display only", () => {
    expect(escapeBidiControls("\u202Eevil")).toBe("\\u202eevil")
    expect(containsBidiControls(escapeBidiControls("\u202Eevil"))).toBe(false)
  })

  it("keeps stripped search keys free of controls", () => {
    expect(stripBidiControls("\u202Eevil")).toBe("evil")
  })

  it("does not treat the literal test string as a control", () => {
    expect(findBidiControls(spoof)).toHaveLength(0)
  })
})

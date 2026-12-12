import { describe, expect, it } from "vitest"
import { blockDirection, isLatinOnly, segmentRuns, technicalLineDirection } from "../src/direction.js"

describe("blockDirection", () => {
  it("detects Arabic as RTL and English as LTR", () => {
    expect(blockDirection("مرحبا بالعالم")).toBe("rtl")
    expect(blockDirection("Hello world")).toBe("ltr")
  })

  it("uses the first strong character like dir=auto", () => {
    expect(blockDirection("OpenCode بالعربية")).toBe("ltr")
    expect(blockDirection("بالعربية OpenCode")).toBe("rtl")
    expect(blockDirection("123 !؟")).toBe("neutral")
    expect(blockDirection("")).toBe("neutral")
  })
})

describe("segmentRuns", () => {
  it("never loses or reorders characters", () => {
    const samples = [
      "مرحبا OpenCode 123",
      "مسار /home/user/ملف.ts ثم أعد المحاولة",
      "mixed العربية and English",
      "\u2068OpenCode\u2069 بالعربية",
      "",
    ]
    for (const sample of samples) {
      expect(segmentRuns(sample).map((run) => run.text).join("")).toBe(sample)
    }
  })

  it("classifies runs by script", () => {
    const runs = segmentRuns("مرحبا OpenCode")
    expect(runs[0]).toEqual({ dir: "rtl", text: "مرحبا" })
    expect(runs.some((run) => run.dir === "ltr" && run.text === "OpenCode")).toBe(true)
  })
})

describe("technicalLineDirection", () => {
  it("keeps commands and paths LTR", () => {
    expect(technicalLineDirection("/home/user/project/src/index.ts")).toBe("ltr")
    expect(technicalLineDirection("pnpm install --frozen-lockfile")).toBe("ltr")
  })

  it("keeps Arabic sentences RTL even when they contain a path", () => {
    expect(technicalLineDirection("افتح /home/user ثم أعد المحاولة")).toBe("rtl")
  })

  it("isLatinOnly is true only without strong RTL text", () => {
    expect(isLatinOnly("npm run build")).toBe(true)
    expect(isLatinOnly("شغّل npm run build")).toBe(false)
  })
})

import { describe, expect, it } from "vitest"
import {
  hasDangerousBidi,
  isAlwaysVisibleControl,
  isBidiControl,
  partitionBidiControls,
} from "../src/bidi.js"

const RLO = "\u202E"
const PDF = "\u202C"
const FSI = "\u2068"
const PDI = "\u2069"
const LRM = "\u200E"

describe("bidi control partitioning", () => {
  it("returns one text segment when there are no controls", () => {
    expect(partitionBidiControls("مرحبا OpenCode")).toEqual([{ kind: "text", value: "مرحبا OpenCode" }])
  })

  it("reconstructs the original string exactly", () => {
    const input = `ملف${RLO}txt.exe${PDF} ثم ${FSI}OpenCode${PDI}${LRM}`
    const segments = partitionBidiControls(input)
    expect(segments.map((segment) => segment.value).join("")).toBe(input)
  })

  it("marks override and embedding controls as dangerous", () => {
    const segments = partitionBidiControls(`a${RLO}b${PDF}c`)
    const controls = segments.filter((segment) => segment.kind === "control")
    expect(controls).toHaveLength(2)
    expect(controls[0]?.code).toBe("U+202E")
    expect(controls[0]?.dangerous).toBe(true)
    expect(controls.every((control) => isAlwaysVisibleControl(control))).toBe(true)
  })

  it("treats isolates as controls but not as dangerous", () => {
    const segments = partitionBidiControls(`${FSI}OpenCode${PDI}`)
    const controls = segments.filter((segment) => segment.kind === "control")
    expect(controls).toHaveLength(2)
    expect(controls.every((control) => control.dangerous === false)).toBe(true)
    expect(controls.every((control) => isAlwaysVisibleControl(control))).toBe(false)
  })

  it("detects dangerous controls only", () => {
    expect(hasDangerousBidi(`x${RLO}y`)).toBe(true)
    expect(hasDangerousBidi(`x${LRM}y`)).toBe(true)
    expect(hasDangerousBidi(`${FSI}x${PDI}`)).toBe(false)
    expect(hasDangerousBidi("عربي")).toBe(false)
  })

  it("classifies every directional control", () => {
    for (const char of [RLO, PDF, FSI, PDI, LRM, "\u202A", "\u2066", "\u2067", "\u2069", "\u061C", "\u200F"]) {
      expect(isBidiControl(char)).toBe(true)
    }
    expect(isBidiControl("ا")).toBe(false)
  })
})

import { describe, expect, it } from "vitest"

import { DEFAULT_SETTINGS, normalizeSettings } from "../src/state/settings.js"

describe("settings", () => {
  it("returns defaults for unknown input", () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings("x")).toEqual(DEFAULT_SETTINGS)
  })

  it("clamps font size into the supported range", () => {
    expect(normalizeSettings({ fontSize: 99 }).fontSize).toBe(22)
    expect(normalizeSettings({ fontSize: 1 }).fontSize).toBe(13)
    expect(normalizeSettings({ fontSize: 17.6 }).fontSize).toBe(18)
  })

  it("rejects unknown themes and keeps booleans", () => {
    const settings = normalizeSettings({ theme: "neon", showTools: false, autoScroll: false })
    expect(settings.theme).toBe("light")
    expect(settings.showTools).toBe(false)
    expect(settings.autoScroll).toBe(false)
  })
})

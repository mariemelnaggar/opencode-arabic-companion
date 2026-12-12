import { describe, expect, it } from "vitest"

import type { WireSession } from "../src/api/types.js"
import { isActiveSession, pickCurrentSession } from "../src/state/sessions.js"

function session(overrides: Partial<WireSession> & { id: string }): WireSession {
  return { title: overrides.id, ...overrides }
}

const old = session({ id: "ses_old", directory: "/project", updated: 10 })
const recent = session({ id: "ses_recent", directory: "/project", updated: 30 })
const otherProject = session({ id: "ses_other", directory: "/elsewhere", updated: 40 })
const activeElsewhere = session({ id: "ses_active", directory: "/elsewhere", updated: 5, busy: 20, idle: 15 })

describe("isActiveSession", () => {
  it("uses busy/idle timestamps", () => {
    expect(isActiveSession(activeElsewhere)).toBe(true)
    expect(isActiveSession(old)).toBe(false)
    expect(isActiveSession(session({ id: "ses_idle", busy: 10, idle: 12 }))).toBe(false)
    expect(isActiveSession(session({ id: "ses_busy", busy: 12, idle: 10 }))).toBe(true)
  })
})

describe("pickCurrentSession", () => {
  it("returns undefined for an empty list", () => {
    expect(pickCurrentSession([], "/project")).toBeUndefined()
  })

  it("prefers the newest session in the current project", () => {
    expect(pickCurrentSession([old, recent, otherProject], "/project")?.id).toBe("ses_recent")
  })

  it("prefers an active session over an inactive newer one", () => {
    expect(pickCurrentSession([recent, activeElsewhere], "/project")?.id).toBe("ses_active")
  })

  it("prefers an active session inside the project", () => {
    const activeProject = session({ id: "ses_active_project", directory: "/project", updated: 1, busy: 9, idle: 8 })
    expect(pickCurrentSession([recent, activeProject, activeElsewhere], "/project")?.id).toBe("ses_active_project")
  })

  it("falls back to the newest session when the project has none", () => {
    expect(pickCurrentSession([otherProject, activeElsewhere], "/project")?.id).toBe("ses_active")
    expect(pickCurrentSession([otherProject], "/project")?.id).toBe("ses_other")
  })

  it("falls back to the newest session without a directory", () => {
    expect(pickCurrentSession([old, recent, otherProject])?.id).toBe("ses_other")
  })

  it("never prefers a subagent child session over a root session", () => {
    const child = session({ id: "ses_child", directory: "/project", updated: 99, busy: 100, idle: 98, parentID: "ses_old" })
    expect(pickCurrentSession([old, child], "/project")?.id).toBe("ses_old")
  })
})

import { describe, expect, it } from "vitest"

import { mapOpenCodeEvent } from "../src/events.js"
import { parseFrame } from "../src/opencode/client.js"

const sessionID = "ses_abc123"
const messageID = "msg_abc123"

describe("mapOpenCodeEvent", () => {
  it("maps session lifecycle events", () => {
    expect(mapOpenCodeEvent({ type: "session.created", data: { sessionID } })).toEqual({
      type: "session.changed",
      data: { action: "created", sessionID },
    })
    expect(mapOpenCodeEvent({ type: "session.deleted", data: { sessionID } })).toEqual({
      type: "session.changed",
      data: { action: "deleted", sessionID },
    })
    expect(mapOpenCodeEvent({ type: "session.idle", data: { sessionID } })).toEqual({
      type: "session.status",
      data: { sessionID, status: { type: "idle" } },
    })
  })

  it("maps execution activity", () => {
    expect(mapOpenCodeEvent({ type: "session.execution.started", data: { sessionID } })).toEqual({
      type: "session.activity",
      data: { sessionID, activity: "started" },
    })
    expect(mapOpenCodeEvent({ type: "session.execution.failed", data: { sessionID } })).toEqual({
      type: "session.activity",
      data: { sessionID, activity: "failed" },
    })
  })

  it("maps streaming text events", () => {
    expect(
      mapOpenCodeEvent({ type: "session.text.delta", data: { sessionID, assistantMessageID: messageID, ordinal: 2, delta: "مرحبا" } }),
    ).toEqual({ type: "text.delta", data: { sessionID, messageID, ordinal: 2, delta: "مرحبا" } })
  })

  it("drops malformed streaming events", () => {
    expect(mapOpenCodeEvent({ type: "session.text.delta", data: { sessionID, ordinal: 0, delta: "x" } })).toBeNull()
    expect(
      mapOpenCodeEvent({ type: "session.text.delta", data: { sessionID, assistantMessageID: messageID, ordinal: -1, delta: "x" } }),
    ).toBeNull()
    expect(
      mapOpenCodeEvent({ type: "session.text.delta", data: { sessionID, assistantMessageID: messageID, ordinal: 0 } }),
    ).toBeNull()
  })

  it("ignores events that are not forwarded", () => {
    expect(mapOpenCodeEvent({ type: "pty.created", data: {} })).toBeNull()
    expect(mapOpenCodeEvent({ type: "server.connected", data: {} })).toBeNull()
  })

  it("maps tool events to a message reconciliation", () => {
    for (const type of ["session.tool.called", "session.tool.progress", "session.tool.success", "session.tool.failed"]) {
      expect(mapOpenCodeEvent({ type, data: { sessionID, assistantMessageID: messageID } })).toEqual({
        type: "message.updated",
        data: { sessionID, messageID },
      })
    }
    expect(mapOpenCodeEvent({ type: "session.tool.success", data: { sessionID } })).toBeNull()
  })

  it("maps filesystem changes and validates them", () => {
    expect(mapOpenCodeEvent({ type: "filesystem.changed", data: { file: "/project/a.ts", event: "change" } })).toEqual({
      type: "file.changed",
      data: { file: "/project/a.ts", action: "change" },
    })
    expect(mapOpenCodeEvent({ type: "filesystem.changed", data: { file: "/project/a.ts", event: "rename" } })).toBeNull()
    expect(mapOpenCodeEvent({ type: "filesystem.changed", data: { event: "add" } })).toBeNull()
  })
})

describe("parseFrame", () => {
  it("parses a data frame", () => {
    expect(parseFrame('data: {"id":"evt_1","type":"session.idle","data":{"sessionID":"ses_1"}}')).toEqual({
      id: "evt_1",
      type: "session.idle",
      data: { sessionID: "ses_1" },
    })
  })

  it("joins multiple data lines", () => {
    expect(parseFrame('data: {"type":"x",\ndata: "data":{}}')?.type).toBe("x")
  })

  it("ignores comments, empty frames and malformed JSON", () => {
    expect(parseFrame(": heartbeat")).toBeNull()
    expect(parseFrame("")).toBeNull()
    expect(parseFrame("data: {oops")).toBeNull()
    expect(parseFrame('data: {"no":"type"}')).toBeNull()
  })

  it("defaults missing data to an empty object", () => {
    expect(parseFrame('data: {"type":"x"}')).toEqual({ id: undefined, type: "x", data: {} })
  })
})

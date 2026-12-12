import { describe, expect, it, vi } from "vitest"

import { Bridge } from "../src/bridge.js"
import type { OpenCodeTarget } from "../src/discovery.js"
import type { CompanionEvent } from "../src/events.js"
import { ClientHub } from "../src/hub.js"
import type { Logger } from "../src/logger.js"
import type { OpenCodeClient } from "../src/opencode/client.js"

const noopLogger: Logger = { debug() {}, info() {}, warn() {}, error() {} }

const target: OpenCodeTarget = {
  url: "http://127.0.0.1:1",
  username: "opencode",
  password: "test",
  info: { version: "2.4.1" },
  versionCheck: { status: "supported" },
  source: "discovery",
}

describe("Bridge", () => {
  it("reconnects after the event stream ends and asks clients to resync", async () => {
    const hub = new ClientHub()
    const broadcasts: CompanionEvent[] = []
    vi.spyOn(hub, "broadcast").mockImplementation((event) => {
      broadcasts.push(event)
    })
    let calls = 0
    const client = {
      subscribeEvents: async function* () {
        calls += 1
        yield { type: "session.idle", data: { sessionID: "ses_1" } }
        // Returning ends the stream; the bridge must reconnect.
      },
    } as unknown as OpenCodeClient
    const bridge = new Bridge({
      hub,
      logger: noopLogger,
      discovery: {},
      discover: async () => target,
      createClient: () => client,
      minDelayMs: 1,
      maxDelayMs: 2,
    })
    bridge.start()
    await vi.waitFor(() => expect(calls).toBeGreaterThanOrEqual(2), { timeout: 3000 })
    await bridge.stop()
    expect(broadcasts.filter((event) => event.type === "sync.required").length).toBeGreaterThanOrEqual(1)
    expect(broadcasts.some((event) => event.type === "session.status")).toBe(true)
  })

  it("reports a disconnected status with the error and keeps retrying", async () => {
    const hub = new ClientHub()
    const bridge = new Bridge({
      hub,
      logger: noopLogger,
      discovery: {},
      discover: async () => {
        throw new Error("no server")
      },
      minDelayMs: 5,
      maxDelayMs: 5,
    })
    bridge.start()
    await vi.waitFor(() => expect(bridge.getStatus().state).toBe("disconnected"))
    expect(bridge.getStatus().error).toContain("no server")
    expect(bridge.getStatus().attempts).toBeGreaterThanOrEqual(1)
    await bridge.stop()
  })

  it("refuses to stream against an unsupported major version", async () => {
    const hub = new ClientHub()
    const bridge = new Bridge({
      hub,
      logger: noopLogger,
      discovery: {},
      discover: async () => ({ ...target, versionCheck: { status: "unsupported", message: "V1 only" } }),
      minDelayMs: 5,
      maxDelayMs: 5,
    })
    bridge.start()
    await vi.waitFor(() => expect(bridge.getStatus().error).toContain("V1 only"))
    await bridge.stop()
  })
})

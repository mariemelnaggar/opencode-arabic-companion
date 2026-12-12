import { describe, expect, it } from "vitest"

import { discoverTarget } from "../src/discovery.js"
import { OpenCodeClient } from "../src/opencode/client.js"

/**
 * Optional live check against a locally running OpenCode V2 server.
 * It is read-only, never prints credentials, and skips when no server is available.
 */
describe("live OpenCode V2 compatibility (read-only)", () => {
  it("discovers, authenticates, lists sessions, reads messages and opens the event stream", async (ctx) => {
    let target
    try {
      target = await discoverTarget()
    } catch {
      ctx.skip()
      return
    }
    expect(target.versionCheck.status).not.toBe("unsupported")
    const client = new OpenCodeClient({
      url: target.url,
      username: target.username,
      password: target.password,
    })
    const info = (await client.getJson("/api/info")) as { version?: string }
    expect(typeof info.version).toBe("string")

    const sessions = (await client.getJson("/api/session", { limit: 1 })) as { data?: Array<{ id?: string }> }
    expect(Array.isArray(sessions.data)).toBe(true)
    const first = sessions.data?.[0]
    if (first?.id) {
      const page = (await client.getJson(`/api/session/${encodeURIComponent(first.id)}/message`, {
        limit: 1,
        order: "desc",
      })) as { data?: unknown[] }
      expect(Array.isArray(page.data)).toBe(true)
    }

    const controller = new AbortController()
    const iterator = client.subscribeEvents(["session.idle"], controller.signal)[Symbol.asyncIterator]()
    try {
      const event = await iterator.next()
      expect(event.done).toBe(false)
      expect(event.value?.type).toBe("server.connected")
    } finally {
      controller.abort()
    }
  }, 20_000)
})

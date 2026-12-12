import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { ServerResponse } from "node:http"

import { describe, expect, it, vi } from "vitest"

import type { Bridge } from "../src/bridge.js"
import { ClientHub } from "../src/hub.js"
import type { Logger } from "../src/logger.js"
import { buildApp } from "../src/server/app.js"
import { createSessionToken } from "../src/server/auth.js"

const noopLogger: Logger = { debug() {}, info() {}, warn() {}, error() {} }

const SESSION_RAW = {
  id: "ses_abc123",
  title: "جلسة",
  location: { directory: "/home/user/project" },
  time: { created: 1, updated: 2 },
  model: { id: "model", providerID: "provider" },
  secretField: "should-not-be-copied-verbatim",
}

const MESSAGE_RAW = {
  id: "msg_abc123",
  type: "assistant",
  native: { encrypted: "huge-blob" },
  content: [{ type: "text", text: "مرحبا", native: { encrypted: "blob" } }],
}

async function makeApp() {
  const uiDir = await mkdtemp(join(tmpdir(), "oc-companion-ui-"))
  await writeFile(join(uiDir, "index.html"), "<!doctype html><html><body>رفيق</body></html>", "utf8")
  const hub = new ClientHub()
  const getJson = vi.fn(async (path: string, query?: Record<string, unknown>) => {
    if (path === "/api/session") return { data: [SESSION_RAW] }
    if (path === "/api/session/ses_abc123/message") return { data: [MESSAGE_RAW], cursor: { next: "cursor-1" } }
    if (path === "/api/session/ses_abc123/message/msg_abc123") return MESSAGE_RAW
    return { path, query }
  })
  const forceReconnect = vi.fn()
  const bridge = {
    getStatus: () => ({ state: "connected", attempts: 0 }),
    getTarget: () => ({
      url: "http://127.0.0.1:49374",
      username: "opencode",
      password: "super-secret-password",
      info: { version: "2.4.1" },
      versionCheck: { status: "supported" },
      source: "discovery",
    }),
    requireClient: async () => ({ getJson }),
    forceReconnect,
  } as unknown as Bridge
  const token = createSessionToken()
  const app = await buildApp({
    hub,
    bridge,
    token,
    uiDir,
    companionVersion: "0.1.0",
    startedAt: 1,
    portRef: { port: 47822 },
    logger: noopLogger,
  })
  const headers = { host: "127.0.0.1:47822", cookie: `oc_companion_session=${token}` }
  return { app, token, headers, getJson, forceReconnect }
}

describe("companion HTTP server", () => {
  it("requires the session cookie for API calls", async () => {
    const { app } = await makeApp()
    const response = await app.inject({ method: "GET", url: "/api/status", headers: { host: "127.0.0.1:47822" } })
    expect(response.statusCode).toBe(401)
    await app.close()
  })

  it("rejects bad Host and cross-origin requests", async () => {
    const { app, headers } = await makeApp()
    const badHost = await app.inject({ method: "GET", url: "/api/status", headers: { ...headers, host: "evil.example:47822" } })
    expect(badHost.statusCode).toBe(400)
    const badOrigin = await app.inject({
      method: "GET",
      url: "/api/status",
      headers: { ...headers, origin: "http://evil.example" },
    })
    expect(badOrigin.statusCode).toBe(403)
    await app.close()
  })

  it("serves a plain health check without authentication (Windows connectivity test)", async () => {
    const { app } = await makeApp()
    const response = await app.inject({
      method: "GET",
      url: "/healthz",
      headers: { host: "localhost:47822" },
    })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ ok: true, service: "oc-ar-companion" })
    await app.close()
  })

  it("returns a friendly HTML page for unauthenticated browser navigation", async () => {
    const { app } = await makeApp()
    const response = await app.inject({
      method: "GET",
      url: "/",
      headers: { host: "127.0.0.1:47822", accept: "text/html" },
    })
    expect(response.statusCode).toBe(401)
    expect(response.headers["content-type"]).toContain("text/html")
    expect(response.body).toContain("لم تُفتح نافذة الرفيق بعد")
    await app.close()
  })

  it("returns JSON (not HTML) for unauthenticated API calls", async () => {
    const { app } = await makeApp()
    const response = await app.inject({
      method: "GET",
      url: "/api/status",
      headers: { host: "127.0.0.1:47822", accept: "text/html" },
    })
    expect(response.statusCode).toBe(401)
    expect(response.headers["content-type"]).toContain("application/json")
    await app.close()
  })

  it("explains an expired token as HTML for browser navigation", async () => {
    const { app } = await makeApp()
    const response = await app.inject({
      method: "GET",
      url: "/open?token=stale",
      headers: { host: "127.0.0.1:47822", accept: "text/html" },
    })
    expect(response.statusCode).toBe(401)
    expect(response.headers["content-type"]).toContain("text/html")
    expect(response.body).toContain("رابط التشغيل غير صالح")
    await app.close()
  })

  it("exchanges the one-time token for a cookie and redirects", async () => {
    const { app, token } = await makeApp()
    const good = await app.inject({
      method: "GET",
      url: `/open?token=${token}`,
      headers: { host: "127.0.0.1:47822" },
    })
    expect(good.statusCode).toBe(302)
    expect(good.headers.location).toBe("/")
    expect(String(good.headers["set-cookie"])).toContain("HttpOnly")
    const bad = await app.inject({ method: "GET", url: "/open?token=wrong", headers: { host: "127.0.0.1:47822" } })
    expect(bad.statusCode).toBe(401)
    await app.close()
  })

  it("serves status without leaking the OpenCode password", async () => {
    const { app, headers } = await makeApp()
    const response = await app.inject({ method: "GET", url: "/api/status", headers })
    expect(response.statusCode).toBe(200)
    const body = response.body
    expect(body).toContain('"version":"2.4.1"')
    expect(body).not.toContain("super-secret-password")
    expect(body).not.toContain("password")
    expect(response.headers["content-security-policy"]).toContain("default-src 'self'")
    expect(response.headers["x-content-type-options"]).toBe("nosniff")
    expect(response.headers["cache-control"]).toBe("no-store")
    await app.close()
  })

  it("proxies and trims sessions", async () => {
    const { app, headers, getJson } = await makeApp()
    const response = await app.inject({ method: "GET", url: "/api/sessions?limit=5", headers })
    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.data[0].id).toBe("ses_abc123")
    expect(body.data[0].title).toBe("جلسة")
    expect(body.data[0].directory).toBe("/home/user/project")
    expect(body.data[0].secretField).toBeUndefined()
    expect(getJson).toHaveBeenCalledWith("/api/session", { limit: 5, search: undefined, order: undefined })
    await app.close()
  })

  it("proxies messages and strips encrypted native payloads", async () => {
    const { app, headers } = await makeApp()
    const response = await app.inject({ method: "GET", url: "/api/sessions/ses_abc123/messages?limit=10&order=asc", headers })
    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.items[0].content[0].text).toBe("مرحبا")
    expect(body.items[0].native).toBeUndefined()
    expect(body.items[0].content[0].native).toBeUndefined()
    expect(body.cursor.next).toBe("cursor-1")
    await app.close()
  })

  it("proxies a single message", async () => {
    const { app, headers } = await makeApp()
    const response = await app.inject({ method: "GET", url: "/api/sessions/ses_abc123/messages/msg_abc123", headers })
    expect(response.statusCode).toBe(200)
    expect(response.json().id).toBe("msg_abc123")
    expect(response.json().native).toBeUndefined()
    await app.close()
  })

  it("validates ids, limits and message types", async () => {
    const { app, headers } = await makeApp()
    for (const url of [
      "/api/sessions/not-a-session/messages",
      "/api/sessions/ses_abc123/messages?limit=0",
      "/api/sessions/ses_abc123/messages?limit=201",
      "/api/sessions/ses_abc123/messages?type=bogus",
      "/api/sessions/ses_abc123/messages?cursor=bad%0Acursor",
    ]) {
      const response = await app.inject({ method: "GET", url, headers })
      expect(response.statusCode, url).toBe(400)
    }
    await app.close()
  })

  it("serves the built UI shell and falls back for unknown non-API routes", async () => {
    const { app, headers } = await makeApp()
    const root = await app.inject({ method: "GET", url: "/", headers })
    expect(root.statusCode).toBe(200)
    expect(root.body).toContain("رفيق")
    const fallback = await app.inject({ method: "GET", url: "/somewhere", headers })
    expect(fallback.statusCode).toBe(200)
    const missingApi = await app.inject({ method: "GET", url: "/api/nope", headers })
    expect(missingApi.statusCode).toBe(404)
    await app.close()
  })

  it("exposes a resync endpoint that only reconnects the read stream", async () => {
    const { app, headers, forceReconnect } = await makeApp()
    const response = await app.inject({ method: "POST", url: "/api/resync", headers })
    expect(response.statusCode).toBe(200)
    expect(forceReconnect).toHaveBeenCalledOnce()
    await app.close()
  })
})

describe("ClientHub", () => {
  function fakeResponse() {
    const chunks: string[] = []
    return {
      chunks,
      write(value: string) {
        chunks.push(value)
        return true
      },
      end() {},
      destroy() {},
    } as unknown as ServerResponse & { chunks: string[] }
  }

  it("broadcasts typed events as SSE frames", () => {
    const hub = new ClientHub()
    const client = fakeResponse()
    hub.add(client)
    hub.broadcast({ type: "sync.required", data: { reason: "test" } })
    expect(client.chunks.join("")).toContain('data: {"type":"sync.required","data":{"reason":"test"}}')
    hub.closeAll()
  })
})

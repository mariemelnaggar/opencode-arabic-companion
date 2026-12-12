import { render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { App } from "../src/App.js"

class MockEventSource {
  static instances: MockEventSource[] = []
  onmessage: ((event: { data: string }) => void) | null = null
  onopen: (() => void) | null = null
  onerror: (() => void) | null = null
  readonly url: string
  constructor(url: string) {
    this.url = url
    MockEventSource.instances.push(this)
  }
  close() {}
  emit(event: unknown) {
    this.onmessage?.({ data: JSON.stringify(event) })
  }
}

const STATUS = {
  companion: { version: "0.1.0", startedAt: 1, pid: 1 },
  opencode: { state: "connected", connected: true, version: "2.4.1", attempts: 0 },
  bridge: { state: "connected", attempts: 0 },
}

const SESSION = {
  id: "ses_test1",
  title: "جلسة تجريبية",
  directory: "/home/user/project",
  updated: Date.now(),
}

const MESSAGES = {
  items: [
    {
      id: "msg_1",
      type: "assistant",
      agent: "build",
      model: { id: "model", providerID: "provider" },
      content: [{ type: "text", text: "نص أولي" }],
      time: { created: Date.now() },
    },
  ],
  cursor: null,
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } })
}

beforeEach(() => {
  localStorage.clear()
  MockEventSource.instances = []
  vi.stubGlobal("EventSource", MockEventSource)
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
      const path = raw.split("?")[0] ?? raw
      if (path === "/api/status") return jsonResponse(STATUS)
      if (path === "/api/sessions") return jsonResponse({ data: [SESSION] })
      if (path === "/api/sessions/ses_test1/messages") return jsonResponse(MESSAGES)
      if (path === "/api/resync") return jsonResponse({ ok: true })
      return new Response(JSON.stringify({ error: { code: "not_found", message: path } }), { status: 404 })
    }),
  )
})

describe("App integration", () => {
  it("loads sessions, opens the first session, and renders messages", async () => {
    render(<App />)
    expect(await screen.findByText("جلسة تجريبية")).toBeInTheDocument()
    expect(await screen.findByText("نص أولي")).toBeInTheDocument()
    expect(screen.getByText("متصل")).toBeInTheDocument()
  })

  it("applies live text deltas from the SSE stream", async () => {
    render(<App />)
    await screen.findByText("نص أولي")
    await waitFor(() => expect(MockEventSource.instances.length).toBe(1))
    MockEventSource.instances[0]?.emit({
      type: "text.delta",
      data: { sessionID: "ses_test1", messageID: "msg_1", ordinal: 0, delta: " محدث" },
    })
    expect(await screen.findByText(/محدث/)).toBeInTheDocument()
  })

  it("shows the disconnected banner when the bridge reports a failure", async () => {
    render(<App />)
    await waitFor(() => expect(MockEventSource.instances.length).toBe(1))
    MockEventSource.instances[0]?.emit({
      type: "bridge.status",
      data: { state: "disconnected", attempts: 2, error: "تعذر الوصول إلى خادم OpenCode" },
    })
    expect(await screen.findByText("تعذّر الاتصال بخادم OpenCode")).toBeInTheDocument()
    expect(screen.getByText("تعذر الوصول إلى خادم OpenCode")).toBeInTheDocument()
  })
})

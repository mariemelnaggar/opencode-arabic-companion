import { fireEvent, render, screen, waitFor } from "@testing-library/react"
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
  companion: { version: "0.1.0", startedAt: 1, pid: 1, directory: "/project" },
  opencode: { state: "connected", connected: true, version: "2.4.1", attempts: 0 },
  bridge: { state: "connected", attempts: 0 },
}

const SESSION = { id: "ses_test1", title: "جلسة تجريبية", directory: "/project", updated: 20 }

const MESSAGES = {
  items: [
    {
      id: "msg_1",
      type: "assistant",
      agent: "build",
      model: { id: "model", providerID: "provider" },
      content: [{ type: "text", text: "نص أولي" }],
      time: { created: 1 },
    },
  ],
  cursor: null,
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
}

interface FetchOptions {
  status?: typeof STATUS
  sessions?: Array<typeof SESSION>
  failSessions?: string | null
  unauthorized?: boolean
}

function installFetch(options: FetchOptions = {}) {
  const holder = { ...options }
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
      const path = raw.split("?")[0] ?? raw
      if (holder.unauthorized) {
        return jsonResponse({ error: { code: "auth.required", message: "افتح رابط التشغيل" } }, 401)
      }
      if (path === "/api/status") return jsonResponse(holder.status ?? STATUS)
      if (path === "/api/sessions") {
        if (holder.failSessions) {
          return jsonResponse({ error: { code: "opencode.unavailable", message: holder.failSessions } }, 503)
        }
        return jsonResponse({ data: holder.sessions ?? [SESSION] })
      }
      if (path.startsWith("/api/sessions/") && path.endsWith("/messages")) return jsonResponse(MESSAGES)
      if (path === "/api/resync") return jsonResponse({ ok: true })
      return jsonResponse({ error: { code: "not_found", message: path } }, 404)
    }),
  )
  return holder
}

beforeEach(() => {
  localStorage.clear()
  MockEventSource.instances = []
  vi.stubGlobal("EventSource", MockEventSource)
  installFetch()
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

  it("shows a clear error with retry instead of an endless loading state", async () => {
    const holder = installFetch({ failSessions: "خادم OpenCode غير متاح" })
    render(<App />)
    expect(await screen.findByText("تعذر تحميل الجلسات.")).toBeInTheDocument()
    expect(screen.getByText("خادم OpenCode غير متاح")).toBeInTheDocument()

    holder.failSessions = null
    fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }))
    expect(await screen.findByText("جلسة تجريبية")).toBeInTheDocument()
  })

  it("explains an unauthorized response", async () => {
    installFetch({ unauthorized: true })
    render(<App />)
    expect(await screen.findByText(/غير مصرّح/)).toBeInTheDocument()
  })

  it("shows a stream banner when the event source errors", async () => {
    render(<App />)
    await waitFor(() => expect(MockEventSource.instances.length).toBe(1))
    MockEventSource.instances[0]?.onerror?.()
    expect(await screen.findByText(/انقطع البث المباشر/)).toBeInTheDocument()
  })

  it("prefers the session of the companion's project when auto-selecting", async () => {
    installFetch({
      sessions: [
        { id: "ses_other", title: "مشروع آخر", directory: "/elsewhere", updated: 99 },
        { id: "ses_project", title: "جلسة المشروع", directory: "/project", updated: 10 },
      ],
    })
    render(<App />)
    const item = await screen.findByRole("button", { name: /جلسة المشروع/ })
    await waitFor(() => expect(item).toHaveAttribute("aria-current", "true"))
  })

  it("adds filesystem activity to the read-only feed", async () => {
    render(<App />)
    await screen.findByText("نص أولي")
    await waitFor(() => expect(MockEventSource.instances.length).toBe(1))
    MockEventSource.instances[0]?.emit({ type: "file.changed", data: { file: "/project/src/a.ts", action: "change" } })
    expect(await screen.findByText("/project/src/a.ts")).toBeInTheDocument()
    expect(screen.getByText("نشاط الملفات")).toBeInTheDocument()
  })
})

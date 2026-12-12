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
  companion: { version: "0.1.0", startedAt: 1, pid: 1, directory: "/project" },
  opencode: { state: "connected", connected: true, version: "2.4.1", attempts: 0 },
  bridge: { state: "connected", attempts: 0 },
}

const SESSION = { id: "ses_test1", title: "جلسة تجريبية", directory: "/project", updated: 20 }

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
}

interface FetchOptions {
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
      if (path === "/api/status") return jsonResponse(STATUS)
      if (path === "/api/sessions") {
        if (holder.failSessions) {
          return jsonResponse({ error: { code: "opencode.unavailable", message: holder.failSessions } }, 503)
        }
        return jsonResponse({ data: holder.sessions ?? [SESSION] })
      }
      if (path.startsWith("/api/sessions/") && path.endsWith("/messages")) {
        const sessionID = decodeURIComponent(path.split("/")[3] ?? "")
        return jsonResponse({
          items: [
            {
              id: `msg_${sessionID}`,
              type: "assistant",
              agent: "build",
              model: { id: "test-model", providerID: "test-provider" },
              content: [{ type: "text", text: `رسالة ${sessionID}` }],
              time: { created: 1 },
            },
          ],
          cursor: null,
        })
      }
      return jsonResponse({ error: { code: "not_found", message: path } }, 404)
    }),
  )
  return holder
}

beforeEach(() => {
  MockEventSource.instances = []
  vi.stubGlobal("EventSource", MockEventSource)
  installFetch()
})

describe("read-only reading page", () => {
  it("automatically loads the active session and renders its messages", async () => {
    const { container } = render(<App />)
    expect(await screen.findByText("رسالة ses_test1")).toBeInTheDocument()
    expect(screen.getByText("رفيق OpenCode العربي")).toBeInTheDocument()
    expect(screen.getByText("جلسة تجريبية")).toBeInTheDocument()
    expect(container.textContent).toContain("OpenCode 2.4.1")
  })

  it("renders no interactive elements at all", async () => {
    const { container } = render(<App />)
    await screen.findByText("رسالة ses_test1")
    expect(
      container.querySelectorAll(
        "button, input, select, textarea, a, details, summary, [role='button'], [contenteditable='true']",
      ),
    ).toHaveLength(0)
  })

  it("applies live streaming deltas", async () => {
    render(<App />)
    await screen.findByText("رسالة ses_test1")
    await waitFor(() => expect(MockEventSource.instances.length).toBe(1))
    const source = MockEventSource.instances[0]
    source?.emit({ type: "text.started", data: { sessionID: "ses_test1", messageID: "msg_ses_test1", ordinal: 0 } })
    source?.emit({
      type: "text.delta",
      data: { sessionID: "ses_test1", messageID: "msg_ses_test1", ordinal: 0, delta: " متدفق" },
    })
    expect(await screen.findByText(/متدفق/)).toBeInTheDocument()
  })

  it("shows a plain error message (with automatic retry) when OpenCode is unavailable", async () => {
    installFetch({ failSessions: "خادم OpenCode غير متاح" })
    const { container } = render(<App />)
    expect(await screen.findByText("تعذر الاتصال بخادم OpenCode.")).toBeInTheDocument()
    expect(screen.getByText("خادم OpenCode غير متاح")).toBeInTheDocument()
    expect(screen.getByText("تتم إعادة المحاولة تلقائيًا…")).toBeInTheDocument()
    expect(container.querySelectorAll("button")).toHaveLength(0)
  })

  it("explains an unauthorized run without hanging", async () => {
    installFetch({ unauthorized: true })
    render(<App />)
    expect(await screen.findByText(/رابط التشغيل/)).toBeInTheDocument()
  })

  it("prefers the session of the companion's project", async () => {
    installFetch({
      sessions: [
        { id: "ses_other", title: "مشروع آخر", directory: "/elsewhere", updated: 99 },
        { id: "ses_project", title: "جلسة المشروع", directory: "/project", updated: 10 },
      ],
    })
    render(<App />)
    expect(await screen.findByText("رسالة ses_project")).toBeInTheDocument()
  })

  it("follows a session that becomes active, without any user action", async () => {
    installFetch({
      sessions: [
        { id: "ses_a", title: "جلسة أ", directory: "/project", updated: 30 },
        { id: "ses_b", title: "جلسة ب", directory: "/project", updated: 10 },
      ],
    })
    render(<App />)
    expect(await screen.findByText("رسالة ses_a")).toBeInTheDocument()
    await waitFor(() => expect(MockEventSource.instances.length).toBe(1))
    MockEventSource.instances[0]?.emit({
      type: "session.activity",
      data: { sessionID: "ses_b", activity: "started" },
    })
    expect(await screen.findByText("رسالة ses_b")).toBeInTheDocument()
  })

  it("keeps the reading page when the live stream drops and reconnects", async () => {
    render(<App />)
    await screen.findByText("رسالة ses_test1")
    await waitFor(() => expect(MockEventSource.instances.length).toBe(1))
    const source = MockEventSource.instances[0]
    source?.onerror?.()
    expect(await screen.findByText(/البث ينقطع ويعيد المحاولة/)).toBeInTheDocument()
    source?.onopen?.()
    await waitFor(() => expect(screen.getByText("متصل")).toBeInTheDocument())
  })
})

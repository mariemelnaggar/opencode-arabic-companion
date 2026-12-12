import { render, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { App } from "../src/App.js"

const baseUrl = process.env.COMPANION_LIVE_URL
const token = process.env.COMPANION_LIVE_TOKEN

/**
 * Optional live integration: renders the real UI against the running companion
 * backend and OpenCode server. Skipped unless both env vars are provided.
 * Read-only; never prints the token.
 */
describe.skipIf(!baseUrl || !token)("live companion reader", () => {
  it("renders actual OpenCode messages from the running server", async () => {
    const realFetch = globalThis.fetch
    expect(typeof realFetch).toBe("function")

    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
      const absolute = new URL(raw, baseUrl).toString()
      const headers = new Headers(init?.headers)
      headers.set("cookie", `oc_companion_session=${encodeURIComponent(token ?? "")}`)
      return realFetch(absolute, { ...init, headers })
    })

    class NoopEventSource {
      onmessage: ((event: MessageEvent) => void) | null = null
      onopen: (() => void) | null = null
      onerror: (() => void) | null = null
      close() {}
    }
    vi.stubGlobal("EventSource", NoopEventSource)

    const { container } = render(<App />)
    await waitFor(() => expect(container.querySelectorAll(".message").length).toBeGreaterThan(0), {
      timeout: 20_000,
    })
    const text = container.textContent ?? ""
    expect(text.length).toBeGreaterThan(100)
    // The reading page is non-interactive.
    expect(container.querySelectorAll("button, input, a, details, summary")).toHaveLength(0)

    vi.unstubAllGlobals()
  }, 30_000)
})

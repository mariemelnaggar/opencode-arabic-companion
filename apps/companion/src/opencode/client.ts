import { basicAuthHeader } from "./auth.js"

export interface OpenCodeEvent {
  id?: string
  type: string
  data: Record<string, unknown>
}

export class OpenCodeHttpError extends Error {
  override name = "OpenCodeHttpError"
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export interface OpenCodeClientOptions {
  url: string
  username: string
  password: string
  fetchImpl?: typeof fetch
  requestTimeoutMs?: number
}

const MAX_FRAME_BYTES = 2 * 1024 * 1024
const MAX_BUFFER_BYTES = 8 * 1024 * 1024

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/**
 * Minimal read-only client for the OpenCode V2 HTTP API.
 * It only performs GET requests and never sends prompts, approvals or mutations.
 */
export class OpenCodeClient {
  readonly baseUrl: URL
  private readonly username: string
  private readonly password: string
  private readonly fetchImpl: typeof fetch
  private readonly requestTimeoutMs: number

  constructor(options: OpenCodeClientOptions) {
    this.baseUrl = new URL(options.url)
    this.username = options.username
    this.password = options.password
    this.fetchImpl = options.fetchImpl ?? fetch
    this.requestTimeoutMs = options.requestTimeoutMs ?? 10_000
  }

  private authHeader(): string {
    return basicAuthHeader(this.username, this.password)
  }

  private buildUrl(pathname: string, query?: Record<string, string | number | undefined>): URL {
    if (!pathname.startsWith("/api/") || pathname.includes("..")) {
      throw new Error(`مسار API غير مسموح: ${pathname}`)
    }
    const url = new URL(pathname, this.baseUrl)
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value === undefined) continue
      url.searchParams.set(key, String(value))
    }
    return url
  }

  async getJson(
    pathname: string,
    query?: Record<string, string | number | undefined>,
    options: { signal?: AbortSignal } = {},
  ): Promise<unknown> {
    const url = this.buildUrl(pathname, query)
    const timeout = AbortSignal.timeout(this.requestTimeoutMs)
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
    const response = await this.fetchImpl(url, {
      method: "GET",
      headers: { accept: "application/json", authorization: this.authHeader() },
      redirect: "error",
      signal,
    })
    if (!response.ok) {
      throw new OpenCodeHttpError(response.status, `OpenCode أعاد HTTP ${response.status} عند ${url.pathname}`)
    }
    return response.json()
  }

  /**
   * Subscribe to the OpenCode SSE stream. Frames are `data: {id,type,data}` JSON
   * objects plus `: heartbeat` comments. Unknown or malformed frames are ignored.
   */
  async *subscribeEvents(types: readonly string[] | undefined, signal: AbortSignal): AsyncGenerator<OpenCodeEvent> {
    const url = this.buildUrl("/api/event")
    for (const type of types ?? []) url.searchParams.append("types", type)
    const response = await this.fetchImpl(url, {
      method: "GET",
      headers: { accept: "text/event-stream", authorization: this.authHeader() },
      redirect: "error",
      signal,
    })
    if (!response.ok || !response.body) {
      throw new OpenCodeHttpError(response.status, `تعذر فتح بث أحداث OpenCode (HTTP ${response.status})`)
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ""
    try {
      while (!signal.aborted) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        if (buffer.length > MAX_BUFFER_BYTES) throw new Error("تجاوز بث OpenCode الحد الأقصى للحجم.")
        let match: RegExpExecArray | null
        const separator = /\r?\n\r?\n/g
        while ((match = separator.exec(buffer)) !== null) {
          const frame = buffer.slice(0, match.index)
          buffer = buffer.slice(match.index + match[0].length)
          separator.lastIndex = 0
          const event = parseFrame(frame)
          if (event) yield event
        }
      }
    } finally {
      try {
        await reader.cancel()
      } catch {
        // already closed
      }
      reader.releaseLock()
    }
  }
}

export function parseFrame(frame: string): OpenCodeEvent | null {
  const dataLines: string[] = []
  for (const line of frame.split(/\r?\n/)) {
    if (line.startsWith(":")) continue
    if (line.startsWith("data:")) {
      const value = line.slice(5)
      dataLines.push(value.startsWith(" ") ? value.slice(1) : value)
    }
  }
  if (dataLines.length === 0) return null
  const payload = dataLines.join("\n")
  if (payload.length > MAX_FRAME_BYTES) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(payload)
  } catch {
    return null
  }
  if (!isRecord(parsed)) return null
  const type = parsed.type
  if (typeof type !== "string" || type.length === 0 || type.length > 200) return null
  const data = isRecord(parsed.data) ? parsed.data : {}
  return { id: typeof parsed.id === "string" ? parsed.id : undefined, type, data }
}

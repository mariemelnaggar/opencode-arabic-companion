import type { CompanionEvent, CompanionStatus, MessageRecord, WireMessagesPage, WireSession } from "./types.js"

export class ApiError extends Error {
  override name = "ApiError"
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message)
  }
}

const REQUEST_TIMEOUT_MS = 15_000

function timeoutSignal(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    return AbortSignal.timeout(ms)
  }
  return undefined
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      credentials: "same-origin",
      ...init,
      signal: init?.signal ?? timeoutSignal(REQUEST_TIMEOUT_MS),
      headers: { accept: "application/json", ...(init?.headers ?? {}) },
    })
  } catch (error) {
    const name = (error as Error).name
    if (name === "TimeoutError" || name === "AbortError") {
      throw new ApiError("انتهت مهلة الاتصال بالخادم المحلي. تأكد أن الرفيق ما زال يعمل.", 0, "timeout")
    }
    throw new ApiError("تعذر الاتصال بالخادم المحلي. شغّل `pnpm companion` أولًا.", 0, "network")
  }
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    body = null
  }
  if (!response.ok) {
    const error =
      body && typeof body === "object" && "error" in body
        ? ((body as { error?: { message?: string; code?: string } }).error ?? {})
        : {}
    throw new ApiError(error.message ?? `HTTP ${response.status}`, response.status, error.code)
  }
  return body as T
}

export interface SessionsParams {
  search?: string
  limit?: number
  order?: "asc" | "desc"
}

export const api = {
  status: () => request<CompanionStatus>("/api/status"),
  sessions: (params: SessionsParams = {}) => {
    const query = new URLSearchParams()
    if (params.search) query.set("search", params.search)
    if (params.limit) query.set("limit", String(params.limit))
    if (params.order) query.set("order", params.order)
    const suffix = query.size > 0 ? `?${query.toString()}` : ""
    return request<{ data: WireSession[] }>(`/api/sessions${suffix}`)
  },
  messages: (
    sessionID: string,
    params: { limit?: number; order?: "asc" | "desc"; cursor?: string } = {},
  ) => {
    const query = new URLSearchParams()
    if (params.limit) query.set("limit", String(params.limit))
    if (params.order) query.set("order", params.order)
    if (params.cursor) query.set("cursor", params.cursor)
    const suffix = query.size > 0 ? `?${query.toString()}` : ""
    return request<WireMessagesPage>(`/api/sessions/${encodeURIComponent(sessionID)}/messages${suffix}`)
  },
  message: (sessionID: string, messageID: string) =>
    request<MessageRecord>(
      `/api/sessions/${encodeURIComponent(sessionID)}/messages/${encodeURIComponent(messageID)}`,
    ),
  resync: () => request<{ ok: boolean }>("/api/resync", { method: "POST" }),
}

export interface EventHandlers {
  onEvent(event: CompanionEvent): void
  onOpen?(): void
  onError?(): void
}

/** Subscribe to the companion's SSE stream. EventSource reconnects automatically. */
export function connectEvents(handlers: EventHandlers): () => void {
  if (typeof EventSource === "undefined") {
    handlers.onError?.()
    return () => {}
  }
  const source = new EventSource("/api/events")
  let opened = false
  source.onmessage = (message) => {
    try {
      const parsed = JSON.parse(message.data) as CompanionEvent
      if (parsed && typeof parsed.type === "string") handlers.onEvent(parsed)
    } catch {
      // Ignore malformed frames; the server only forwards validated events.
    }
  }
  source.onopen = () => {
    const isReconnect = opened
    opened = true
    handlers.onOpen?.()
    if (isReconnect) handlers.onEvent({ type: "sync.required", data: { reason: "eventstream.reconnected" } })
  }
  source.onerror = () => handlers.onError?.()
  return () => source.close()
}

export interface WireModelRef {
  id: string
  providerID: string
  variant?: string
}

export interface WireSession {
  id: string
  title: string
  directory?: string
  parentID?: string
  archived?: boolean
  agent?: string
  model?: WireModelRef
  created?: number
  updated?: number
  busy?: number
  idle?: number
  outcome?: string
}

export interface WireCursor {
  previous?: string
  next?: string
}

export interface WireMessagesPage {
  items: Record<string, unknown>[]
  cursor: WireCursor | null
}

const SESSION_ID = /^ses_[A-Za-z0-9]+$/
const MESSAGE_ID = /^msg_[A-Za-z0-9]+$/
const MAX_CURSOR_LENGTH = 2048

export function isSessionId(value: unknown): value is string {
  return typeof value === "string" && SESSION_ID.test(value)
}

export function isMessageId(value: unknown): value is string {
  return typeof value === "string" && MESSAGE_ID.test(value)
}

export function isWireCursor(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_CURSOR_LENGTH && !/[\r\n]/.test(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined
}

export function toWireSession(raw: unknown): WireSession | null {
  if (!isRecord(raw) || !isSessionId(raw.id)) return null
  const location = isRecord(raw.location) ? raw.location : undefined
  const time = isRecord(raw.time) ? raw.time : undefined
  const model = isRecord(raw.model)
    ? {
        id: asString(raw.model.id) ?? "",
        providerID: asString(raw.model.providerID) ?? "",
        variant: asString(raw.model.variant),
      }
    : undefined
  return {
    id: raw.id,
    title: asString(raw.title)?.slice(0, 500) ?? "(بدون عنوان)",
    directory: asString(location?.directory),
    parentID: isSessionId(raw.parentID) ? raw.parentID : undefined,
    archived: typeof raw.archived === "boolean" ? raw.archived : undefined,
    agent: asString(raw.agent),
    model,
    created: asNumber(time?.created),
    updated: asNumber(time?.updated),
    busy: asNumber(time?.busy),
    idle: asNumber(time?.idle),
    outcome: asString(raw.outcome),
  }
}

/**
 * Strip non-human-readable payloads (encrypted reasoning blobs) and keep the
 * original text, tool inputs/outputs and metadata intact for display.
 */
export function stripNative(value: unknown, depth = 0): unknown {
  if (depth > 16) return null
  if (Array.isArray(value)) return value.map((item) => stripNative(item, depth + 1))
  if (!isRecord(value)) return value
  const output: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (key === "native" || key === "reasoningEncryptedContent") continue
    output[key] = stripNative(entry, depth + 1)
  }
  return output
}

export function sanitizeMessage(raw: unknown): Record<string, unknown> | null {
  if (!isRecord(raw) || !isMessageId(raw.id) || typeof raw.type !== "string") return null
  const cleaned = stripNative(raw)
  if (!isRecord(cleaned)) return null
  if (Array.isArray(cleaned.content)) {
    cleaned.content = cleaned.content.filter(
      (part) => isRecord(part) && typeof part.type === "string" && part.type.length <= 100,
    )
  }
  cleaned.id = raw.id
  cleaned.type = raw.type.slice(0, 100)
  return cleaned
}

export function sanitizeMessagesPage(raw: unknown): WireMessagesPage | null {
  if (!isRecord(raw) || !Array.isArray(raw.data)) return null
  const items = raw.data.map(sanitizeMessage).filter((item): item is Record<string, unknown> => item !== null)
  const cursorRaw = isRecord(raw.cursor) ? raw.cursor : undefined
  const cursor: WireCursor | null = cursorRaw
    ? {
        previous: isWireCursor(cursorRaw.previous) ? cursorRaw.previous : undefined,
        next: isWireCursor(cursorRaw.next) ? cursorRaw.next : undefined,
      }
    : null
  return { items, cursor }
}

export function sanitizeSessions(raw: unknown): WireSession[] {
  if (!isRecord(raw) || !Array.isArray(raw.data)) return []
  return raw.data.map(toWireSession).filter((session): session is WireSession => session !== null)
}

export type ConnectionState = "connecting" | "connected" | "disconnected"

export interface BridgeStatus {
  state: ConnectionState
  attempts: number
  lastEventAt?: number
  nextRetryAt?: number
  error?: string
}

export interface CompanionStatus {
  companion: { version: string; startedAt: number; pid: number; directory?: string }
  opencode: {
    state: ConnectionState
    connected: boolean
    url?: string
    version?: string
    compatibility?: { status: "supported" | "unverified" | "unsupported"; message?: string }
    lastEventAt?: number
    attempts: number
    error?: string
    nextRetryAt?: number
  }
  bridge: BridgeStatus
}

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

export type MessageRecord = Record<string, unknown>

export interface WireMessagesPage {
  items: MessageRecord[]
  cursor: WireCursor | null
}

export interface ToolState {
  status?: string
  input?: unknown
  output?: unknown
  metadata?: Record<string, unknown>
  title?: string
  error?: unknown
}

export interface ContentPart {
  type: string
  text?: string
  name?: string
  id?: string
  state?: ToolState
  time?: { created?: number; completed?: number }
}

export type CompanionEvent =
  | { type: "bridge.status"; data: BridgeStatus }
  | { type: "sync.required"; data: { reason: string } }
  | { type: "session.changed"; data: { action: "created" | "renamed" | "updated" | "deleted"; sessionID: string } }
  | { type: "session.status"; data: { sessionID: string; status: { type: string; message?: string; attempt?: number } } }
  | { type: "session.activity"; data: { sessionID: string; activity: "started" | "finished" | "failed" | "interrupted" } }
  | { type: "text.started"; data: { sessionID: string; messageID: string; ordinal: number } }
  | { type: "text.delta"; data: { sessionID: string; messageID: string; ordinal: number; delta: string } }
  | { type: "text.ended"; data: { sessionID: string; messageID: string; ordinal: number; text: string } }
  | { type: "message.updated"; data: { sessionID: string; messageID: string } }
  | { type: "file.changed"; data: { file: string; action: "add" | "change" | "unlink" } }

export interface FileChange {
  file: string
  action: "add" | "change" | "unlink"
  at: number
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function messageType(message: MessageRecord): string {
  return typeof message.type === "string" ? message.type : "unknown"
}

export function messageID(message: MessageRecord): string {
  return typeof message.id === "string" ? message.id : ""
}

export function messageCreated(message: MessageRecord): number | undefined {
  const time = message.time
  if (!isRecord(time)) return undefined
  return typeof time.created === "number" ? time.created : undefined
}

export function messageContent(message: MessageRecord): ContentPart[] {
  if (!Array.isArray(message.content)) return []
  return message.content.filter((part): part is ContentPart => isRecord(part) && typeof part.type === "string")
}

/** User messages carry a plain `text` field; assistant messages carry content parts. */
export function messageText(message: MessageRecord): string {
  if (typeof message.text === "string") return message.text
  return messageContent(message)
    .filter((part) => part.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("\n\n")
}

export function modelLabel(message: MessageRecord): string | undefined {
  const model = message.model
  if (!isRecord(model)) return undefined
  const id = typeof model.id === "string" ? model.id : undefined
  const provider = typeof model.providerID === "string" ? model.providerID : undefined
  if (id && provider) return `${provider}/${id}`
  return id ?? provider
}

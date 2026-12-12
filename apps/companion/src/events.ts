import type { OpenCodeEvent } from "./opencode/client.js"

export interface BridgeStatus {
  state: "connecting" | "connected" | "disconnected"
  attempts: number
  lastEventAt?: number
  nextRetryAt?: number
  error?: string
}

export interface SessionStatusSummary {
  type: string
  message?: string
  attempt?: number
}

export type CompanionEvent =
  | { type: "bridge.status"; data: BridgeStatus }
  | { type: "sync.required"; data: { reason: string } }
  | { type: "session.changed"; data: { action: "created" | "renamed" | "updated" | "deleted"; sessionID: string } }
  | { type: "session.status"; data: { sessionID: string; status: SessionStatusSummary } }
  | { type: "session.activity"; data: { sessionID: string; activity: "started" | "finished" | "failed" | "interrupted" } }
  | { type: "text.started"; data: { sessionID: string; messageID: string; ordinal: number } }
  | { type: "text.delta"; data: { sessionID: string; messageID: string; ordinal: number; delta: string } }
  | { type: "text.ended"; data: { sessionID: string; messageID: string; ordinal: number; text: string } }
  | { type: "message.updated"; data: { sessionID: string; messageID: string } }
  | { type: "file.changed"; data: { file: string; action: "add" | "change" | "unlink" } }

const MAX_TEXT = 2 * 1024 * 1024
const MAX_DELTA = 256 * 1024

function stringField(data: Record<string, unknown>, key: string): string | undefined {
  const value = data[key]
  return typeof value === "string" && value.length > 0 && value.length <= 500 ? value : undefined
}

function ordinalField(data: Record<string, unknown>): number | undefined {
  const value = data.ordinal
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER
    ? value
    : undefined
}

function summarizeStatus(raw: unknown): SessionStatusSummary {
  if (typeof raw !== "object" || raw === null) return { type: "unknown" }
  const record = raw as Record<string, unknown>
  const type = typeof record.type === "string" && record.type.length <= 50 ? record.type : "unknown"
  return {
    type,
    message: typeof record.message === "string" ? record.message.slice(0, 1000) : undefined,
    attempt: typeof record.attempt === "number" ? record.attempt : undefined,
  }
}

/** Map a raw OpenCode event to the small, validated event set forwarded to the browser. */
export function mapOpenCodeEvent(event: OpenCodeEvent): CompanionEvent | null {
  const data = event.data
  const sessionID = stringField(data, "sessionID")
  switch (event.type) {
    case "session.created":
      return sessionID ? { type: "session.changed", data: { action: "created", sessionID } } : null
    case "session.renamed":
    case "session.metadata.updated":
    case "session.moved":
      return sessionID ? { type: "session.changed", data: { action: "renamed", sessionID } } : null
    case "session.deleted":
      return sessionID ? { type: "session.changed", data: { action: "deleted", sessionID } } : null
    case "session.status":
      return sessionID ? { type: "session.status", data: { sessionID, status: summarizeStatus(data.status) } } : null
    case "session.idle":
      return sessionID ? { type: "session.status", data: { sessionID, status: { type: "idle" } } } : null
    case "session.execution.started":
      return sessionID ? { type: "session.activity", data: { sessionID, activity: "started" } } : null
    case "session.execution.succeeded":
      return sessionID ? { type: "session.activity", data: { sessionID, activity: "finished" } } : null
    case "session.execution.failed":
      return sessionID ? { type: "session.activity", data: { sessionID, activity: "failed" } } : null
    case "session.execution.interrupted":
      return sessionID ? { type: "session.activity", data: { sessionID, activity: "interrupted" } } : null
    case "session.text.started": {
      const messageID = stringField(data, "assistantMessageID")
      const ordinal = ordinalField(data)
      return sessionID && messageID && ordinal !== undefined
        ? { type: "text.started", data: { sessionID, messageID, ordinal } }
        : null
    }
    case "session.text.delta": {
      const messageID = stringField(data, "assistantMessageID")
      const ordinal = ordinalField(data)
      const delta = typeof data.delta === "string" ? data.delta : undefined
      if (!sessionID || !messageID || ordinal === undefined || delta === undefined || delta.length > MAX_DELTA) return null
      return { type: "text.delta", data: { sessionID, messageID, ordinal, delta } }
    }
    case "session.text.ended": {
      const messageID = stringField(data, "assistantMessageID")
      const ordinal = ordinalField(data)
      const text = typeof data.text === "string" ? data.text : undefined
      if (!sessionID || !messageID || ordinal === undefined || text === undefined || text.length > MAX_TEXT) return null
      return { type: "text.ended", data: { sessionID, messageID, ordinal, text } }
    }
    case "session.message.content.updated": {
      const messageID = stringField(data, "messageID")
      return sessionID && messageID ? { type: "message.updated", data: { sessionID, messageID } } : null
    }
    case "session.tool.called":
    case "session.tool.progress":
    case "session.tool.success":
    case "session.tool.failed":
    case "session.tool.input.started":
    case "session.tool.input.delta":
    case "session.tool.input.ended": {
      // Tool parts are rendered from the message projection, so a tool event
      // simply asks the reader to reconcile that message.
      const messageID = stringField(data, "assistantMessageID")
      return sessionID && messageID ? { type: "message.updated", data: { sessionID, messageID } } : null
    }
    case "filesystem.changed": {
      const file = typeof data.file === "string" && data.file.length > 0 && data.file.length <= 4096 ? data.file : undefined
      const action = data.event === "add" || data.event === "change" || data.event === "unlink" ? data.event : undefined
      return file && action ? { type: "file.changed", data: { file, action } } : null
    }
    default:
      return null
  }
}

/** Event types requested from OpenCode; everything else is never subscribed to. */
export const FORWARDED_EVENT_TYPES = [
  "session.created",
  "session.renamed",
  "session.metadata.updated",
  "session.moved",
  "session.deleted",
  "session.status",
  "session.idle",
  "session.execution.started",
  "session.execution.succeeded",
  "session.execution.failed",
  "session.execution.interrupted",
  "session.text.started",
  "session.text.delta",
  "session.text.ended",
  "session.tool.called",
  "session.tool.progress",
  "session.tool.success",
  "session.tool.failed",
  "session.tool.input.started",
  "session.tool.input.delta",
  "session.tool.input.ended",
  "filesystem.changed",
] as const

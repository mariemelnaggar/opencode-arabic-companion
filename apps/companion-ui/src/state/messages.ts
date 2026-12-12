import type { CompanionEvent, MessageRecord, WireCursor } from "../api/types.js"
import { messageCreated, messageID } from "../api/types.js"

export interface LiveText {
  text: string
  lastOrdinal: number
  streaming: boolean
}

export interface MessagesState {
  sessionID: string | null
  order: string[]
  byId: Record<string, MessageRecord>
  /** key = `${messageID}:${ordinal}` */
  live: Record<string, LiveText>
  cursor: WireCursor | null
  hasOlder: boolean
  refetchTick: number
}

export const initialMessagesState: MessagesState = {
  sessionID: null,
  order: [],
  byId: {},
  live: {},
  cursor: null,
  hasOlder: false,
  refetchTick: 0,
}

export type MessagesAction =
  | { type: "reset"; sessionID: string }
  | { type: "loaded"; sessionID: string; mode: "initial" | "older" | "refresh"; items: MessageRecord[]; cursor: WireCursor | null }
  | { type: "event"; event: CompanionEvent }
  | { type: "requestRefetch" }

export function liveKey(id: string, ordinal: number): string {
  return `${id}:${ordinal}`
}

function textPartByOrdinal(message: MessageRecord, ordinal: number): string | undefined {
  const content = Array.isArray(message.content) ? message.content : []
  const textParts = content.filter(
    (part): part is Record<string, unknown> =>
      typeof part === "object" && part !== null && (part as Record<string, unknown>).type === "text",
  )
  const part = textParts[ordinal]
  return typeof part?.text === "string" ? part.text : undefined
}

function sessionScoped(event: CompanionEvent): string | undefined {
  if ("sessionID" in event.data) return (event.data as { sessionID?: string }).sessionID
  return undefined
}

export function messagesReducer(state: MessagesState, action: MessagesAction): MessagesState {
  switch (action.type) {
    case "reset":
      return { ...initialMessagesState, sessionID: action.sessionID }

    case "loaded": {
      if (action.sessionID !== state.sessionID) return state
      if (action.mode === "initial") {
        const ids = action.items.map(messageID).filter(Boolean)
        const byId: Record<string, MessageRecord> = {}
        for (const item of action.items) {
          const id = messageID(item)
          if (id) byId[id] = item
        }
        const live: Record<string, LiveText> = {}
        for (const [key, entry] of Object.entries(state.live)) {
          const id = key.slice(0, key.lastIndexOf(":"))
          if (entry.streaming && byId[id]) live[key] = entry
        }
        return {
          ...state,
          order: [...new Set(ids)],
          byId,
          live,
          cursor: action.cursor,
          hasOlder: Boolean(action.cursor?.next),
        }
      }
      if (action.mode === "older") {
        const olderIds = action.items.map(messageID).filter((id) => id && !state.order.includes(id))
        const byId = { ...state.byId }
        for (const item of action.items) {
          const id = messageID(item)
          if (id && !byId[id]) byId[id] = item
        }
        return {
          ...state,
          order: [...new Set([...olderIds, ...state.order])],
          byId,
          cursor: action.cursor,
          hasOlder: Boolean(action.cursor?.next),
        }
      }
      // refresh: newest page (descending), merge authoritatively
      const byId = { ...state.byId }
      const added: string[] = []
      const fetchedIds = new Set<string>()
      for (const item of action.items) {
        const id = messageID(item)
        if (!id) continue
        fetchedIds.add(id)
        byId[id] = item
        if (!state.order.includes(id)) added.push(id)
      }
      added.sort((a, b) => (messageCreated(byId[a] ?? {}) ?? 0) - (messageCreated(byId[b] ?? {}) ?? 0))
      const live = { ...state.live }
      for (const [key, entry] of Object.entries(live)) {
        const id = key.slice(0, key.lastIndexOf(":"))
        if (!entry.streaming && fetchedIds.has(id)) delete live[key]
      }
      return { ...state, byId, order: [...state.order, ...added], live }
    }

    case "requestRefetch":
      return { ...state, refetchTick: state.refetchTick + 1 }

    case "event": {
      const event = action.event
      if (event.type === "sync.required") {
        return { ...state, refetchTick: state.refetchTick + 1 }
      }
      const sessionID = sessionScoped(event)
      if (sessionID && state.sessionID && sessionID !== state.sessionID) return state

      switch (event.type) {
        case "text.started": {
          const { messageID: id, ordinal } = event.data
          if (!state.byId[id]) return { ...state, refetchTick: state.refetchTick + 1 }
          const key = liveKey(id, ordinal)
          const prefix = textPartByOrdinal(state.byId[id] ?? {}, ordinal) ?? ""
          return { ...state, live: { ...state.live, [key]: { text: prefix, lastOrdinal: ordinal - 1, streaming: true } } }
        }
        case "text.delta": {
          const { messageID: id, ordinal, delta } = event.data
          const key = liveKey(id, ordinal)
          const entry = state.live[key]
          if (!entry) {
            if (ordinal === 0) {
              return { ...state, live: { ...state.live, [key]: { text: delta, lastOrdinal: 0, streaming: true } } }
            }
            return { ...state, refetchTick: state.refetchTick + 1 }
          }
          if (ordinal <= entry.lastOrdinal) return state
          if (ordinal !== entry.lastOrdinal + 1) return { ...state, refetchTick: state.refetchTick + 1 }
          return {
            ...state,
            live: { ...state.live, [key]: { ...entry, text: entry.text + delta, lastOrdinal: ordinal } },
          }
        }
        case "text.ended": {
          const { messageID: id, ordinal, text } = event.data
          const key = liveKey(id, ordinal)
          return {
            ...state,
            live: { ...state.live, [key]: { text, lastOrdinal: ordinal, streaming: false } },
            ...(state.byId[id] ? {} : { refetchTick: state.refetchTick + 1 }),
          }
        }
        case "message.updated":
        case "session.activity":
          return { ...state, refetchTick: state.refetchTick + 1 }
        case "session.status":
          return event.data.status.type === "idle"
            ? { ...state, refetchTick: state.refetchTick + 1 }
            : state
        case "session.changed":
          return event.data.action === "deleted"
            ? { ...state, refetchTick: state.refetchTick + 1 }
            : state
        default:
          return state
      }
    }
  }
}

export interface MergedTextPart {
  ordinal: number
  text: string
  live: boolean
}

/** Text parts of a message with live streaming text merged in by ordinal. */
export function mergedTextParts(state: MessagesState, message: MessageRecord): MergedTextPart[] {
  const id = messageID(message)
  const content = Array.isArray(message.content) ? message.content : []
  const parts = content.filter(
    (part): part is Record<string, unknown> =>
      typeof part === "object" && part !== null && (part as Record<string, unknown>).type === "text",
  )
  const output: MergedTextPart[] = parts.map((part, ordinal) => {
    const live = state.live[liveKey(id, ordinal)]
    return {
      ordinal,
      text: live ? live.text : typeof part.text === "string" ? part.text : "",
      live: Boolean(live?.streaming),
    }
  })
  for (const [key, entry] of Object.entries(state.live)) {
    const separator = key.lastIndexOf(":")
    if (key.slice(0, separator) !== id) continue
    const ordinal = Number(key.slice(separator + 1))
    if (ordinal < parts.length) continue
    output.push({ ordinal, text: entry.text, live: entry.streaming })
  }
  return output.sort((a, b) => a.ordinal - b.ordinal)
}

export function isStreaming(state: MessagesState, messageIDValue: string): boolean {
  return Object.entries(state.live).some(
    ([key, entry]) => entry.streaming && key.slice(0, key.lastIndexOf(":")) === messageIDValue,
  )
}

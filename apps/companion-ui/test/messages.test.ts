import { describe, expect, it } from "vitest"

import type { CompanionEvent, MessageRecord } from "../src/api/types.js"
import { initialMessagesState, liveKey, mergedTextParts, messagesReducer, type MessagesState } from "../src/state/messages.js"

const sessionID = "ses_test123"
const userMessage: MessageRecord = { id: "msg_1", type: "user", text: "مرحبا", time: { created: 1 } }
const assistantMessage: MessageRecord = {
  id: "msg_2",
  type: "assistant",
  content: [
    { type: "text", text: "رد" },
    { type: "tool", name: "bash", state: { status: "completed" } },
  ],
  time: { created: 2 },
}

function loadedState(): MessagesState {
  const reset = messagesReducer(initialMessagesState, { type: "reset", sessionID })
  return messagesReducer(reset, {
    type: "loaded",
    sessionID,
    mode: "initial",
    items: [userMessage, assistantMessage],
    cursor: { next: "cursor-1" },
  })
}

function event(value: CompanionEvent): MessagesState {
  return messagesReducer(loadedState(), { type: "event", event: value })
}

describe("messagesReducer", () => {
  it("loads the initial page in order with a cursor", () => {
    const state = loadedState()
    expect(state.order).toEqual(["msg_1", "msg_2"])
    expect(state.hasOlder).toBe(true)
    expect(state.sessionID).toBe(sessionID)
  })

  it("ignores a response for another session", () => {
    const state = loadedState()
    const next = messagesReducer(state, {
      type: "loaded",
      sessionID: "ses_other",
      mode: "refresh",
      items: [{ id: "msg_9", type: "user", text: "x" }],
      cursor: null,
    })
    expect(next).toBe(state)
  })

  it("prepends older pages without duplicating ids", () => {
    const state = loadedState()
    const older: MessageRecord = { id: "msg_0", type: "user", text: "أقدم", time: { created: 0 } }
    const next = messagesReducer(state, {
      type: "loaded",
      sessionID,
      mode: "older",
      items: [older, userMessage],
      cursor: { next: "cursor-2" },
    })
    expect(next.order).toEqual(["msg_0", "msg_1", "msg_2"])
  })

  it("appends live deltas in ordinal order and deduplicates repeats", () => {
    let state = event({ type: "text.started", data: { sessionID, messageID: "msg_2", ordinal: 0 } })
    expect(state.live[liveKey("msg_2", 0)]?.text).toBe("رد")

    state = messagesReducer(state, {
      type: "event",
      event: { type: "text.delta", data: { sessionID, messageID: "msg_2", ordinal: 0, delta: " جديد" } },
    })
    expect(state.live[liveKey("msg_2", 0)]?.text).toBe("رد جديد")

    const duplicate = messagesReducer(state, {
      type: "event",
      event: { type: "text.delta", data: { sessionID, messageID: "msg_2", ordinal: 0, delta: " جديد" } },
    })
    expect(duplicate.live[liveKey("msg_2", 0)]?.text).toBe("رد جديد")
  })

  it("requests a refetch when a delta arrives out of order", () => {
    let state = event({ type: "text.started", data: { sessionID, messageID: "msg_2", ordinal: 0 } })
    const before = state.refetchTick
    state = messagesReducer(state, {
      type: "event",
      event: { type: "text.delta", data: { sessionID, messageID: "msg_2", ordinal: 5, delta: "x" } },
    })
    expect(state.refetchTick).toBe(before + 1)
  })

  it("treats text.ended as authoritative", () => {
    const state = event({ type: "text.ended", data: { sessionID, messageID: "msg_2", ordinal: 0, text: "النص النهائي" } })
    expect(state.live[liveKey("msg_2", 0)]).toEqual({ text: "النص النهائي", lastOrdinal: 0, streaming: false })
  })

  it("ignores events from other sessions", () => {
    const state = loadedState()
    const next = messagesReducer(state, {
      type: "event",
      event: { type: "text.delta", data: { sessionID: "ses_other", messageID: "msg_2", ordinal: 0, delta: "x" } },
    })
    expect(next).toBe(state)
  })

  it("requests a refetch on idle, tool updates, activity end and sync", () => {
    for (const value of [
      { type: "session.status", data: { sessionID, status: { type: "idle" } } },
      { type: "session.activity", data: { sessionID, activity: "finished" } },
      { type: "message.updated", data: { sessionID, messageID: "msg_2" } },
      { type: "sync.required", data: { reason: "reconnected" } },
    ] as CompanionEvent[]) {
      const next = event(value)
      expect(next.refetchTick).toBeGreaterThan(0)
    }
  })

  it("refresh merges new messages and drops finalized live text", () => {
    let state = event({ type: "text.ended", data: { sessionID, messageID: "msg_2", ordinal: 0, text: "نهائي" } })
    state = messagesReducer(state, {
      type: "loaded",
      sessionID,
      mode: "refresh",
      items: [
        { id: "msg_3", type: "assistant", content: [], time: { created: 3 } },
        { ...assistantMessage, content: [{ type: "text", text: "نهائي" }] },
      ],
      cursor: null,
    })
    expect(state.order).toEqual(["msg_1", "msg_2", "msg_3"])
    expect(state.live[liveKey("msg_2", 0)]).toBeUndefined()
  })

  it("merges live text into text parts for rendering", () => {
    const state = event({ type: "text.ended", data: { sessionID, messageID: "msg_2", ordinal: 0, text: "مدمج" } })
    const parts = mergedTextParts(state, assistantMessage)
    expect(parts[0]).toEqual({ ordinal: 0, text: "مدمج", live: false })
  })
})

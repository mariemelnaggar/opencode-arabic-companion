import { useEffect, useMemo, useReducer, useRef, useState } from "react"

import { api, ApiError, connectEvents } from "./api/client.js"
import type { BridgeStatus, CompanionEvent, CompanionStatus, WireSession } from "./api/types.js"
import { ErrorBoundary } from "./components/ErrorBoundary.js"
import { MessageList } from "./components/MessageList.js"
import { initialMessagesState, messagesReducer } from "./state/messages.js"
import { pickCurrentSession } from "./state/sessions.js"

type LoadState = "loading" | "ready" | "error"
type StreamState = "connecting" | "open" | "error"

function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "انتهت صلاحية الجلسة أو أن رابط التشغيل لم يُفتح بعد. أعد تشغيل الرفيق وافتح الرابط الجديد."
    }
    return error.message
  }
  return (error as Error)?.message ?? "خطأ غير متوقع."
}

function retryDelay(attempts: number): number {
  return Math.min(15_000, 1000 * 2 ** Math.min(attempts, 4))
}

/**
 * Pure read-only reading page: no buttons, menus, settings, search, session
 * selector or any other interactive element. It only displays the active
 * OpenCode conversation and follows it live.
 */
export function App() {
  const [status, setStatus] = useState<CompanionStatus | null>(null)
  const [bridge, setBridge] = useState<BridgeStatus | null>(null)
  const [streamState, setStreamState] = useState<StreamState>("connecting")
  const streamStateRef = useRef<StreamState>("connecting")

  const [sessions, setSessions] = useState<WireSession[]>([])
  const [sessionsState, setSessionsState] = useState<LoadState>("loading")
  const [sessionsError, setSessionsError] = useState<string>()
  const [sessionsAttempts, setSessionsAttempts] = useState(0)
  const [sessionsTick, setSessionsTick] = useState(0)

  const [selectedID, setSelectedID] = useState<string | null>(null)
  const [followID, setFollowID] = useState<string | null>(null)
  const [messages, dispatch] = useReducer(messagesReducer, initialMessagesState)
  const [messagesState, setMessagesState] = useState<LoadState>("loading")
  const [messagesError, setMessagesError] = useState<string>()
  const [messagesAttempts, setMessagesAttempts] = useState(0)
  const [messagesTick, setMessagesTick] = useState(0)

  const directory = status?.companion.directory
  const selectedSession = useMemo(
    () => sessions.find((session) => session.id === selectedID),
    [sessions, selectedID],
  )

  // Status poll: loopback only, no user action required.
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const next = await api.status()
        if (cancelled) return
        setStatus(next)
        setBridge(next.bridge)
      } catch {
        if (!cancelled) setBridge((previous) => previous ?? { state: "disconnected", attempts: 0 })
      }
    }
    void load()
    const timer = setInterval(() => void load(), 5000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [])

  // Live events; EventSource reconnects on its own, and a reconnect triggers a resync.
  useEffect(() => {
    return connectEvents({
      onEvent: (event: CompanionEvent) => {
        if (event.type === "bridge.status") {
          setBridge(event.data)
          return
        }
        if (event.type === "session.changed" || event.type === "sync.required") {
          setSessionsTick((tick) => tick + 1)
        }
        // Follow whichever session becomes active, so a new prompt in a new
        // session is shown without any user action.
        if (event.type === "session.status" && event.data.status.type === "busy") {
          setFollowID(event.data.sessionID)
          setSessionsTick((tick) => tick + 1)
        }
        if (event.type === "session.activity" && event.data.activity === "started") {
          setFollowID(event.data.sessionID)
          setSessionsTick((tick) => tick + 1)
        }
        dispatch({ type: "event", event })
      },
      onOpen: () => {
        const previous = streamStateRef.current
        streamStateRef.current = "open"
        setStreamState("open")
        if (previous === "error") {
          setSessionsTick((tick) => tick + 1)
          dispatch({ type: "requestRefetch" })
        }
      },
      onError: () => {
        streamStateRef.current = "error"
        setStreamState("error")
      },
    })
  }, [])

  // Sessions, with automatic retry: the page never stays on a loading state.
  useEffect(() => {
    let cancelled = false
    setSessionsState((previous) => (previous === "ready" ? previous : "loading"))
    api
      .sessions({ limit: 50 })
      .then((response) => {
        if (cancelled) return
        setSessions(response.data)
        setSessionsState("ready")
        setSessionsError(undefined)
        setSessionsAttempts(0)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setSessionsState("error")
        setSessionsError(describeError(error))
        setSessionsAttempts((attempts) => attempts + 1)
      })
    return () => {
      cancelled = true
    }
  }, [sessionsTick])

  // Automatic retry with backoff while OpenCode is unavailable.
  useEffect(() => {
    if (sessionsState !== "error") return
    const timer = setTimeout(() => setSessionsTick((tick) => tick + 1), retryDelay(sessionsAttempts))
    return () => clearTimeout(timer)
  }, [sessionsState, sessionsAttempts])

  // Auto-select the session the user is most likely viewing; no selector UI.
  useEffect(() => {
    if (sessionsState !== "ready") return
    if (selectedID && sessions.some((session) => session.id === selectedID)) return
    const picked = pickCurrentSession(sessions, directory)
    if (picked) setSelectedID(picked.id)
  }, [sessions, sessionsState, selectedID, directory])

  // Switch to a session that just became active (never to a subagent child).
  useEffect(() => {
    if (!followID) return
    const session = sessions.find((entry) => entry.id === followID)
    if (!session) return
    if (!session.parentID && followID !== selectedID) setSelectedID(followID)
    setFollowID(null)
  }, [followID, sessions, selectedID])

  useEffect(() => {
    if (!followID) return
    const timer = setTimeout(() => setFollowID(null), 15_000)
    return () => clearTimeout(timer)
  }, [followID])

  // Initial message load, with automatic retry on failure.
  useEffect(() => {
    if (!selectedID) return
    dispatch({ type: "reset", sessionID: selectedID })
    setMessagesState("loading")
    setMessagesError(undefined)
    let cancelled = false
    api
      .messages(selectedID, { limit: 60, order: "desc" })
      .then((page) => {
        if (cancelled) return
        dispatch({
          type: "loaded",
          sessionID: selectedID,
          mode: "initial",
          items: [...page.items].reverse(),
          cursor: page.cursor,
        })
        setMessagesState("ready")
        setMessagesAttempts(0)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setMessagesState("error")
        setMessagesError(describeError(error))
        setMessagesAttempts((attempts) => attempts + 1)
      })
    return () => {
      cancelled = true
    }
  }, [selectedID, messagesTick])

  useEffect(() => {
    if (messagesState !== "error" || !selectedID) return
    const timer = setTimeout(() => setMessagesTick((tick) => tick + 1), retryDelay(messagesAttempts))
    return () => clearTimeout(timer)
  }, [messagesState, messagesAttempts, selectedID])

  // Reconcile after activity, idle or reconnect events.
  useEffect(() => {
    if (!selectedID || messages.refetchTick === 0) return
    const timer = setTimeout(() => {
      api
        .messages(selectedID, { limit: 60, order: "desc" })
        .then((page) => {
          dispatch({ type: "loaded", sessionID: selectedID, mode: "refresh", items: page.items, cursor: page.cursor })
        })
        .catch(() => {
          // The visible conversation stays; the next event or reload retries.
        })
    }, 700)
    return () => clearTimeout(timer)
  }, [messages.refetchTick, selectedID])

  // Polling fallback: if the live stream is not open, keep the reader in sync
  // anyway (messages every 4s, session list every 10s). No page reload.
  useEffect(() => {
    if (!selectedID || streamState === "open") return
    const timer = setInterval(() => dispatch({ type: "requestRefetch" }), 4000)
    return () => clearInterval(timer)
  }, [selectedID, streamState])

  useEffect(() => {
    if (streamState === "open") return
    const timer = setInterval(() => setSessionsTick((tick) => tick + 1), 10_000)
    return () => clearInterval(timer)
  }, [streamState])

  const connectionState = bridge?.state ?? status?.opencode.state ?? "connecting"
  const statusText =
    sessionsState === "error"
      ? "تعذر الاتصال بـOpenCode"
      : connectionState === "connected"
        ? streamState === "error"
          ? "متصل · البث ينقطع ويعيد المحاولة"
          : "متصل"
        : connectionState === "connecting"
          ? "جارٍ الاتصال"
          : "إعادة الاتصال تلقائيًا…"

  let content
  if (sessionsState === "error") {
    content = (
      <div className="reading-error" role="alert">
        <p>تعذر الاتصال بخادم OpenCode.</p>
        <p className="error-detail">{sessionsError}</p>
        <p className="muted">تتم إعادة المحاولة تلقائيًا…</p>
      </div>
    )
  } else if (!selectedID) {
    content = (
      <p className="empty-reader">
        {sessionsState === "loading" ? "جارٍ اكتشاف الجلسة النشطة…" : "لا توجد جلسات متاحة بعد."}
      </p>
    )
  } else if (messagesState === "error") {
    content = (
      <div className="reading-error" role="alert">
        <p>تعذر تحميل رسائل الجلسة.</p>
        <p className="error-detail">{messagesError}</p>
        <p className="muted">تتم إعادة المحاولة تلقائيًا…</p>
      </div>
    )
  } else if (messagesState === "loading") {
    content = <p className="empty-reader">جارٍ تحميل رسائل الجلسة…</p>
  } else {
    content = (
      <ErrorBoundary key={selectedID}>
        <MessageList state={messages} />
      </ErrorBoundary>
    )
  }

  return (
    <div className="reading-shell">
      <header className="reading-head">
        <p className="reading-kicker">رفيق OpenCode العربي</p>
        <h1 className="reading-title">{selectedSession?.title ?? "جارٍ الاتصال بجلسة OpenCode…"}</h1>
        <p className="reading-meta">
          <span className={`reading-status status-${connectionState}`}>{statusText}</span>
          {status?.opencode.version ? (
            <span className="reading-version ltr-island" dir="ltr">
              OpenCode {status.opencode.version}
            </span>
          ) : null}
          {selectedSession?.directory ? (
            <span className="reading-dir ltr-island" dir="ltr" title={selectedSession.directory}>
              {selectedSession.directory}
            </span>
          ) : null}
        </p>
      </header>

      <main className="reading-main">{content}</main>

      <footer className="reading-foot">
        <span>للقراءة فقط · كل شيء محلي · بلا استدعاء أي نموذج ذكاء اصطناعي</span>
        <span className="reading-diagnostics">
          الجلسة: <span className="ltr-island" dir="ltr">{selectedID ?? "—"}</span> · الرسائل: {messages.order.length} ·
          OpenCode: <span className="ltr-island" dir="ltr">{status?.opencode.version ?? "…"}</span> · البث: {streamState}
        </span>
      </footer>
    </div>
  )
}

import { useEffect, useMemo, useReducer, useRef, useState } from "react"

import { api, connectEvents } from "./api/client.js"
import type { BridgeStatus, CompanionEvent, CompanionStatus, WireSession } from "./api/types.js"
import { ConnectionBanner } from "./components/ConnectionBanner.js"
import { ErrorBoundary } from "./components/ErrorBoundary.js"
import { MessageList } from "./components/MessageList.js"
import { SearchField } from "./components/SearchField.js"
import { SessionSidebar } from "./components/SessionSidebar.js"
import { SettingsPanel } from "./components/SettingsPanel.js"
import { StatusBadge } from "./components/StatusBadge.js"
import { initialMessagesState, messagesReducer } from "./state/messages.js"
import { applyAppearance, loadSettings, saveSettings, type DisplaySettings } from "./state/settings.js"

const LAST_SESSION_KEY = "oc-companion-session-v1"
const PAGE_SIZE = 60

type StreamState = "connecting" | "open" | "error"

function readStoredSession(): string | null {
  try {
    return localStorage.getItem(LAST_SESSION_KEY)
  } catch {
    return null
  }
}

export function App() {
  const [status, setStatus] = useState<CompanionStatus | null>(null)
  const [bridge, setBridge] = useState<BridgeStatus | null>(null)
  const [streamState, setStreamState] = useState<StreamState>("connecting")
  const [sessions, setSessions] = useState<WireSession[]>([])
  const [sessionsLoading, setSessionsLoading] = useState(true)
  const [sessionsTick, setSessionsTick] = useState(0)
  const [sessionSearch, setSessionSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [selectedID, setSelectedID] = useState<string | null>(readStoredSession)
  const [messageSearch, setMessageSearch] = useState("")
  const [settings, setSettings] = useState<DisplaySettings>(loadSettings)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [sessionStatus, setSessionStatus] = useState<Record<string, string>>({})
  const [messages, dispatch] = useReducer(messagesReducer, initialMessagesState)

  const selectedSession = useMemo(
    () => sessions.find((session) => session.id === selectedID),
    [sessions, selectedID],
  )

  useEffect(() => {
    saveSettings(settings)
    applyAppearance(settings)
  }, [settings])

  // Poll the companion status (cheap, loopback only).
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

  // Live events from the companion backend.
  useEffect(() => {
    return connectEvents({
      onEvent: (event: CompanionEvent) => {
        if (event.type === "bridge.status") {
          setBridge(event.data)
          return
        }
        if (event.type === "session.status") {
          setSessionStatus((previous) => ({ ...previous, [event.data.sessionID]: event.data.status.type }))
        }
        if (event.type === "session.activity") {
          setSessionStatus((previous) => ({
            ...previous,
            [event.data.sessionID]: event.data.activity === "started" ? "busy" : "idle",
          }))
        }
        if (event.type === "session.changed" || event.type === "sync.required") setSessionsTick((tick) => tick + 1)
        dispatch({ type: "event", event })
      },
      onOpen: () => setStreamState("open"),
      onError: () => setStreamState("error"),
    })
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(sessionSearch), 300)
    return () => clearTimeout(timer)
  }, [sessionSearch])

  useEffect(() => {
    let cancelled = false
    setSessionsLoading(true)
    api
      .sessions({ search: debouncedSearch || undefined, limit: 50 })
      .then((response) => {
        if (!cancelled) setSessions(response.data)
      })
      .catch(() => {
        if (!cancelled) setSessions([])
      })
      .finally(() => {
        if (!cancelled) setSessionsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [debouncedSearch, sessionsTick])

  useEffect(() => {
    try {
      if (selectedID) localStorage.setItem(LAST_SESSION_KEY, selectedID)
      else localStorage.removeItem(LAST_SESSION_KEY)
    } catch {
      // storage can be unavailable in private mode
    }
  }, [selectedID])

  useEffect(() => {
    if (!selectedID && sessions.length > 0) setSelectedID(sessions[0]?.id ?? null)
  }, [sessions, selectedID])

  // Initial message load for the selected session.
  useEffect(() => {
    if (!selectedID) return
    dispatch({ type: "reset", sessionID: selectedID })
    let cancelled = false
    api
      .messages(selectedID, { limit: PAGE_SIZE, order: "desc" })
      .then((page) => {
        if (cancelled) return
        dispatch({
          type: "loaded",
          sessionID: selectedID,
          mode: "initial",
          items: [...page.items].reverse(),
          cursor: page.cursor,
        })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [selectedID])

  // Reconcile after activity/idle/reconnect events.
  useEffect(() => {
    if (!selectedID || messages.refetchTick === 0) return
    const timer = setTimeout(() => {
      api
        .messages(selectedID, { limit: PAGE_SIZE, order: "desc" })
        .then((page) => {
          dispatch({ type: "loaded", sessionID: selectedID, mode: "refresh", items: page.items, cursor: page.cursor })
        })
        .catch(() => {})
    }, 700)
    return () => clearTimeout(timer)
  }, [messages.refetchTick, selectedID])

  const loadOlder = async () => {
    if (!selectedID || !messages.cursor?.next) return
    setLoadingOlder(true)
    try {
      const page = await api.messages(selectedID, { limit: PAGE_SIZE, cursor: messages.cursor.next })
      dispatch({
        type: "loaded",
        sessionID: selectedID,
        mode: "older",
        items: [...page.items].reverse(),
        cursor: page.cursor,
      })
    } catch {
      // keep the current view; the button can be retried
    } finally {
      setLoadingOlder(false)
    }
  }

  const retry = async () => {
    setRetrying(true)
    try {
      await api.resync()
    } catch {
      // status banner keeps showing the error
    } finally {
      setTimeout(() => setRetrying(false), 900)
    }
  }

  const connectionState = bridge?.state ?? status?.opencode.state ?? "connecting"
  const activeSessionStatus = selectedID ? sessionStatus[selectedID] : undefined

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            ع
          </span>
          <div className="brand-text">
            <h1>رفيق OpenCode العربي</h1>
            <p className="brand-sub">نافذة قراءة حيّة · للقراءة فقط</p>
          </div>
        </div>
        <div className="header-status">
          <StatusBadge state={connectionState} attempts={bridge?.attempts} />
          <span className={`stream-state stream-${streamState}`} title="حالة قناة الأحداث بين المتصفح والخادم المحلي">
            <span className="stream-dot" aria-hidden="true" />
            البث المباشر {streamState === "open" ? "متصل" : streamState === "error" ? "منقطع" : "جارٍ الاتصال"}
          </span>
          {status?.opencode.version ? (
            <span className="opencode-version ltr-island" dir="ltr">
              OpenCode {status.opencode.version}
            </span>
          ) : null}
        </div>
        <div className="header-actions">
          <button type="button" className="icon-button" onClick={() => setSettingsOpen(true)} aria-label="إعدادات العرض">
            ⚙
          </button>
        </div>
      </header>

      <ConnectionBanner
        state={connectionState}
        error={bridge?.error}
        attempts={bridge?.attempts ?? 0}
        nextRetryAt={bridge?.nextRetryAt}
        onRetry={() => void retry()}
        retrying={retrying}
      />

      <div className="app-main">
        <SessionSidebar
          sessions={sessions}
          selectedID={selectedID}
          onSelect={setSelectedID}
          search={sessionSearch}
          onSearch={setSessionSearch}
          loading={sessionsLoading}
          onRefresh={() => setSessionsTick((tick) => tick + 1)}
        />

        <main className="reader" aria-label="قارئ الرسائل">
          <div className="reader-head">
            <div className="reader-title">
              <h2>{selectedSession?.title ?? "الرسائل"}</h2>
              {selectedSession?.directory ? (
                <span className="reader-dir ltr-island" dir="ltr" title={selectedSession.directory}>
                  {selectedSession.directory}
                </span>
              ) : null}
              {activeSessionStatus && activeSessionStatus !== "idle" ? (
                <span className={`activity activity-${activeSessionStatus}`}>
                  {activeSessionStatus === "busy" ? "الجلسة تعمل الآن" : activeSessionStatus === "retry" ? "إعادة محاولة" : activeSessionStatus}
                </span>
              ) : null}
            </div>
            <div className="reader-tools">
              <SearchField
                value={messageSearch}
                onChange={setMessageSearch}
                placeholder="ابحث في الرسائل المحمّلة…"
                label="بحث في الرسائل"
              />
              <span className="message-count" aria-label="عدد الرسائل المحمّلة">
                {messages.order.length} رسالة
              </span>
            </div>
          </div>

          <ErrorBoundary>
            <MessageList
              state={messages}
              settings={settings}
              search={messageSearch}
              onLoadOlder={() => void loadOlder()}
              loadingOlder={loadingOlder}
            />
          </ErrorBoundary>

          <footer className="reader-foot">
            للقراءة فقط · لا يرسل هذا التطبيق موجّهات أو موافقات إلى OpenCode · كل المعالجة محلية
          </footer>
        </main>
      </div>

      <SettingsPanel
        open={settingsOpen}
        settings={settings}
        onChange={setSettings}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  )
}

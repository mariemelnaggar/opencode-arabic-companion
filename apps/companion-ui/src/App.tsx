import { useEffect, useMemo, useReducer, useRef, useState } from "react"

import { api, ApiError, connectEvents } from "./api/client.js"
import type { BridgeStatus, CompanionEvent, CompanionStatus, WireSession } from "./api/types.js"
import { ConnectionBanner } from "./components/ConnectionBanner.js"
import { ErrorBoundary } from "./components/ErrorBoundary.js"
import { MessageList } from "./components/MessageList.js"
import { SearchField } from "./components/SearchField.js"
import { SessionSidebar } from "./components/SessionSidebar.js"
import { SettingsPanel } from "./components/SettingsPanel.js"
import { StatusBadge } from "./components/StatusBadge.js"
import { initialMessagesState, messagesReducer } from "./state/messages.js"
import { pickCurrentSession } from "./state/sessions.js"
import { applyAppearance, loadSettings, saveSettings, type DisplaySettings } from "./state/settings.js"

const LAST_SESSION_KEY = "oc-companion-session-v1"
const PAGE_SIZE = 60

type StreamState = "connecting" | "open" | "error"
type LoadState = "loading" | "ready" | "error"

function readStoredSession(): string | null {
  try {
    return localStorage.getItem(LAST_SESSION_KEY)
  } catch {
    return null
  }
}

function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "غير مصرّح: افتح رابط التشغيل الذي يطبعه الخادم (يحتوي على token) ثم أعد المحاولة."
    }
    if (error.status === 0) return error.message
    return error.message
  }
  return (error as Error)?.message ?? "خطأ غير متوقع."
}

function LoadingBlock({ label }: { label: string }) {
  return (
    <div className="reader-empty" role="status" aria-live="polite">
      <span className="loading-spinner" aria-hidden="true" />
      <p className="empty-title">{label}</p>
      <p className="muted">إذا استمر هذا طويلًا فسيظهر خطأ مع زر إعادة المحاولة.</p>
    </div>
  )
}

function ErrorBlock({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) {
  return (
    <div className="reader-empty" role="alert">
      <p className="empty-title">{title}</p>
      <p className="error-detail">{message}</p>
      <button type="button" className="button" onClick={onRetry}>
        إعادة المحاولة
      </button>
    </div>
  )
}

export function App() {
  const [status, setStatus] = useState<CompanionStatus | null>(null)
  const [bridge, setBridge] = useState<BridgeStatus | null>(null)
  const [streamState, setStreamState] = useState<StreamState>("connecting")
  const [streamGeneration, setStreamGeneration] = useState(0)
  const streamStateRef = useRef<StreamState>("connecting")

  const [sessions, setSessions] = useState<WireSession[]>([])
  const [sessionsState, setSessionsState] = useState<LoadState>("loading")
  const [sessionsError, setSessionsError] = useState<string>()
  const [sessionsTick, setSessionsTick] = useState(0)
  const [sessionSearch, setSessionSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [projectOnly, setProjectOnly] = useState(false)

  const [selectedID, setSelectedID] = useState<string | null>(readStoredSession)
  const [messages, dispatch] = useReducer(messagesReducer, initialMessagesState)
  const [messagesState, setMessagesState] = useState<LoadState>("loading")
  const [messagesError, setMessagesError] = useState<string>()
  const [messagesTick, setMessagesTick] = useState(0)
  const [syncWarning, setSyncWarning] = useState<string>()
  const [loadingOlder, setLoadingOlder] = useState(false)

  const [messageSearch, setMessageSearch] = useState("")
  const [settings, setSettings] = useState<DisplaySettings>(loadSettings)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [retrying, setRetrying] = useState(false)

  const directory = status?.companion.directory
  const visibleSessions = useMemo(
    () => (projectOnly && directory ? sessions.filter((session) => session.directory === directory) : sessions),
    [sessions, projectOnly, directory],
  )
  const selectedSession = useMemo(
    () => sessions.find((session) => session.id === selectedID),
    [sessions, selectedID],
  )

  useEffect(() => {
    saveSettings(settings)
    applyAppearance(settings)
  }, [settings])

  // Poll the companion status (loopback only, cheap).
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

  const markStream = (next: StreamState, afterReconnect: () => void) => {
    const previous = streamStateRef.current
    streamStateRef.current = next
    setStreamState(next)
    if (next === "open" && previous === "error") afterReconnect()
  }

  // Live events from the companion backend (EventSource reconnects automatically).
  useEffect(() => {
    return connectEvents({
      onEvent: (event: CompanionEvent) => {
        if (event.type === "bridge.status") {
          setBridge(event.data)
          return
        }
        if (event.type === "session.changed" || event.type === "sync.required") setSessionsTick((tick) => tick + 1)
        dispatch({ type: "event", event })
      },
      onOpen: () =>
        markStream("open", () => {
          setSessionsTick((tick) => tick + 1)
          dispatch({ type: "requestRefetch" })
        }),
      onError: () => markStream("error", () => undefined),
    })
  }, [streamGeneration])

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(sessionSearch), 300)
    return () => clearTimeout(timer)
  }, [sessionSearch])

  // Sessions: always resolves to ready or error, never stays loading forever.
  useEffect(() => {
    let cancelled = false
    setSessionsState((previous) => (previous === "ready" ? previous : "loading"))
    api
      .sessions({ search: debouncedSearch || undefined, limit: 50 })
      .then((response) => {
        if (cancelled) return
        setSessions(response.data)
        setSessionsState("ready")
        setSessionsError(undefined)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setSessionsState("error")
        setSessionsError(describeError(error))
      })
    return () => {
      cancelled = true
    }
  }, [debouncedSearch, sessionsTick])

  // Auto-select the session the user is most likely viewing.
  useEffect(() => {
    if (sessionsState !== "ready" || debouncedSearch !== "") return
    if (selectedID && sessions.some((session) => session.id === selectedID)) return
    const picked = pickCurrentSession(sessions, directory)
    if (picked) setSelectedID(picked.id)
  }, [sessions, sessionsState, selectedID, debouncedSearch, directory])

  useEffect(() => {
    try {
      if (selectedID) localStorage.setItem(LAST_SESSION_KEY, selectedID)
      else localStorage.removeItem(LAST_SESSION_KEY)
    } catch {
      // storage can be unavailable in private mode
    }
  }, [selectedID])

  // Initial message load for the selected session, with an explicit error state.
  useEffect(() => {
    if (!selectedID) {
      setMessagesState("loading")
      return
    }
    dispatch({ type: "reset", sessionID: selectedID })
    setMessagesState("loading")
    setMessagesError(undefined)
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
        setMessagesState("ready")
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setMessagesState("error")
        setMessagesError(describeError(error))
      })
    return () => {
      cancelled = true
    }
  }, [selectedID, messagesTick])

  // Reconcile after activity/idle/reconnect events.
  useEffect(() => {
    if (!selectedID || messages.refetchTick === 0) return
    const timer = setTimeout(() => {
      api
        .messages(selectedID, { limit: PAGE_SIZE, order: "desc" })
        .then((page) => {
          dispatch({ type: "loaded", sessionID: selectedID, mode: "refresh", items: page.items, cursor: page.cursor })
          setSyncWarning(undefined)
        })
        .catch((error: unknown) => setSyncWarning(describeError(error)))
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
    } catch (error) {
      setSyncWarning(describeError(error))
    } finally {
      setLoadingOlder(false)
    }
  }

  const resync = async () => {
    setRetrying(true)
    try {
      await api.resync()
      setSessionsTick((tick) => tick + 1)
      setMessagesTick((tick) => tick + 1)
      setSyncWarning(undefined)
    } catch (error) {
      setSyncWarning(describeError(error))
    } finally {
      setTimeout(() => setRetrying(false), 800)
    }
  }

  const connectionState = bridge?.state ?? status?.opencode.state ?? "connecting"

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
        onRetry={() => void resync()}
        retrying={retrying}
      />

      {streamState === "error" ? (
        <div className="stream-banner" role="alert">
          <span>انقطع البث المباشر من الخادم المحلي. تتم إعادة المحاولة تلقائيًا…</span>
          <button type="button" className="button" onClick={() => setStreamGeneration((generation) => generation + 1)}>
            إعادة الاتصال الآن
          </button>
        </div>
      ) : null}

      <div className="app-main">
        <SessionSidebar
          sessions={visibleSessions}
          selectedID={selectedID}
          onSelect={setSelectedID}
          search={sessionSearch}
          onSearch={setSessionSearch}
          state={sessionsState}
          error={sessionsError}
          onRefresh={() => setSessionsTick((tick) => tick + 1)}
          projectOnly={projectOnly}
          onToggleProjectOnly={() => setProjectOnly((value) => !value)}
          projectDirectory={directory}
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

          {syncWarning ? (
            <div className="sync-warning" role="status">
              <span>{syncWarning}</span>
              <button type="button" className="icon-button" onClick={() => setSyncWarning(undefined)} aria-label="إغلاق التحذير">
                ×
              </button>
            </div>
          ) : null}

          <ErrorBoundary>
            {!selectedID ? (
              <div className="reader-empty">
                <p className="empty-title">اختر جلسة من القائمة</p>
                <p className="muted">ستظهر هنا رسائل الجلسة والتدفق المباشر والأدوات والنتائج.</p>
              </div>
            ) : messagesState === "loading" ? (
              <LoadingBlock label="جارٍ تحميل رسائل الجلسة…" />
            ) : messagesState === "error" ? (
              <ErrorBlock
                title="تعذر تحميل رسائل الجلسة"
                message={messagesError ?? "خطأ غير معروف."}
                onRetry={() => setMessagesTick((tick) => tick + 1)}
              />
            ) : (
              <MessageList
                state={messages}
                settings={settings}
                search={messageSearch}
                onLoadOlder={() => void loadOlder()}
                loadingOlder={loadingOlder}
              />
            )}
          </ErrorBoundary>

          <footer className="reader-foot">
            <span>للقراءة فقط · لا يرسل هذا التطبيق موجّهات أو موافقات إلى OpenCode · كل المعالجة محلية</span>
            <details className="diagnostics">
              <summary>التشخيص</summary>
              <dl>
                <dt>الخادم المحلي</dt>
                <dd className="ltr-island" dir="ltr">
                  {window.location.origin}
                </dd>
                <dt>OpenCode</dt>
                <dd className="ltr-island" dir="ltr">
                  {status ? `${status.opencode.state} · ${status.opencode.url ?? "?"} · ${status.opencode.version ?? "?"}` : "جارٍ الفحص…"}
                </dd>
                <dt>الجسر</dt>
                <dd>
                  {bridge ? `${bridge.state} · محاولات ${bridge.attempts}` : "غير معروف"}
                  {bridge?.error ? ` · ${bridge.error}` : ""}
                </dd>
                <dt>البث المباشر</dt>
                <dd>{streamState}</dd>
                <dt>الجلسة المختارة</dt>
                <dd className="ltr-island" dir="ltr">
                  {selectedID ?? "لا شيء"}
                </dd>
                <dt>الرسائل المحمّلة</dt>
                <dd>{messages.order.length}</dd>
                <dt>مجلد المشروع</dt>
                <dd className="ltr-island" dir="ltr">
                  {directory ?? "غير معروف"}
                </dd>
              </dl>
            </details>
          </footer>
        </main>
      </div>

      <SettingsPanel open={settingsOpen} settings={settings} onChange={setSettings} onClose={() => setSettingsOpen(false)} />
    </div>
  )
}

import { formatRelativeTime } from "@ocac/arabic-text"

import type { FileChange, WireSession } from "../api/types.js"
import { FileActivity } from "./FileActivity.js"
import { SearchField } from "./SearchField.js"

export interface SessionSidebarProps {
  sessions: WireSession[]
  selectedID: string | null
  onSelect(id: string): void
  search: string
  onSearch(value: string): void
  state: "loading" | "ready" | "error"
  error?: string
  onRefresh(): void
  fileActivity: FileChange[]
}

export function SessionSidebar({
  sessions,
  selectedID,
  onSelect,
  search,
  onSearch,
  state,
  error,
  onRefresh,
  fileActivity,
}: SessionSidebarProps) {
  return (
    <aside className="sidebar" aria-label="قائمة الجلسات">
      <div className="sidebar-head">
        <h2>الجلسات</h2>
        <button type="button" className="icon-button" onClick={onRefresh} aria-label="تحديث الجلسات" title="تحديث">
          ↻
        </button>
      </div>
      <SearchField value={search} onChange={onSearch} placeholder="ابحث في الجلسات…" label="بحث في الجلسات" />

      {state === "error" ? (
        <div className="sidebar-error" role="alert">
          <p>تعذر تحميل الجلسات.</p>
          {error ? <p className="sidebar-error-detail">{error}</p> : null}
          <button type="button" className="button" onClick={onRefresh}>
            إعادة المحاولة
          </button>
        </div>
      ) : (
        <ul className="session-list">
          {sessions.map((session) => (
            <li key={session.id}>
              <button
                type="button"
                className={`session-item${session.id === selectedID ? " is-active" : ""}`}
                onClick={() => onSelect(session.id)}
                aria-current={session.id === selectedID ? "true" : undefined}
              >
                <span className="session-title">{session.title}</span>
                <span className="session-meta">
                  <span className="session-time">{session.updated ? formatRelativeTime(session.updated) : ""}</span>
                  {session.outcome ? <span className={`session-outcome outcome-${session.outcome}`}>{session.outcome}</span> : null}
                </span>
                {session.directory ? (
                  <span className="session-dir ltr-island" dir="ltr" title={session.directory}>
                    {session.directory}
                  </span>
                ) : null}
              </button>
            </li>
          ))}
          {sessions.length === 0 ? (
            <li className="sidebar-empty">{state === "loading" ? "جارٍ تحميل الجلسات…" : "لا توجد جلسات مطابقة."}</li>
          ) : null}
        </ul>
      )}

      <FileActivity items={fileActivity} />
    </aside>
  )
}

import type { ConnectionState } from "../api/types.js"

const LABELS: Record<ConnectionState, string> = {
  connected: "متصل",
  connecting: "جارٍ الاتصال",
  disconnected: "غير متصل",
}

export function StatusBadge({ state, attempts }: { state: ConnectionState; attempts?: number }) {
  return (
    <span className={`status-badge status-${state}`} role="status" aria-live="polite">
      <span className="status-dot" aria-hidden="true" />
      {LABELS[state]}
      {state !== "connected" && attempts ? <span className="status-attempts"> · محاولة {attempts}</span> : null}
    </span>
  )
}

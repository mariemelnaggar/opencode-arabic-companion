import type { ConnectionState } from "../api/types.js"

export interface ConnectionBannerProps {
  state: ConnectionState
  error?: string
  attempts: number
  nextRetryAt?: number
  onRetry: () => void
  retrying: boolean
}

export function ConnectionBanner({ state, error, attempts, onRetry, retrying }: ConnectionBannerProps) {
  if (state === "connected" && !error) return null
  return (
    <div className="connection-banner" role="alert">
      <div className="connection-text">
        <strong>{state === "connecting" ? "جارٍ الاتصال بخادم OpenCode…" : "تعذّر الاتصال بخادم OpenCode"}</strong>
        {error ? <span className="connection-error">{error}</span> : null}
        {attempts > 0 ? <span className="connection-attempts">عدد المحاولات: {attempts}</span> : null}
      </div>
      <button type="button" className="button" onClick={onRetry} disabled={retrying}>
        {retrying ? "جارٍ إعادة المحاولة…" : "إعادة المحاولة الآن"}
      </button>
    </div>
  )
}

import { Component, type ErrorInfo, type ReactNode } from "react"

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

/** Keeps one malformed message from taking down the whole reading window. */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // No telemetry: log only to the local browser console.
    console.error("companion render error", error, info.componentStack)
  }

  override render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="reader-empty" role="alert">
          <p className="empty-title">تعذر عرض هذا الجزء</p>
          <p className="muted ltr-island" dir="ltr">
            {this.state.error.message}
          </p>
          <button type="button" className="button" onClick={() => this.setState({ error: null })}>
            إعادة المحاولة
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

import { Component, type ErrorInfo, type ReactNode } from "react"

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

/**
 * Keeps one malformed message from taking down the whole reading page.
 * There is no retry control: the parent resets the boundary per session.
 */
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
        <div className="reading-error" role="alert">
          <p>تعذر عرض هذا الجزء من المحادثة.</p>
          <p className="muted ltr-island" dir="ltr">
            {this.state.error.message}
          </p>
        </div>
      )
    }
    return this.props.children
  }
}

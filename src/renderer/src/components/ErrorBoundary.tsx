import { Component, type ErrorInfo, type ReactNode } from 'react'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  error: Error | null
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    void window.onyk?.app.reportError({
      message: error.message,
      stack: [error.stack, info.componentStack].filter(Boolean).join('\n\n')
    })
  }

  override render(): ReactNode {
    if (!this.state.error) return this.props.children

    return (
      <main className="fatal-screen" data-fatal-error>
        <div className="fatal-screen__panel">
          <span className="fatal-screen__code">CORE FAULT // RENDERER</span>
          <h1>ONYK surface interrupted</h1>
          <p>
            The interface hit an unexpected error. Your settings and data are untouched. Reload the
            surface to reconnect to the main process.
          </p>
          <pre className="fatal-screen__detail">{this.state.error.message}</pre>
          <button type="button" className="button button--primary" onClick={() => location.reload()}>
            Reload surface
          </button>
        </div>
      </main>
    )
  }
}

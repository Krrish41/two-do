import React from 'react'
import { GlassButton } from '../glass/GlassButton'

interface ErrorBoundaryState {
  hasError: boolean
}

// The one class component in the app: React has no hook for catching render errors.
export class ErrorBoundary extends React.Component<React.PropsWithChildren, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: unknown) {
    console.error('The app could not be drawn:', error)
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return (
      <div role="alert" className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">
        <img src="./logo.svg" alt="" className="w-14 h-14" />
        <div>
          <h1 className="text-lg font-bold text-ink">This page couldn't be opened</h1>
          <p className="text-sm text-ink-muted mt-1 max-w-xs">
            Your saved tasks and notes are safe. Reload to continue.
          </p>
        </div>
        <GlassButton onClick={() => window.location.reload()}>Reload</GlassButton>
      </div>
    )
  }
}

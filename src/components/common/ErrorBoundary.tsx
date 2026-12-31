import React from 'react'
import { GlassButton } from '../glass/GlassButton'

export interface ErrorBoundaryProps {
  children: React.ReactNode
  /** In place of what could not be drawn. Without it, a message that fills the screen. */
  fallback?: React.ReactNode
  /** Drawing is tried again when this changes, for example to another page or a newer version of a row. */
  resetKey?: unknown
  onError?: () => void
}

interface ErrorBoundaryState {
  hasError: boolean
}

/** Keeps an error in its place. The one class component in the app: React has no hook for catching render errors. */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: unknown) {
    console.error('A part of the app could not be drawn:', error)
    this.props.onError?.()
  }

  componentDidUpdate(before: ErrorBoundaryProps, { hasError: hadError }: ErrorBoundaryState) {
    if (hadError && this.state.hasError && before.resetKey !== this.props.resetKey) this.setState({ hasError: false })
  }

  render() {
    const { children, fallback } = this.props
    if (!this.state.hasError) return children
    if (fallback !== undefined) return fallback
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

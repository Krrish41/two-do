import React from 'react'

export interface EmptyStateProps {
  icon: React.ReactNode
  title: string
  text: string
  /** A button that helps out */
  children?: React.ReactNode
}

/** Stands where a list would be. */
export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, text, children }) => (
  <div className="flex flex-col items-center justify-center py-16 px-4 text-center select-none">
    <div className="w-16 h-16 rounded-full glass-panel-subtle flex items-center justify-center mb-4 text-lavender-accent">
      {icon}
    </div>
    <h3 className="text-base font-bold text-ink">{title}</h3>
    <p className="text-xs sm:text-sm text-ink-muted mt-1 max-w-sm">{text}</p>
    {children && <div className="mt-4">{children}</div>}
  </div>
)

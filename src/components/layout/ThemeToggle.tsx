import React from 'react'
import { Sun, Moon } from 'lucide-react'
import { useThemeStore } from '../../stores/themeStore'

export const ThemeToggle: React.FC = () => {
  const isDark = useThemeStore((s) => s.isDark)
  const toggleTheme = useThemeStore((s) => s.toggleTheme)

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="w-8 h-8 inline-flex items-center justify-center rounded-xl bg-surface border border-glass-border hover:bg-surface-elevated shadow-xs transition-colors select-none"
      title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      aria-label="Toggle theme"
    >
      {isDark ? (
        <Moon key="dark" className="w-4 h-4 text-lavender-accent animate-turn-in motion-reduce:animate-none" />
      ) : (
        <Sun key="light" className="w-4 h-4 text-amber-500 animate-turn-in motion-reduce:animate-none" />
      )}
    </button>
  )
}

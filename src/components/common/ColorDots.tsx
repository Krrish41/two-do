import React from 'react'
import { cn } from '../../lib/utils'

export interface ColorDotsProps {
  colors: string[]
  value: string
  onChange: (color: string) => void
}

/** The colors a tag can have. */
export const ColorDots: React.FC<ColorDotsProps> = ({ colors, value, onChange }) => (
  <div className="flex items-center gap-2">
    {colors.map((color) => (
      <button
        key={color}
        type="button"
        onClick={() => onChange(color)}
        aria-label={`Color ${color}`}
        aria-pressed={value === color}
        style={{ backgroundColor: color }}
        className={cn(
          "relative w-[18px] h-[18px] rounded-full transition-transform cursor-pointer after:absolute after:-inset-1 after:content-['']",
          value === color
            ? 'scale-110 ring-2 ring-lavender-accent ring-offset-2 ring-offset-bg'
            : 'opacity-70 hover:opacity-100'
        )}
      />
    ))}
  </div>
)

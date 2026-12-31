import React from 'react'
import { PALETTE } from '../../lib/colors'
import { cn } from '../../lib/utils'

export interface ColorDotsProps {
  value: string
  onChange: (color: string) => void
}

/** The colors a tag or a folder can have. */
export const ColorDots: React.FC<ColorDotsProps> = ({ value, onChange }) => (
  <div className="flex items-center gap-2">
    {PALETTE.map(({ name, hex }) => (
      <button
        key={hex}
        type="button"
        onClick={() => onChange(hex)}
        title={name}
        aria-label={name}
        aria-pressed={value === hex}
        style={{ backgroundColor: hex }}
        className={cn(
          "relative w-[18px] h-[18px] rounded-full transition-transform cursor-pointer after:absolute after:-inset-1 after:content-['']",
          value === hex
            ? 'scale-110 ring-2 ring-lavender-accent ring-offset-2 ring-offset-bg'
            : 'opacity-70 hover:opacity-100'
        )}
      />
    ))}
  </div>
)

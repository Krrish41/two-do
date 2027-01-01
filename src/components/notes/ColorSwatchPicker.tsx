import React from 'react'
import { Check, Sparkles } from 'lucide-react'
import { useThemeStore } from '../../stores/themeStore'
import { getNoteLook, getNotePreset, NOTE_COLOR_PRESETS } from '../../lib/colors'
import { cn } from '../../lib/utils'

export interface ColorSwatchPickerProps {
  selectedColor: string | null
  onSelectColor: (hex: string) => void
}

export const ColorSwatchPicker: React.FC<ColorSwatchPickerProps> = ({ selectedColor, onSelectColor }) => {
  const isDark = useThemeStore((s) => s.isDark)

  return (
    <div className="flex items-center gap-2.5">
      {NOTE_COLOR_PRESETS.map((preset) => {
        const isClear = preset.id === 'clear'
        const isSelected = getNotePreset(selectedColor) === preset

        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => onSelectColor(preset.hex)}
            title={preset.name}
            aria-pressed={isSelected}
            style={isClear ? undefined : { backgroundColor: getNoteLook(preset, isDark).dot }}
            className={cn(
              'w-7 h-7 rounded-full flex items-center justify-center transition-all duration-200 shadow-xs border focus:outline-none select-none cursor-pointer',
              isClear
                ? 'bg-surface border-2 border-dashed border-lavender-accent shadow-xs'
                : 'border-ink/25',
              isSelected
                ? 'ring-2 ring-lavender-accent ring-offset-2 ring-offset-raised shadow-md'
                : 'hover:scale-110 opacity-80 hover:opacity-100'
            )}
          >
            {isSelected && !isClear && (
              // The dots are light in both themes
              <Check className="w-4 h-4 stroke-[3] text-[#2B1F3F]" />
            )}
            {isClear && !isSelected && <Sparkles className="w-4 h-4 text-lavender-accent" />}
            {isClear && isSelected && <Check className="w-4 h-4 text-lavender-accent stroke-[3]" />}
          </button>
        )
      })}
    </div>
  )
}

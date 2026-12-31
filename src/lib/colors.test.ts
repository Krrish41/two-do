import { describe, expect, it } from 'vitest'
import { getChosenFolderColor, getNotePreset, NO_FOLDER_COLOR, NOTE_COLOR_PRESETS, PALETTE } from './colors'

describe('getChosenFolderColor', () => {
  it('knows every color that is offered, however it is written', () => {
    for (const { hex } of PALETTE) {
      expect(getChosenFolderColor(hex)).toBe(hex)
      expect(getChosenFolderColor(hex.toLowerCase())).toBe(hex)
    }
  })

  it('takes the values that nobody has chosen for none', () => {
    for (const color of [NO_FOLDER_COLOR, '#9B7EDC', 'rubbish', '', null, undefined]) {
      expect(getChosenFolderColor(color)).toBeNull()
    }
  })
})

describe('getNotePreset', () => {
  it('finds the chosen color, and shows every other note as clear', () => {
    for (const preset of NOTE_COLOR_PRESETS) expect(getNotePreset(preset.hex.toUpperCase())).toBe(preset)
    for (const color of ['#FAF8F5', 'rgba(1, 2, 3, 0.5)', 'rubbish', '', null, undefined]) {
      expect(getNotePreset(color).id).toBe('clear')
    }
  })
})

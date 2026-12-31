/** The colors a tag or a folder can have */
export const PALETTE = [
  { name: 'Lavender', hex: '#8B5CF6' },
  { name: 'Blue', hex: '#3B82F6' },
  { name: 'Pink', hex: '#EC4899' },
  { name: 'Green', hex: '#10B981' },
  { name: 'Amber', hex: '#F59E0B' },
  { name: 'Indigo', hex: '#6366F1' },
  { name: 'Teal', hex: '#14B8A6' },
  { name: 'Rose', hex: '#F43F5E' },
] as const

export const DEFAULT_TAG_COLOR: string = PALETTE[0].hex

/** What the database stores for a folder whose color nobody has chosen. It is shown in the color of its icon. */
export const NO_FOLDER_COLOR = '#C4AEF0'

/** The color somebody chose for a folder. Null for none, and for the values that older versions stored unasked. */
export function getChosenFolderColor(color: string | null | undefined): string | null {
  return PALETTE.find(({ hex }) => hex.toLowerCase() === color?.toLowerCase())?.hex ?? null
}

/** The colors a note can have */
export const NOTE_COLOR_PRESETS = [
  {
    id: 'lavender',
    hex: '#E4DBF7',
    name: 'Lavender',
    darkBg: '#231838',
    darkBorder: 'rgba(167, 139, 250, 0.35)',
    swatchLight: '#E4DBF7',
    swatchDark: '#8B5CF6',
  },
  {
    id: 'skyblue',
    hex: '#D6E8FF',
    name: 'Soft Blue',
    darkBg: '#13233D',
    darkBorder: 'rgba(96, 165, 250, 0.35)',
    swatchLight: '#D6E8FF',
    swatchDark: '#3B82F6',
  },
  {
    id: 'blossom',
    hex: '#FBDDEA',
    name: 'Rose Pink',
    darkBg: '#361528',
    darkBorder: 'rgba(244, 114, 182, 0.35)',
    swatchLight: '#FBDDEA',
    swatchDark: '#EC4899',
  },
  {
    id: 'mint',
    hex: '#D9F5E3',
    name: 'Mint Glow',
    darkBg: '#122B22',
    darkBorder: 'rgba(52, 211, 153, 0.35)',
    swatchLight: '#D9F5E3',
    swatchDark: '#10B981',
  },
  {
    id: 'clear',
    hex: 'rgba(255,255,255,0.4)',
    name: 'Glass Clear',
    darkBg: 'rgba(255, 255, 255, 0.05)',
    darkBorder: 'rgba(255, 255, 255, 0.12)',
    swatchLight: 'rgba(255,255,255,0.7)',
    swatchDark: 'rgba(255,255,255,0.18)',
  },
] as const

export type NoteColorPreset = (typeof NOTE_COLOR_PRESETS)[number]
const CLEAR = NOTE_COLOR_PRESETS[NOTE_COLOR_PRESETS.length - 1]

/** The preset a note is shown with. Notes without a color, or with one that is not offered, are clear. */
export function getNotePreset(color: string | null | undefined): NoteColorPreset {
  return NOTE_COLOR_PRESETS.find(({ hex }) => hex.toLowerCase() === color?.toLowerCase()) ?? CLEAR
}

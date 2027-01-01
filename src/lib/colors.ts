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

/** How a note is shown in one theme. The dot stands for the color where the note itself is not shown. */
export interface NoteLook {
  background: string
  border: string
  dot: string
}

interface NoteColorPreset {
  id: string
  name: string
  /** What the database stores. Notes of both people have it, so it stays when the looks change. */
  hex: string
  light: NoteLook
  dark: NoteLook
}

/** The colors a note can have. In each theme all of them have the same lightness, so that no note stands out. */
export const NOTE_COLOR_PRESETS: readonly NoteColorPreset[] = [
  {
    id: 'lavender',
    name: 'Lavender',
    hex: '#E4DBF7',
    light: { background: '#DED2F6', border: '#BEAEDE', dot: '#BEAEDE' },
    dark: { background: '#58447E', border: '#8F7ABC', dot: '#C1A9EE' },
  },
  {
    id: 'skyblue',
    name: 'Soft Blue',
    hex: '#D6E8FF',
    light: { background: '#C1DCFA', border: '#96BBE3', dot: '#96BBE3' },
    dark: { background: '#3D5268', border: '#6583A3', dot: '#85BCF5' },
  },
  {
    id: 'blossom',
    name: 'Rose Pink',
    hex: '#FBDDEA',
    light: { background: '#F4CCDE', border: '#DBA6BE', dot: '#DBA6BE' },
    dark: { background: '#70445D', border: '#A4748E', dot: '#E89DC0' },
  },
  {
    id: 'mint',
    name: 'Mint Glow',
    hex: '#D9F5E3',
    light: { background: '#BBE4D1', border: '#8DC6AC', dot: '#8DC6AC' },
    dark: { background: '#37584A', border: '#5D8C77', dot: '#75CCA7' },
  },
  {
    id: 'clear',
    name: 'Glass Clear',
    hex: 'rgba(255,255,255,0.4)',
    light: { background: 'var(--color-raised)', border: 'var(--color-glass-border)', dot: 'var(--color-glass-border)' },
    dark: { background: 'var(--color-raised)', border: 'var(--color-glass-border)', dot: 'var(--color-glass-border)' },
  },
]

const CLEAR = NOTE_COLOR_PRESETS[NOTE_COLOR_PRESETS.length - 1]

/** The preset a note is shown with. Notes without a color, or with one that is not offered, are clear. */
export function getNotePreset(color: string | null | undefined): NoteColorPreset {
  return NOTE_COLOR_PRESETS.find(({ hex }) => hex.toLowerCase() === color?.toLowerCase()) ?? CLEAR
}

export const getNoteLook = (preset: NoteColorPreset, isDark: boolean): NoteLook => (isDark ? preset.dark : preset.light)

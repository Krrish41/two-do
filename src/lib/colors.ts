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

/** How much of an icon's color is its own. The rest is the color of the text, or pale ones would get lost on white. */
export const ICON_COLOR_PERCENT = 60
export const getIconColor = (hex: string) => `color-mix(in srgb, ${hex} ${ICON_COLOR_PERCENT}%, var(--color-ink))`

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
    light: { background: '#CDB6F9', border: '#AA8DDE', dot: '#AA8DDE' },
    dark: { background: '#5F3D8E', border: '#9076BE', dot: '#CAACFF' },
  },
  {
    id: 'skyblue',
    name: 'Soft Blue',
    hex: '#D6E8FF',
    light: { background: '#BBDAFF', border: '#88B4ED', dot: '#88B4ED' },
    dark: { background: '#2E5483', border: '#5788C7', dot: '#88C1FF' },
  },
  {
    id: 'blossom',
    name: 'Rose Pink',
    hex: '#FBDDEA',
    light: { background: '#FBC7DC', border: '#E098B7', dot: '#E098B7' },
    dark: { background: '#763A64', border: '#B5689D', dot: '#F19FD6' },
  },
  {
    id: 'mint',
    name: 'Mint Glow',
    hex: '#D9F5E3',
    light: { background: '#B3E6CE', border: '#80C4A5', dot: '#80C4A5' },
    dark: { background: '#265F49', border: '#4B9878', dot: '#69D6AA' },
  },
  {
    id: 'clear',
    name: 'Glass Clear',
    hex: 'rgba(255,255,255,0.4)',
    light: { background: 'var(--color-surface)', border: 'var(--color-glass-border)', dot: 'var(--color-glass-border)' },
    dark: { background: 'var(--color-surface)', border: 'var(--color-glass-border)', dot: 'var(--color-glass-border)' },
  },
]

const CLEAR = NOTE_COLOR_PRESETS[NOTE_COLOR_PRESETS.length - 1]

/** The preset a note is shown with. Notes without a color, or with one that is not offered, are clear. */
export function getNotePreset(color: string | null | undefined): NoteColorPreset {
  return NOTE_COLOR_PRESETS.find(({ hex }) => hex.toLowerCase() === color?.toLowerCase()) ?? CLEAR
}

export const getNoteLook = (preset: NoteColorPreset, isDark: boolean): NoteLook => (isDark ? preset.dark : preset.light)

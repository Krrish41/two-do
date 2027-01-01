import React from 'react'
import {
  FolderIcon,
  BriefcaseIcon,
  HomeIcon,
  PlaneIcon,
  PaletteIcon,
  LightbulbIcon,
  BookOpenIcon,
  TargetIcon,
  SparklesIcon,
  CodeIcon,
  HeartIcon,
  StarIcon,
  CompassIcon,
  MusicIcon,
  TagIcon,
} from '../icons'
import { getChosenFolderColor } from '../../lib/colors'
import type { Folder } from '../../lib/database.types'
import { cn } from '../../lib/utils'

export interface FolderIconOption {
  id: string
  label: string
  icon: React.FC<{ size?: number | string; className?: string }>
  /** Shown as long as nobody has chosen a color */
  color: string
  /** The color of the palette that comes closest to it */
  nearest: string
  /** Emojis and words that folders from the first versions have instead of the id */
  oldNames: string[]
}

export const FOLDER_ICON_OPTIONS: FolderIconOption[] = [
  { id: 'folder', label: 'Folder', icon: FolderIcon, color: 'text-amber-500', nearest: '#F59E0B', oldNames: [] },
  { id: 'briefcase', label: 'Work', icon: BriefcaseIcon, color: 'text-orange-500', nearest: '#F59E0B', oldNames: ['💼', 'work'] },
  { id: 'home', label: 'Home', icon: HomeIcon, color: 'text-emerald-500', nearest: '#10B981', oldNames: ['🏡', 'house'] },
  { id: 'plane', label: 'Travel', icon: PlaneIcon, color: 'text-sky-500', nearest: '#3B82F6', oldNames: ['✈️', '✈', 'travel'] },
  { id: 'palette', label: 'Design', icon: PaletteIcon, color: 'text-pink-500', nearest: '#EC4899', oldNames: ['🎨', 'art', 'design'] },
  { id: 'lightbulb', label: 'Ideas', icon: LightbulbIcon, color: 'text-amber-400', nearest: '#F59E0B', oldNames: ['💡', 'ideas'] },
  { id: 'book', label: 'Reading', icon: BookOpenIcon, color: 'text-indigo-400', nearest: '#6366F1', oldNames: ['📚', 'books', 'reading'] },
  { id: 'target', label: 'Goals', icon: TargetIcon, color: 'text-rose-500', nearest: '#F43F5E', oldNames: ['🎯', 'goals'] },
  { id: 'sparkles', label: 'Special', icon: SparklesIcon, color: 'text-lavender-accent', nearest: '#8B5CF6', oldNames: ['✨', 'special'] },
  { id: 'code', label: 'Code', icon: CodeIcon, color: 'text-teal-400', nearest: '#14B8A6', oldNames: ['💻', 'dev'] },
  { id: 'star', label: 'Star', icon: StarIcon, color: 'text-yellow-500', nearest: '#F59E0B', oldNames: ['⭐', 'starred'] },
  { id: 'music', label: 'Music', icon: MusicIcon, color: 'text-purple-400', nearest: '#8B5CF6', oldNames: ['🎵'] },
]

/** Shown for folders that have them, but no longer offered */
const OLD_ICONS: FolderIconOption[] = [
  { id: 'heart', label: 'Heart', icon: HeartIcon, color: 'text-rose-400', nearest: '#F43F5E', oldNames: ['❤️', '💖', '💕', 'love'] },
  { id: 'compass', label: 'Compass', icon: CompassIcon, color: 'text-cyan-500', nearest: '#14B8A6', oldNames: ['🧭'] },
  { id: 'tag', label: 'Tag', icon: TagIcon, color: 'text-lavender-accent', nearest: '#8B5CF6', oldNames: ['🏷️', '🏷'] },
]

/** The icon that a folder is shown with. Anything unknown is the plain folder. */
export function getFolderIcon(name: string | null | undefined): FolderIconOption {
  const wanted = (name ?? '').toLowerCase().trim()
  const isWanted = ({ id, oldNames }: FolderIconOption) => id === wanted || oldNames.includes(wanted)
  return [...FOLDER_ICON_OPTIONS, ...OLD_ICONS].find(isWanted) ?? FOLDER_ICON_OPTIONS[0]
}

export interface FolderIconRendererProps {
  folder: Pick<Folder, 'icon' | 'color'>
  size?: number | string
  /** In the color of the text, for the chosen folder on the accent color */
  isOnAccent?: boolean
  className?: string
}

/** The icon of a folder in its color. Every place that shows a folder uses this. */
export const FolderIconRenderer: React.FC<FolderIconRendererProps> = ({ folder, size = 18, isOnAccent, className }) => {
  const { icon: Icon, color } = getFolderIcon(folder.icon)
  if (isOnAccent) return <Icon size={size} className={cn('text-on-accent', className)} />

  const chosen = getChosenFolderColor(folder.color)
  if (!chosen) return <Icon size={size} className={cn(color, className)} />
  return (
    <span className={cn('inline-flex', className)} style={{ color: chosen }}>
      <Icon size={size} />
    </span>
  )
}

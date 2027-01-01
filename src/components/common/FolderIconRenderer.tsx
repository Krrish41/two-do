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
import { getChosenFolderColor, getIconColor } from '../../lib/colors'
import type { Folder } from '../../lib/database.types'
import { cn } from '../../lib/utils'

export interface FolderIconOption {
  id: string
  label: string
  icon: React.FC<{ size?: number | string; className?: string }>
  /** Of the palette, as long as nobody has chosen another one */
  color: string
  /** Emojis and words that folders from the first versions have instead of the id */
  oldNames: string[]
}

export const FOLDER_ICON_OPTIONS: FolderIconOption[] = [
  { id: 'folder', label: 'Folder', icon: FolderIcon, color: '#F59E0B', oldNames: [] },
  { id: 'briefcase', label: 'Work', icon: BriefcaseIcon, color: '#F59E0B', oldNames: ['💼', 'work'] },
  { id: 'home', label: 'Home', icon: HomeIcon, color: '#10B981', oldNames: ['🏡', 'house'] },
  { id: 'plane', label: 'Travel', icon: PlaneIcon, color: '#3B82F6', oldNames: ['✈️', '✈', 'travel'] },
  { id: 'palette', label: 'Design', icon: PaletteIcon, color: '#EC4899', oldNames: ['🎨', 'art', 'design'] },
  { id: 'lightbulb', label: 'Ideas', icon: LightbulbIcon, color: '#F59E0B', oldNames: ['💡', 'ideas'] },
  { id: 'book', label: 'Reading', icon: BookOpenIcon, color: '#6366F1', oldNames: ['📚', 'books', 'reading'] },
  { id: 'target', label: 'Goals', icon: TargetIcon, color: '#F43F5E', oldNames: ['🎯', 'goals'] },
  { id: 'sparkles', label: 'Special', icon: SparklesIcon, color: '#8B5CF6', oldNames: ['✨', 'special'] },
  { id: 'code', label: 'Code', icon: CodeIcon, color: '#14B8A6', oldNames: ['💻', 'dev'] },
  { id: 'star', label: 'Star', icon: StarIcon, color: '#F59E0B', oldNames: ['⭐', 'starred'] },
  { id: 'music', label: 'Music', icon: MusicIcon, color: '#8B5CF6', oldNames: ['🎵'] },
]

/** Shown for folders that have them, but no longer offered */
const OLD_ICONS: FolderIconOption[] = [
  { id: 'heart', label: 'Heart', icon: HeartIcon, color: '#F43F5E', oldNames: ['❤️', '💖', '💕', 'love'] },
  { id: 'compass', label: 'Compass', icon: CompassIcon, color: '#14B8A6', oldNames: ['🧭'] },
  { id: 'tag', label: 'Tag', icon: TagIcon, color: '#8B5CF6', oldNames: ['🏷️', '🏷'] },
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

  return (
    <span
      className={cn('inline-flex', className)}
      style={{ color: getIconColor(getChosenFolderColor(folder.color) ?? color) }}
    >
      <Icon size={size} />
    </span>
  )
}

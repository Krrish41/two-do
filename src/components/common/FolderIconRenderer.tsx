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
import { cn } from '../../lib/utils'

export interface FolderIconOption {
  id: string
  label: string
  icon: React.FC<{ size?: number | string; className?: string }>
  color: string
  /** Emojis and words that folders from the first versions have instead of the id */
  oldNames: string[]
}

export const FOLDER_ICON_OPTIONS: FolderIconOption[] = [
  { id: 'folder', label: 'Folder', icon: FolderIcon, color: 'text-amber-500', oldNames: [] },
  { id: 'briefcase', label: 'Work', icon: BriefcaseIcon, color: 'text-orange-500', oldNames: ['💼', 'work'] },
  { id: 'home', label: 'Home', icon: HomeIcon, color: 'text-emerald-500', oldNames: ['🏡', 'house'] },
  { id: 'plane', label: 'Travel', icon: PlaneIcon, color: 'text-sky-500', oldNames: ['✈️', '✈', 'travel'] },
  { id: 'palette', label: 'Design', icon: PaletteIcon, color: 'text-pink-500', oldNames: ['🎨', 'art', 'design'] },
  { id: 'lightbulb', label: 'Ideas', icon: LightbulbIcon, color: 'text-amber-400', oldNames: ['💡', 'ideas'] },
  { id: 'book', label: 'Reading', icon: BookOpenIcon, color: 'text-indigo-400', oldNames: ['📚', 'books', 'reading'] },
  { id: 'target', label: 'Goals', icon: TargetIcon, color: 'text-rose-500', oldNames: ['🎯', 'goals'] },
  { id: 'sparkles', label: 'Special', icon: SparklesIcon, color: 'text-lavender-accent', oldNames: ['✨', 'special'] },
  { id: 'code', label: 'Code', icon: CodeIcon, color: 'text-teal-400', oldNames: ['💻', 'dev'] },
  { id: 'star', label: 'Star', icon: StarIcon, color: 'text-yellow-500', oldNames: ['⭐', 'starred'] },
  { id: 'music', label: 'Music', icon: MusicIcon, color: 'text-purple-400', oldNames: ['🎵'] },
]

/** Shown for folders that have them, but no longer offered */
const OLD_ICONS: FolderIconOption[] = [
  { id: 'heart', label: 'Heart', icon: HeartIcon, color: 'text-rose-400', oldNames: ['❤️', '💖', 'love'] },
  { id: 'compass', label: 'Compass', icon: CompassIcon, color: 'text-cyan-500', oldNames: ['🧭'] },
  { id: 'tag', label: 'Tag', icon: TagIcon, color: 'text-lavender-accent', oldNames: ['🏷️', '🏷'] },
]

/** The icon that a folder is shown with. Anything unknown is the plain folder. */
export function getFolderIcon(name: string | null | undefined): FolderIconOption {
  const wanted = (name ?? '').toLowerCase().trim()
  const isWanted = ({ id, oldNames }: FolderIconOption) => id === wanted || oldNames.includes(wanted)
  return [...FOLDER_ICON_OPTIONS, ...OLD_ICONS].find(isWanted) ?? FOLDER_ICON_OPTIONS[0]
}

export interface FolderIconRendererProps {
  icon?: string | null
  size?: number | string
  className?: string
}

export const FolderIconRenderer: React.FC<FolderIconRendererProps> = ({ icon, size = 18, className }) => {
  const { icon: Icon, color } = getFolderIcon(icon)
  return <Icon size={size} className={cn(color, className)} />
}

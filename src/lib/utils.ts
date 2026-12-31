import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** What the lists show for a title or a name, also when a row has none. Sorting and searching use the same. */
export function orUntitled(name: string | null | undefined): string {
  return name?.trim() || 'Untitled'
}

/** Folders and tags arrive in any order. By name, they are in the same place for both people and stay there. */
export function sortByName<T extends { id: string; name: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => orUntitled(a.name).localeCompare(orUntitled(b.name)) || (a.id < b.id ? -1 : 1))
}

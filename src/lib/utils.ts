import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Folders and tags arrive in any order. By name, they are in the same place for both people and stay there. */
export function sortByName<T extends { id: string; name: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1))
}

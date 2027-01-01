import { create } from 'zustand'

/** Whose tasks or notes a page shows */
export type Creator = 'all' | 'mine' | 'partner'

/** The tab that is chosen on the open page, for the discs behind it. `all` on pages without these tabs. */
export const useCreatorTabStore = create<{ creator: Creator }>(() => ({ creator: 'all' }))

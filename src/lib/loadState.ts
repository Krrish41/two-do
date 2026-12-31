export type LoadState = 'loading' | 'loaded' | 'failed'

/** Of a store, to be used as its selector: `useTaskStore(getLoadState)` */
export const getLoadState = ({ hasLoaded, hasFailed }: { hasLoaded: boolean; hasFailed: boolean }): LoadState =>
  hasLoaded ? 'loaded' : hasFailed ? 'failed' : 'loading'

/** For the line below the title of a page */
export const getLoadingText = (state: LoadState) => (state === 'failed' ? 'Not loaded' : 'Loading...')

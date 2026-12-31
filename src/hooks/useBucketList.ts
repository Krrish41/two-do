import { getLoadState, type LoadState } from '../lib/loadState'
import { getBucketListFolderId } from '../lib/taskQueries'
import { useNoteStore } from '../stores/noteStore'

/**
 * The Bucket List is a folder, and at the first visit the folders come after the tasks. Until this one is here nobody
 * can tell which tasks belong to it, and no task can be put there.
 */
export function useBucketList(): { folderId: string | null; state: LoadState } {
  const folderId = useNoteStore((s) => getBucketListFolderId(s.folders))
  const state = useNoteStore(getLoadState)
  return { folderId, state: folderId ? 'loaded' : state }
}

import { useEffect, useState } from 'react'
import { useNoteStore } from '../stores/noteStore'

/**
 * True once it is certain that the folder of an open page does not exist. A folder that was here a moment ago has
 * just been deleted. One that was never here can be newer than the lists on this device, so the server is asked first.
 */
export function useIsFolderGone(folderId: string | undefined): boolean {
  const isHere = useNoteStore((s) => s.folders.some((f) => f.id === folderId))
  const hasLoaded = useNoteStore((s) => s.hasLoaded)
  const fetchNotes = useNoteStore((s) => s.fetchNotes)
  /** The folder for which a look at the lists is enough */
  const [checkedId, setCheckedId] = useState<string>()
  if (isHere && checkedId !== folderId) setCheckedId(folderId)

  const isMissing = folderId !== undefined && hasLoaded && !isHere
  const hasToAsk = isMissing && checkedId !== folderId
  useEffect(() => {
    if (!hasToAsk) return
    let isActive = true
    void fetchNotes().then(() => isActive && setCheckedId(folderId))
    return () => {
      isActive = false
    }
  }, [hasToAsk, folderId, fetchNotes])

  return isMissing && !hasToAsk
}

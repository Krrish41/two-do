import { FolderIcon, HeartIcon } from '../icons'
import type { DropdownOption } from '../glass/GlassDropdown'
import { FolderIconRenderer } from './FolderIconRenderer'
import type { Folder } from '../../lib/database.types'
import { getBucketListFolderId, getCustomFolders } from '../../lib/taskQueries'
import { orUntitled } from '../../lib/utils'

/**
 * The choices of every list in which a folder is picked. The Bucket List is among them only when it is the current
 * folder: tasks get there with a button of their own, and for notes it is not offered.
 */
export function getFolderOptions(folders: Folder[], currentFolderId?: string | null): DropdownOption[] {
  const bucketListFolderId = getBucketListFolderId(folders)
  return [
    { value: '', label: 'No Folder', icon: <FolderIcon size={14} className="text-ink-muted" /> },
    ...(bucketListFolderId && bucketListFolderId === currentFolderId
      ? [{ value: bucketListFolderId, label: 'Bucket List', icon: <HeartIcon size={14} className="text-rose-500" /> }]
      : []),
    ...getCustomFolders(folders).map((folder) => ({
      value: folder.id,
      label: orUntitled(folder.name),
      icon: <FolderIconRenderer folder={folder} size={14} className="flex-shrink-0" />,
    })),
  ]
}

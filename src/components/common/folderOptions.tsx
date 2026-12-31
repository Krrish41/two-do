import { FolderIcon } from '../icons'
import type { DropdownOption } from '../glass/GlassDropdown'
import { FolderIconRenderer } from './FolderIconRenderer'
import type { Folder } from '../../lib/database.types'
import { getCustomFolders } from '../../lib/taskQueries'
import { orUntitled } from '../../lib/utils'

/** The choices of every list in which a folder is picked */
export function getFolderOptions(folders: Folder[]): DropdownOption[] {
  return [
    { value: '', label: 'No Folder', icon: <FolderIcon size={14} className="text-ink-muted" /> },
    ...getCustomFolders(folders).map((folder) => ({
      value: folder.id,
      label: orUntitled(folder.name),
      icon: <FolderIconRenderer folder={folder} size={14} className="flex-shrink-0" />,
    })),
  ]
}

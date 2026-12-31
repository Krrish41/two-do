import React from 'react'
import { GlassConfirmDialog } from '../glass/GlassConfirmDialog'
import { useNoteStore } from '../../stores/noteStore'
import type { Folder } from '../../lib/database.types'
import { orUntitled } from '../../lib/utils'

export interface DeleteFolderDialogProps {
  /** Open while there is one */
  folder: Folder | null
  onClose: () => void
}

export const DeleteFolderDialog: React.FC<DeleteFolderDialogProps> = ({ folder, onClose }) => {
  const deleteFolder = useNoteStore((s) => s.deleteFolder)

  return (
    <GlassConfirmDialog
      isOpen={folder !== null}
      title="Delete Folder?"
      description={`"${orUntitled(folder?.name)}" is deleted. The tasks and notes in it stay, without a folder.`}
      confirmText="Delete Folder"
      variant="danger"
      onConfirm={() => {
        if (folder) void deleteFolder(folder.id)
        onClose()
      }}
      onCancel={onClose}
    />
  )
}

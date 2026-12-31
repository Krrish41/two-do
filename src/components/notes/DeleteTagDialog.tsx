import React from 'react'
import { GlassConfirmDialog } from '../glass/GlassConfirmDialog'
import { useNoteStore } from '../../stores/noteStore'
import { getTagCounts } from '../../lib/noteQueries'
import type { Tag } from '../../lib/database.types'
import { orUntitled } from '../../lib/utils'

export interface DeleteTagDialogProps {
  /** Open while there is one */
  tag: Tag | null
  onClose: () => void
}

export const DeleteTagDialog: React.FC<DeleteTagDialogProps> = ({ tag, onClose }) => {
  const deleteTag = useNoteStore((s) => s.deleteTag)
  const count = useNoteStore((s) => (tag ? getTagCounts(s.notes, s.noteTags).get(tag.id) ?? 0 : 0))

  return (
    <GlassConfirmDialog
      isOpen={tag !== null}
      title={`Delete #${orUntitled(tag?.name)}?`}
      description={
        count === 0
          ? 'No note has this tag.'
          : `The tag is removed from ${count} ${count === 1 ? 'note' : 'notes'}. The notes themselves stay.`
      }
      confirmText="Delete Tag"
      variant="danger"
      onConfirm={() => {
        if (tag) void deleteTag(tag.id)
        onClose()
      }}
      onCancel={onClose}
    />
  )
}

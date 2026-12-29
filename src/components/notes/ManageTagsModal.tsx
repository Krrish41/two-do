import React, { useMemo, useState } from 'react'
import { Edit2 } from 'lucide-react'
import { CheckIcon, CloseIcon, PlusIcon, TagIcon, TrashIcon } from '../icons'
import { useNoteStore } from '../../stores/noteStore'
import { GlassButton } from '../glass/GlassButton'
import { GlassConfirmDialog } from '../glass/GlassConfirmDialog'
import { GlassModal } from '../glass/GlassModal'
import { ColorDots } from '../common/ColorDots'
import { CountBadge } from '../common/CountBadge'
import { getSortedTags, getTagCounts } from '../../lib/noteQueries'
import type { Tag } from '../../lib/database.types'

export interface ManageTagsModalProps {
  isOpen: boolean
  onClose: () => void
}

const PRESET_COLORS = [
  '#8B5CF6', // Lavender
  '#3B82F6', // Blue
  '#EC4899', // Pink
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#6366F1', // Indigo
  '#14B8A6', // Teal
  '#F43F5E', // Rose
]

export const ManageTagsModal: React.FC<ManageTagsModalProps> = ({ isOpen, onClose }) => {
  const tags = useNoteStore((s) => getSortedTags(s.tags))
  const notes = useNoteStore((s) => s.notes)
  const noteTags = useNoteStore((s) => s.noteTags)
  const createTag = useNoteStore((s) => s.createTag)
  const updateTag = useNoteStore((s) => s.updateTag)
  const deleteTag = useNoteStore((s) => s.deleteTag)

  // Creation State
  const [newTagName, setNewTagName] = useState('')
  const [newTagColor, setNewTagColor] = useState(PRESET_COLORS[0])
  const [isCreating, setIsCreating] = useState(false)

  // Editing State
  const [editingTagId, setEditingTagId] = useState<string | null>(null)
  const [editingTagName, setEditingTagName] = useState('')
  const [editingTagColor, setEditingTagColor] = useState('')

  // Delete Confirmation
  const [tagToDelete, setTagToDelete] = useState<Tag | null>(null)

  const tagCounts = useMemo(() => getTagCounts(notes, noteTags), [notes, noteTags])
  const deleteCount = tagToDelete ? tagCounts.get(tagToDelete.id) ?? 0 : 0

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTagName.trim()) return

    createTag(newTagName.trim(), newTagColor)
    setNewTagName('')
    setIsCreating(false)
  }

  const startEditing = (tag: Tag) => {
    setEditingTagId(tag.id)
    setEditingTagName(tag.name)
    setEditingTagColor(tag.color || PRESET_COLORS[0])
  }

  const cancelEditing = () => {
    setEditingTagId(null)
    setEditingTagName('')
    setEditingTagColor('')
  }

  const handleSaveEdit = (id: string) => {
    if (!editingTagName.trim()) return
    void updateTag(id, {
      name: editingTagName.trim(),
      color: editingTagColor,
    })
    cancelEditing()
  }

  const confirmDelete = () => {
    if (!tagToDelete) return
    void deleteTag(tagToDelete.id)
    setTagToDelete(null)
  }

  return (
    <>
      <GlassModal isOpen={isOpen} onClose={onClose} title="Tags" icon={<TagIcon size={18} />}>
        <div className="flex flex-col gap-2">
          {isCreating ? (
            <form onSubmit={handleCreate} className="p-3.5 rounded-2xl bg-surface border border-glass-border flex flex-col gap-3">
              <label className="flex items-center gap-2 text-sm font-semibold text-ink-muted">
                #
                <input
                  type="text"
                  aria-label="Name of the new tag"
                  placeholder="tag-name"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  className="flex-1 min-w-0 bg-transparent text-ink outline-none"
                  autoFocus
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3 pt-3 border-t border-glass-border-subtle">
                <ColorDots colors={PRESET_COLORS} value={newTagColor} onChange={setNewTagColor} />
                <div className="flex items-center gap-2 ml-auto">
                  <GlassButton type="button" variant="secondary" size="sm" onClick={() => setIsCreating(false)}>
                    Cancel
                  </GlassButton>
                  <GlassButton type="submit" size="sm" disabled={!newTagName.trim()}>
                    Save
                  </GlassButton>
                </div>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setIsCreating(true)}
              className="h-11 flex items-center justify-center gap-1.5 rounded-2xl border border-dashed border-lavender-accent/40 text-lavender-accent hover:bg-lavender-accent/10 text-xs font-bold transition-colors cursor-pointer"
            >
              <PlusIcon size={16} />
              <span>Create New Tag</span>
            </button>
          )}

          {tags.length === 0 && (
            <p className="py-6 text-center text-xs text-ink-muted">No tags yet. With tags you find notes of the same topic.</p>
          )}

          {tags.map((tag) => {
            const count = tagCounts.get(tag.id) ?? 0

            if (editingTagId === tag.id) {
              return (
                <div key={tag.id} className="p-3.5 rounded-2xl bg-surface border border-lavender-accent/40 flex flex-col gap-3">
                  <label className="flex items-center gap-2 text-sm font-semibold text-lavender-accent">
                    #
                    <input
                      type="text"
                      value={editingTagName}
                      onChange={(e) => setEditingTagName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleSaveEdit(tag.id)
                      }}
                      aria-label="Tag name"
                      className="flex-1 min-w-0 bg-transparent text-ink outline-none"
                      autoFocus
                    />
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3 pt-3 border-t border-glass-border-subtle">
                    <ColorDots colors={PRESET_COLORS} value={editingTagColor} onChange={setEditingTagColor} />
                    <div className="flex items-center gap-1 ml-auto">
                      <button
                        type="button"
                        onClick={cancelEditing}
                        className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
                        title="Cancel"
                        aria-label="Cancel"
                      >
                        <CloseIcon size={18} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(tag.id)}
                        className="p-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15 transition-colors cursor-pointer"
                        title="Save changes"
                        aria-label="Save changes"
                      >
                        <CheckIcon size={18} />
                      </button>
                    </div>
                  </div>
                </div>
              )
            }

            return (
              <div
                key={tag.id}
                className="h-12 flex items-center justify-between gap-2 pl-3.5 pr-2 rounded-2xl bg-surface border border-glass-border"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: tag.color || PRESET_COLORS[0] }}
                  />
                  <span className="text-sm font-semibold text-ink truncate">#{tag.name}</span>
                  <CountBadge>
                    {count} {count === 1 ? 'note' : 'notes'}
                  </CountBadge>
                </div>

                <div className="flex items-center flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => startEditing(tag)}
                    className="p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
                    title="Edit Tag"
                    aria-label={`Edit tag ${tag.name}`}
                  >
                    <Edit2 size={17} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTagToDelete(tag)}
                    className="p-2 rounded-lg text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    title="Delete Tag"
                    aria-label={`Delete tag ${tag.name}`}
                  >
                    <TrashIcon size={17} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </GlassModal>

      {/* Delete Tag Confirmation Dialog */}
      <GlassConfirmDialog
        isOpen={Boolean(tagToDelete)}
        title={`Delete #${tagToDelete?.name || ''}?`}
        description={
          tagToDelete
            ? `This permanently deletes the tag and removes it from ${deleteCount} ${
                deleteCount === 1 ? 'note' : 'notes'
              }. The notes themselves stay.`
            : ''
        }
        confirmText="Delete Tag"
        cancelText="Cancel"
        variant="danger"
        onConfirm={confirmDelete}
        onCancel={() => setTagToDelete(null)}
      />
    </>
  )
}

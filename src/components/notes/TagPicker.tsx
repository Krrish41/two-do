import React, { useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { CloseIcon, PlusIcon } from '../icons'
import { cleanTagName, useNoteStore } from '../../stores/noteStore'
import { GlassButton } from '../glass/GlassButton'
import { ColorDots } from '../common/ColorDots'
import { FilterChip } from '../common/FilterChip'
import { TagMark } from '../common/TagMark'
import { ManageTagsModal } from './ManageTagsModal'
import { DEFAULT_TAG_COLOR } from '../../lib/colors'
import { getSortedTags } from '../../lib/noteQueries'
import { cn, orUntitled } from '../../lib/utils'

export interface TagPickerProps {
  noteId?: string
  className?: string
}

export const TagPicker: React.FC<TagPickerProps> = ({ noteId, className }) => {
  const tags = useNoteStore((s) => getSortedTags(s.tags))
  const noteTags = useNoteStore((s) => s.noteTags)
  const toggleNoteTag = useNoteStore((s) => s.toggleNoteTag)
  const createTag = useNoteStore((s) => s.createTag)

  const [isCreating, setIsCreating] = useState(false)
  const [isManageModalOpen, setIsManageModalOpen] = useState(false)
  const [newTagName, setNewTagName] = useState('')
  const [selectedTagColor, setSelectedTagColor] = useState(DEFAULT_TAG_COLOR)

  const activeTagIds = noteId
    ? noteTags.filter((nt) => nt.note_id === noteId).map((nt) => nt.tag_id)
    : []

  /** The next tag starts with an empty form, whether this one was added or not. */
  const closeForm = () => {
    setNewTagName('')
    setSelectedTagColor(DEFAULT_TAG_COLOR)
    setIsCreating(false)
  }

  const handleCreateTag = (e: React.FormEvent) => {
    e.preventDefault()
    if (!cleanTagName(newTagName)) return

    const created = createTag(newTagName, selectedTagColor)
    // createTag returns the existing tag for a known name. Toggling that would take it off the note.
    if (created && noteId && !activeTagIds.includes(created.id)) {
      void toggleNoteTag(noteId, created.id)
    }
    closeForm()
  }

  return (
    <>
      <div className={cn('flex flex-col gap-2', className)}>
        <div className="flex flex-wrap items-center gap-1.5">
          {tags.map((tag) => {
            const isActive = activeTagIds.includes(tag.id)
            return (
              <FilterChip key={tag.id} isSelected={isActive} onClick={() => noteId && void toggleNoteTag(noteId, tag.id)}>
                <TagMark color={tag.color} isSelected={isActive} />
                <span className="truncate">#{orUntitled(tag.name)}</span>
              </FilterChip>
            )
          })}

          {!isCreating && (
            <>
              <FilterChip kind="add" onClick={() => setIsCreating(true)}>
                <PlusIcon size={14} />
                New Tag
              </FilterChip>
              {tags.length > 0 && (
                <FilterChip title="Manage Tags" onClick={() => setIsManageModalOpen(true)}>
                  <SlidersHorizontal size={14} />
                  Manage
                </FilterChip>
              )}
            </>
          )}
        </div>

        {isCreating && (
          <form
            onSubmit={handleCreateTag}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 p-2 pl-3.5 rounded-2xl bg-surface border border-glass-border"
          >
            <label className="flex items-center gap-1.5 flex-1 min-w-[120px] text-sm font-semibold text-ink-muted">
              #
              <input
                type="text"
                aria-label="Name of the new tag"
                placeholder="tag-name"
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                className="w-full min-w-0 bg-transparent text-ink outline-none"
                autoFocus
              />
            </label>
            <ColorDots value={selectedTagColor} onChange={setSelectedTagColor} />
            <div className="flex items-center gap-1 ml-auto">
              <GlassButton type="submit" size="sm" disabled={!cleanTagName(newTagName)}>
                Add
              </GlassButton>
              <button
                type="button"
                onClick={closeForm}
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
                title="Cancel"
                aria-label="Cancel"
              >
                <CloseIcon size={18} />
              </button>
            </div>
          </form>
        )}
      </div>

      <ManageTagsModal
        isOpen={isManageModalOpen}
        onClose={() => setIsManageModalOpen(false)}
      />
    </>
  )
}

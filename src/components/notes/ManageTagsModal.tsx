import React, { useMemo, useState } from 'react'
import { Edit2 } from 'lucide-react'
import { PlusIcon, TagIcon, TrashIcon } from '../icons'
import { cleanTagName, isTagNameFree, useNoteStore } from '../../stores/noteStore'
import { GlassButton } from '../glass/GlassButton'
import { GlassModal } from '../glass/GlassModal'
import { ColorDots } from '../common/ColorDots'
import { CountBadge } from '../common/CountBadge'
import { DeleteTagDialog } from './DeleteTagDialog'
import { DEFAULT_TAG_COLOR } from '../../lib/colors'
import { getSortedTags, getTagCounts } from '../../lib/noteQueries'
import type { Tag } from '../../lib/database.types'
import { orUntitled } from '../../lib/utils'

export interface ManageTagsModalProps {
  isOpen: boolean
  onClose: () => void
  /** Only makes a new tag, instead of listing all of them */
  isNew?: boolean
}

interface TagFormProps {
  tag?: Tag
  /** `before` is the tag as it was when the form opened. The other person may change it in the meantime. */
  onSave: (name: string, color: string, before?: Tag) => void
  onCancel: () => void
}

const TagForm: React.FC<TagFormProps> = ({ tag, onSave, onCancel }) => {
  const [before] = useState(tag)
  const [name, setName] = useState(tag?.name ?? '')
  const [color, setColor] = useState(tag?.color || DEFAULT_TAG_COLOR)

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (cleanTagName(name) && isTagNameFree(name, tag?.id)) onSave(cleanTagName(name), color, before)
      }}
      className="p-3.5 rounded-2xl bg-surface border border-lavender-accent/40 flex flex-col gap-3"
    >
      <label className="flex items-center gap-2 text-sm font-semibold text-lavender-accent">
        #
        <input
          type="text"
          aria-label={tag ? 'Tag name' : 'Name of the new tag'}
          placeholder="tag-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="flex-1 min-w-0 bg-transparent text-ink outline-none"
          autoFocus
        />
      </label>

      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3 pt-3 border-t border-glass-border-subtle">
        <ColorDots value={color} onChange={setColor} />
        <div className="flex items-center gap-2 ml-auto">
          <GlassButton type="button" variant="secondary" size="sm" onClick={onCancel}>
            Cancel
          </GlassButton>
          <GlassButton type="submit" size="sm" disabled={!cleanTagName(name)}>
            Save
          </GlassButton>
        </div>
      </div>
    </form>
  )
}

/** Made anew each time the window opens, so nothing that was typed and cancelled is left in it. */
const TagList: React.FC<{ onDelete: (tag: Tag) => void }> = ({ onDelete }) => {
  const tags = useNoteStore((s) => getSortedTags(s.tags))
  const notes = useNoteStore((s) => s.notes)
  const noteTags = useNoteStore((s) => s.noteTags)
  const createTag = useNoteStore((s) => s.createTag)
  const updateTag = useNoteStore((s) => s.updateTag)

  const [isCreating, setIsCreating] = useState(false)
  const [editingTagId, setEditingTagId] = useState<string | null>(null)
  const tagCounts = useMemo(() => getTagCounts(notes, noteTags), [notes, noteTags])

  return (
    <div className="flex flex-col gap-2">
      {isCreating ? (
        <TagForm
          onSave={(name, color) => {
            createTag(name, color)
            setIsCreating(false)
          }}
          onCancel={() => setIsCreating(false)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setIsCreating(true)}
          className="h-11 flex items-center justify-center gap-1.5 rounded-2xl border border-dashed border-lavender-accent/40 text-lavender-accent hover:bg-lavender-accent/10 text-xs font-bold transition-colors cursor-pointer"
        >
          <PlusIcon size={16} />
          <span>New Tag</span>
        </button>
      )}

      {tags.length === 0 && (
        <p className="py-6 text-center text-xs text-ink-muted">No tags yet. With tags you find notes of the same topic.</p>
      )}

      {tags.map((tag) => {
        const count = tagCounts.get(tag.id) ?? 0

        if (editingTagId === tag.id) {
          return (
            <TagForm
              key={tag.id}
              tag={tag}
              onSave={(name, color, before) => {
                const changes = { ...(name !== before?.name && { name }), ...(color !== before?.color && { color }) }
                if (Object.keys(changes).length > 0) void updateTag(tag.id, changes)
                setEditingTagId(null)
              }}
              onCancel={() => setEditingTagId(null)}
            />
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
                style={{ backgroundColor: tag.color || DEFAULT_TAG_COLOR }}
              />
              <span className="text-sm font-semibold text-ink truncate">#{orUntitled(tag.name)}</span>
              <CountBadge>
                {count} {count === 1 ? 'note' : 'notes'}
              </CountBadge>
            </div>

            <div className="flex items-center flex-shrink-0">
              <button
                type="button"
                onClick={() => setEditingTagId(tag.id)}
                className="p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
                title="Edit Tag"
                aria-label={`Edit tag ${orUntitled(tag.name)}`}
              >
                <Edit2 size={17} />
              </button>
              <button
                type="button"
                onClick={() => onDelete(tag)}
                className="p-2 rounded-lg text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                title="Delete Tag"
                aria-label={`Delete tag ${orUntitled(tag.name)}`}
              >
                <TrashIcon size={17} />
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export const ManageTagsModal: React.FC<ManageTagsModalProps> = ({ isOpen, onClose, isNew = false }) => {
  const createTag = useNoteStore((s) => s.createTag)
  const [tagToDelete, setTagToDelete] = useState<Tag | null>(null)

  return (
    <>
      <GlassModal isOpen={isOpen} onClose={onClose} title={isNew ? 'New Tag' : 'Tags'} icon={<TagIcon size={18} />}>
        {isNew ? (
          <TagForm
            onSave={(name, color) => {
              createTag(name, color)
              onClose()
            }}
            onCancel={onClose}
          />
        ) : (
          <TagList onDelete={setTagToDelete} />
        )}
      </GlassModal>
      <DeleteTagDialog tag={tagToDelete} onClose={() => setTagToDelete(null)} />
    </>
  )
}

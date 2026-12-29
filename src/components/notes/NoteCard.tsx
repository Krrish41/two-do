import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { PinIcon, TrashIcon, RestoreIcon } from '../icons'
import type { Note, Tag } from '../../lib/database.types'
import { useNoteStore, NOTE_COLOR_PRESETS } from '../../stores/noteStore'
import { useAuthStore } from '../../stores/authStore'
import { useThemeStore } from '../../stores/themeStore'
import { GlassConfirmDialog } from '../glass/GlassConfirmDialog'
import { CoupleAvatar } from '../common/CoupleAvatar'
import { FolderIconRenderer } from '../common/FolderIconRenderer'
import { formatDate } from '../../lib/dates'
import { getTagsByNote } from '../../lib/noteQueries'
import { getNoteText } from '../../lib/noteText'
import { cn } from '../../lib/utils'

// Long enough for every card size. The full text of a long note would only slow down the layout.
const PREVIEW_LENGTH = 400
const NO_TAGS: Tag[] = []

export interface NoteCardProps {
  note: Note
  isRecycleBin?: boolean
  viewMode?: 'grid' | 'list'
}

export const NoteCard: React.FC<NoteCardProps> = React.memo(({ note, isRecycleBin = false, viewMode = 'grid' }) => {
  const setSelectedNoteId = useNoteStore((s) => s.setSelectedNoteId)
  const togglePin = useNoteStore((s) => s.togglePin)
  const softDeleteNote = useNoteStore((s) => s.softDeleteNote)
  const restoreNote = useNoteStore((s) => s.restoreNote)
  const deleteForeverNote = useNoteStore((s) => s.deleteForeverNote)
  const folder = useNoteStore((s) => s.folders.find((f) => f.id === note.folder_id))
  const attachedTags = useNoteStore((s) => getTagsByNote(s.tags, s.noteTags).get(note.id) ?? NO_TAGS)
  const creatorUser = useAuthStore((s) => s.allUsers.find((u) => u.id === note.created_by))
  const isDark = useThemeStore((s) => s.isDark)

  const [isDeleteForeverOpen, setIsDeleteForeverOpen] = useState(false)

  const isList = viewMode === 'list'
  const title = note.title || 'Untitled'
  const textPreview = getNoteText(note.content).slice(0, PREVIEW_LENGTH)

  const preset =
    NOTE_COLOR_PRESETS.find((p) => p.hex.toLowerCase() === note.color?.toLowerCase()) ||
    NOTE_COLOR_PRESETS[0]
  const isClear = preset.id === 'clear' || note.color?.startsWith('rgba') || !note.color || note.color === '#FAF8F5'
  const bgColor = isDark
    ? isClear
      ? 'rgba(255, 255, 255, 0.05)'
      : preset.darkBg
    : isClear
    ? 'rgba(255, 255, 255, 0.65)'
    : note.color || '#F4F2EF'
  const borderColor = isDark
    ? isClear
      ? 'rgba(255, 255, 255, 0.12)'
      : preset.darkBorder
    : isClear
    ? 'rgba(255, 255, 255, 0.85)'
    : undefined

  const cardProps = {
    // The title is a button for keyboard users. Its click arrives here too.
    onClick: isRecycleBin ? undefined : () => setSelectedNoteId(note.id),
    style: { backgroundColor: bgColor, borderColor },
    transition: { type: 'spring', stiffness: 300, damping: 24 } as const,
  }
  const cardClass = cn(
    'group relative border border-glass-border select-none transition-shadow',
    !isRecycleBin && 'cursor-pointer'
  )

  const titleText = isRecycleBin ? (
    title
  ) : (
    <button type="button" className="block w-full truncate text-left rounded-md">
      {title}
    </button>
  )

  const snippet = textPreview || <span className="italic opacity-60">Empty note...</span>

  const folderBadge = folder && (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-surface border border-glass-border flex-shrink-0">
      <FolderIconRenderer icon={folder.icon} size={12} className="flex-shrink-0" />
      <span>{folder.name}</span>
    </span>
  )

  const tagBadges = attachedTags.slice(0, 2).map((tag) => (
    <span
      key={tag.id}
      className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface text-ink-muted border border-glass-border"
    >
      #{tag.name}
    </span>
  ))

  const binActions = isRecycleBin && (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => restoreNote(note.id)}
        className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25"
        title="Restore note"
        aria-label={`Restore ${title}`}
      >
        <RestoreIcon size={18} />
      </button>
      <button
        type="button"
        onClick={() => setIsDeleteForeverOpen(true)}
        className="p-2 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/25"
        title="Delete forever"
        aria-label={`Delete ${title} forever`}
      >
        <TrashIcon size={18} />
      </button>
    </div>
  )

  const deleteDialog = isRecycleBin && (
    <GlassConfirmDialog
      isOpen={isDeleteForeverOpen}
      title="Delete Forever?"
      description="Are you sure you want to permanently delete this note? This action cannot be undone."
      confirmText="Delete Forever"
      variant="danger"
      onConfirm={() => {
        setIsDeleteForeverOpen(false)
        void deleteForeverNote(note.id)
      }}
      onCancel={() => setIsDeleteForeverOpen(false)}
    />
  )

  if (isList) {
    return (
      <>
        <motion.div
          {...cardProps}
          whileHover={{ scale: 1.01, y: -1 }}
          whileTap={{ scale: 0.99 }}
          className={cn(
            cardClass,
            'flex items-center justify-between p-3.5 sm:p-4 rounded-2xl shadow-sm hover:shadow-md gap-4'
          )}
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {note.is_pinned && (
              <PinIcon size={16} className="fill-current text-lavender-accent flex-shrink-0" />
            )}

            <div className="flex flex-col min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h4 className="font-bold text-sm text-ink truncate tracking-tight">{titleText}</h4>
                {folderBadge}
              </div>
              <p className="text-xs text-ink-muted truncate mt-0.5 font-normal">{snippet}</p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-shrink-0">
            {/* Read-Only Creator Mascot Attribution */}
            {creatorUser && (
              <span className="hidden lg:inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink bg-surface px-2.5 py-0.5 rounded-full border border-glass-border">
                <CoupleAvatar userId={creatorUser.id} displayName={creatorUser.display_name} size={16} />
                <span>Added by {creatorUser.display_name}</span>
              </span>
            )}

            <div className="hidden sm:flex items-center gap-1">{tagBadges}</div>

            <span className="text-[11px] text-ink-subtle font-medium">
              {formatDate(note.updated_at || note.created_at)}
            </span>

            {binActions}
            {!isRecycleBin && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  void softDeleteNote(note.id)
                }}
                className="reveal-on-hover p-1.5 -my-1.5 text-ink-muted hover:text-rose-500"
                title="Move to Recycle Bin"
                aria-label={`Move ${title} to the Recycle Bin`}
              >
                <TrashIcon size={18} />
              </button>
            )}
          </div>
        </motion.div>
        {deleteDialog}
      </>
    )
  }

  return (
    <>
      <motion.div
        {...cardProps}
        whileHover={{ scale: 1.02, y: -2 }}
        whileTap={{ scale: 0.98 }}
        className={cn(
          cardClass,
          'flex flex-col justify-between p-5 rounded-3xl shadow-glass hover:shadow-xl min-h-[170px]'
        )}
      >
        <div>
          {/* Header: Title & Pin */}
          <div className="flex items-start justify-between gap-2 mb-2.5">
            <h4 className="font-bold text-base text-ink truncate flex-1 tracking-tight">{titleText}</h4>

            {!isRecycleBin && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  void togglePin(note.id)
                }}
                className={cn(
                  'p-1.5 rounded-full',
                  note.is_pinned
                    ? 'bg-ink/10 text-lavender-accent scale-110'
                    : 'reveal-on-hover text-ink-muted hover:text-ink hover:bg-surface'
                )}
                title={note.is_pinned ? 'Unpin note' : 'Pin note'}
                aria-label={`Pin ${title}`}
                aria-pressed={note.is_pinned}
              >
                <PinIcon size={18} className={cn(note.is_pinned && 'fill-current')} />
              </button>
            )}
          </div>

          {/* Content Snippet */}
          <p className="text-xs sm:text-sm text-ink-muted line-clamp-4 leading-relaxed whitespace-pre-wrap font-normal">
            {snippet}
          </p>
        </div>

        {/* Footer: Tags, Folder, Creator, Date */}
        <div className="mt-4 pt-3 border-t border-glass-border-subtle flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {folderBadge}

            {creatorUser && (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-ink bg-surface px-2 py-0.5 rounded-full border border-glass-border">
                <CoupleAvatar userId={creatorUser.id} displayName={creatorUser.display_name} size={14} />
                <span>Added by {creatorUser.display_name}</span>
              </span>
            )}

            {tagBadges}
          </div>

          <div className="flex items-center gap-2 text-[10px] text-ink-subtle ml-auto font-medium">
            <span>{formatDate(note.updated_at || note.created_at)}</span>
            {binActions}
          </div>
        </div>
      </motion.div>
      {deleteDialog}
    </>
  )
})
NoteCard.displayName = 'NoteCard'

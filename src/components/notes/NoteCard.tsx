import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { PinIcon, TrashIcon, RestoreIcon } from '../icons'
import type { Note, Tag } from '../../lib/database.types'
import { useNoteStore, NOTE_COLOR_PRESETS } from '../../stores/noteStore'
import { useAuthStore } from '../../stores/authStore'
import { useThemeStore } from '../../stores/themeStore'
import { GlassConfirmDialog } from '../glass/GlassConfirmDialog'
import { CreatorLabel } from '../common/CreatorLabel'
import { FolderIconRenderer } from '../common/FolderIconRenderer'
import { formatDate } from '../../lib/dates'
import { getTagsByNote } from '../../lib/noteQueries'
import { getNoteText } from '../../lib/noteText'
import { cn } from '../../lib/utils'

// Long enough for every card size. The full text of a long note would only slow down the layout.
const PREVIEW_LENGTH = 400
const NO_TAGS: Tag[] = []

const BADGE =
  'inline-flex items-center gap-1 h-5 px-2 rounded-full text-[11px] font-medium bg-ink/[0.06] text-ink-muted max-w-[120px] min-w-0'
const ICON_BUTTON = 'p-2 rounded-xl transition-colors cursor-pointer'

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
    : undefined

  // The title is a button for keyboard users. Its click arrives at the card, too.
  const open = isRecycleBin ? undefined : () => setSelectedNoteId(note.id)
  const cardStyle = { backgroundColor: bgColor, borderColor }

  const titleText = isRecycleBin ? (
    title
  ) : (
    <button type="button" className="block w-full truncate text-left rounded-md">
      {title}
    </button>
  )

  const snippet = textPreview || <span className="italic opacity-60">Empty note</span>

  const hasBadges = Boolean(folder) || attachedTags.length > 0
  // A row has less room beside the title than a card has below the text
  const shownTags = attachedTags.slice(0, viewMode === 'list' && folder ? 1 : 2)
  const badges = (
    <>
      {folder && (
        <span className={BADGE}>
          <FolderIconRenderer icon={folder.icon} size={12} className="flex-shrink-0" />
          <span className="truncate">{folder.name}</span>
        </span>
      )}
      {shownTags.map((tag) => (
        <span key={tag.id} className={BADGE}>
          <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: tag.color || '#8B5CF6' }} />
          <span className="truncate">#{tag.name}</span>
        </span>
      ))}
      {attachedTags.length > shownTags.length && (
        <span className={cn(BADGE, 'flex-shrink-0')}>+{attachedTags.length - shownTags.length}</span>
      )}
    </>
  )

  const deleteButton = (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        void softDeleteNote(note.id)
      }}
      className={cn(ICON_BUTTON, 'text-ink-muted hover:text-rose-500 hover:bg-rose-500/10')}
      title="Move to Recycle Bin"
      aria-label={`Move ${title} to the Recycle Bin`}
    >
      <TrashIcon size={18} />
    </button>
  )

  const pinButton = (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        void togglePin(note.id)
      }}
      className={cn(ICON_BUTTON, 'hover:bg-ink/10', note.is_pinned ? 'text-lavender-accent' : 'text-ink-muted hover:text-ink')}
      title={note.is_pinned ? 'Unpin note' : 'Pin note'}
      aria-label={`Pin ${title}`}
      aria-pressed={note.is_pinned}
    >
      <PinIcon size={18} className={cn(note.is_pinned && 'fill-current')} />
    </button>
  )

  if (viewMode === 'list' && !isRecycleBin) {
    return (
      <div
        onClick={open}
        style={cardStyle}
        className="group relative flex items-center gap-3.5 min-h-[72px] py-3 pl-3 pr-4 rounded-2xl border border-glass-border shadow-sm hover:shadow-md hover:brightness-[0.98] dark:hover:brightness-125 transition-[filter,box-shadow] duration-150 cursor-pointer select-none"
      >
        <span
          aria-hidden="true"
          className="self-stretch w-1 rounded-full flex-shrink-0"
          style={{ backgroundColor: isClear ? 'var(--color-glass-border)' : preset.swatchDark }}
        />

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            {note.is_pinned && <PinIcon size={14} className="fill-current text-lavender-accent flex-shrink-0" />}
            {/* The title comes first: folder and tags share what it leaves over */}
            <h4
              className={cn(
                'flex-shrink-0 max-w-full font-bold text-[15px] leading-6 text-ink tracking-tight',
                note.is_pinned && 'max-w-[calc(100%-22px)]',
                hasBadges && 'sm:max-w-[55%]'
              )}
            >
              {titleText}
            </h4>
            {hasBadges && <span className="hidden sm:flex items-center gap-1.5 min-w-0">{badges}</span>}
          </div>
          <p className="text-[13px] leading-5 text-ink-muted truncate">{snippet}</p>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <div className="swap-details flex flex-col items-end gap-0.5">
            <span className="text-xs leading-5 font-semibold text-ink-muted tabular-nums">{formatDate(note.updated_at)}</span>
            {creatorUser && <CreatorLabel user={creatorUser} className="leading-5" />}
          </div>
          <div className="swap-actions right-2.5 flex items-center">
            {pinButton}
            {deleteButton}
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
      <motion.div
        onClick={open}
        style={cardStyle}
        whileHover={isRecycleBin ? undefined : { y: -2 }}
        whileTap={isRecycleBin ? undefined : { scale: 0.99 }}
        transition={{ type: 'spring', stiffness: 300, damping: 24 }}
        className={cn(
          'group relative min-w-0 flex flex-col justify-between p-5 min-h-[170px] rounded-3xl border border-glass-border shadow-glassSubtle hover:shadow-glass transition-shadow select-none',
          !isRecycleBin && 'cursor-pointer'
        )}
      >
        <div>
          <div className="flex items-center justify-between gap-2 h-8 mb-1.5">
            <h4 className="min-w-0 flex-1 truncate font-bold text-base text-ink tracking-tight">{titleText}</h4>
            {!isRecycleBin && (
              <div className="flex items-center flex-shrink-0 -mr-2">
                {/* Not on touch screens, where it would always be there and is easily hit by mistake */}
                <span className="hidden [@media(hover:hover)]:block reveal-on-hover">{deleteButton}</span>
                <span className={cn(!note.is_pinned && 'reveal-on-hover')}>{pinButton}</span>
              </div>
            )}
          </div>

          <p className="text-[13px] sm:text-sm text-ink-muted line-clamp-4 leading-relaxed whitespace-pre-wrap break-words">
            {snippet}
          </p>
        </div>

        <div className="mt-4 pt-3 border-t border-ink/10 flex flex-col gap-2.5">
          {hasBadges && <div className="flex flex-wrap items-center gap-1.5">{badges}</div>}
          <div className="flex items-center justify-between gap-2 min-h-[20px]">
            {creatorUser ? <CreatorLabel user={creatorUser} /> : <span />}
            <div className="flex items-center gap-2 flex-shrink-0">
              <span className="text-[11px] font-medium text-ink-muted tabular-nums">
                {isRecycleBin ? `Deleted ${formatDate(note.deleted_at)}` : formatDate(note.updated_at)}
              </span>
              {isRecycleBin && (
                <>
                  <button
                    type="button"
                    onClick={() => restoreNote(note.id)}
                    className={cn(ICON_BUTTON, 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25')}
                    title="Restore note"
                    aria-label={`Restore ${title}`}
                  >
                    <RestoreIcon size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsDeleteForeverOpen(true)}
                    className={cn(ICON_BUTTON, 'bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/25')}
                    title="Delete forever"
                    aria-label={`Delete ${title} forever`}
                  >
                    <TrashIcon size={18} />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </motion.div>

      {isRecycleBin && (
        <GlassConfirmDialog
          isOpen={isDeleteForeverOpen}
          title="Delete Note Forever?"
          description="The note is deleted for good. This cannot be undone."
          confirmText="Delete Forever"
          variant="danger"
          onConfirm={() => {
            setIsDeleteForeverOpen(false)
            void deleteForeverNote(note.id)
          }}
          onCancel={() => setIsDeleteForeverOpen(false)}
        />
      )}
    </>
  )
})
NoteCard.displayName = 'NoteCard'

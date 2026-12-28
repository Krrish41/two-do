import React, { useEffect, useRef, useState } from 'react'
import { createDocument, useEditor, EditorContent, type Content } from '@tiptap/react'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import StarterKit from '@tiptap/starter-kit'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Highlight from '@tiptap/extension-highlight'
import Placeholder from '@tiptap/extension-placeholder'
import { AnimatePresence, motion, useIsPresent } from 'framer-motion'
import { PinIcon, TrashIcon, FolderIcon, PlusIcon } from '../icons'
import { GlassDropdown } from '../glass/GlassDropdown'
import { GlassConfirmDialog } from '../glass/GlassConfirmDialog'
import { ColorSwatchPicker } from './ColorSwatchPicker'
import { EditorToolbar } from './EditorToolbar'
import { TagPicker } from './TagPicker'
import { AutoGrowTextarea } from '../common/AutoGrowTextarea'
import { CoupleAvatar } from '../common/CoupleAvatar'
import { FolderIconRenderer } from '../common/FolderIconRenderer'
import { CreateFolderModal } from '../common/CreateFolderModal'
import { useAutosave, useAutosavedText } from '../../hooks/useAutosave'
import { useDialog } from '../../hooks/useOverlay'
import { useNoteStore, NOTE_COLOR_PRESETS } from '../../stores/noteStore'
import { useAuthStore } from '../../stores/authStore'
import { useThemeStore } from '../../stores/themeStore'
import { buildSyncTransaction } from '../../lib/editorSync'
import { getCustomFolders } from '../../lib/taskQueries'
import { cn } from '../../lib/utils'
import type { Note } from '../../lib/database.types'

const SAVE_DELAY_MS = 400

const EXTENSIONS = [
  StarterKit.configure({
    bulletList: { keepMarks: true, keepAttributes: false },
    orderedList: { keepMarks: true, keepAttributes: false },
  }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Highlight.configure({ multicolor: true }),
  Placeholder.configure({
    placeholder: 'Write thoughts, meeting notes, lists, or plans (use #tags)...',
  }),
]

const EDITOR_PROPS = {
  attributes: {
    'aria-label': 'Note text',
    class: 'prose prose-sm sm:prose-base focus:outline-none min-h-[300px] text-ink font-normal leading-relaxed',
  },
}

interface NoteEditorModalContentProps {
  note: Note
  onClose: () => void
}

const NoteEditorModalContent: React.FC<NoteEditorModalContentProps> = ({ note, onClose }) => {
  const updateNote = useNoteStore((s) => s.updateNote)
  const softDeleteNote = useNoteStore((s) => s.softDeleteNote)
  const togglePin = useNoteStore((s) => s.togglePin)
  const extractAndSyncTags = useNoteStore((s) => s.extractAndSyncTags)
  const folders = useNoteStore((s) => s.folders)
  const creatorUser = useAuthStore((s) => s.allUsers.find((u) => u.id === note.created_by))
  const isDark = useThemeStore((s) => s.isDark)

  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false)
  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false)

  const title = useAutosavedText(note.title, (text) => updateNote(note.id, { title: text }), SAVE_DELAY_MS)
  // Documents are immutable, so the conversion to JSON can wait until something is really saved
  const body = useAutosave<ProseMirrorNode>((doc) => updateNote(note.id, { content: doc.toJSON() }), SAVE_DELAY_MS)
  const isSaving = title.isSaving || body.isSaving
  const hasEdited = useRef(false)

  const editor = useEditor({
    extensions: EXTENSIONS,
    content: note.content as Content,
    editorProps: EDITOR_PROPS,
    shouldRerenderOnTransaction: false,
    onUpdate: ({ editor: ed }) => {
      hasEdited.current = true
      body.queue(ed.state.doc)
    },
  })

  // Show what the other person changes in this note, unless something typed here is not saved yet
  const { hasUnsaved } = body
  useEffect(() => {
    if (!editor || hasUnsaved()) return
    const change = buildSyncTransaction(editor.state, createDocument(note.content as Content, editor.schema))
    if (change) editor.view.dispatch(change)
  }, [editor, note.content, hasUnsaved])

  const handleClose = () => {
    void title.flush()
    void body.flush()
    // Tags are read when the note is closed. While typing, "#travel" would also create "#tr".
    if (hasEdited.current && editor) {
      hasEdited.current = false
      void extractAndSyncTags(note.id, `${title.text} ${editor.getText()}`)
    }
    onClose()
  }
  const isPresent = useIsPresent()
  const panelRef = useDialog(isPresent, handleClose)

  const color = note.color || '#FAF8F5'
  const preset =
    NOTE_COLOR_PRESETS.find((p) => p.hex.toLowerCase() === color.toLowerCase()) || NOTE_COLOR_PRESETS[0]
  const isClear = preset.id === 'clear' || color.startsWith('rgba') || color === '#FAF8F5'

  const bgColor = isDark
    ? isClear
      ? 'rgba(22, 16, 36, 0.80)'
      : preset.darkBg
    : isClear
    ? 'rgba(255, 255, 255, 0.68)'
    : color
  const borderColor = isDark
    ? isClear
      ? 'rgba(255, 255, 255, 0.16)'
      : preset.darkBorder
    : isClear
    ? 'rgba(255, 255, 255, 0.90)'
    : 'rgba(0, 0, 0, 0.12)'
  const modalShadow = isDark
    ? '0 24px 72px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.2)'
    : isClear
    ? '0 24px 60px rgba(104,60,184,0.18), 0 4px 20px rgba(0,0,0,0.06), inset 0 1.5px 1.5px rgba(255,255,255,0.95)'
    : '0 24px 60px rgba(104,60,184,0.15), 0 4px 20px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.9)'

  const folderDropdownOptions = [
    { value: '', label: 'No Folder', icon: <FolderIcon size={14} className="text-ink-muted" /> },
    ...getCustomFolders(folders).map((f) => ({
      value: f.id,
      label: f.name,
      icon: <FolderIconRenderer icon={f.icon} size={14} className="flex-shrink-0" />,
    })),
  ]

  return (
    <>
      <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-6 overflow-hidden">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 bg-ink/40 backdrop-blur-md"
          onClick={handleClose}
        />

        {/* Modal Container: Fullscreen on mobile, centered card on desktop */}
        <motion.div
          ref={panelRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={title.text || 'Untitled note'}
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 350, damping: 28 }}
          className="relative w-full h-[100dvh] sm:h-[88vh] sm:max-h-[850px] sm:max-w-3xl rounded-none sm:rounded-[32px] flex flex-col overflow-hidden z-10 border-0 sm:border backdrop-blur-2xl transition-colors duration-200 shadow-none sm:[box-shadow:var(--modal-shadow)] outline-none"
          style={
            {
              backgroundColor: bgColor,
              borderColor,
              '--modal-shadow': modalShadow,
            } as React.CSSProperties
          }
        >
          {/* HEADER TOOLBAR (Safe area top padding to clear Dynamic Island / notch) */}
          <div
            style={{
              paddingTop: 'max(env(safe-area-inset-top, 0px), 12px)',
            }}
            className="relative z-30 flex-shrink-0 px-4 sm:px-6 pb-2.5 sm:py-3.5 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2 sm:gap-3 bg-black/[0.02] dark:bg-white/[0.03] backdrop-blur-md"
          >
            {/* Left Controls: Done, Folder, Save Status */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={handleClose}
                className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-surface/90 text-ink hover:bg-surface-elevated transition-all border border-glass-border shadow-xs cursor-pointer flex-shrink-0"
              >
                Done
              </button>

              <div className="w-36 sm:w-44 min-w-0">
                <GlassDropdown
                  options={folderDropdownOptions}
                  value={note.folder_id || ''}
                  onChange={(folderId) => updateNote(note.id, { folder_id: folderId || null })}
                  placeholder="Folder"
                  actionItem={{
                    label: 'New Folder',
                    icon: <PlusIcon size={14} />,
                    onClick: () => setIsFolderModalOpen(true),
                  }}
                />
              </div>

              {/* Only shown while something is being saved */}
              <AnimatePresence>
                {isSaving && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.85 }}
                    transition={{ duration: 0.15 }}
                    className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-[10px] font-semibold text-amber-500 flex-shrink-0"
                    title="Saving changes..."
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                    <span>Saving...</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Right Controls: Creator Tag, Pin, Delete */}
            <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
              {creatorUser && (
                <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-elevated/60 dark:bg-white/[0.06] border border-glass-border text-xs text-ink-muted">
                  <CoupleAvatar userId={creatorUser.id} displayName={creatorUser.display_name} size={14} />
                  <span className="font-semibold text-[11px]">Added by {creatorUser.display_name}</span>
                </div>
              )}

              {/* Pin Toggle */}
              <button
                type="button"
                onClick={() => togglePin(note.id)}
                aria-pressed={note.is_pinned}
                aria-label="Pin note"
                className={cn(
                  'p-1.5 sm:p-2 rounded-xl transition-all cursor-pointer',
                  note.is_pinned
                    ? 'bg-lavender-accent text-white shadow-xs'
                    : 'text-ink-muted hover:text-ink hover:bg-surface-elevated'
                )}
                title={note.is_pinned ? 'Unpin Note' : 'Pin Note'}
              >
                <PinIcon size={16} />
              </button>

              {/* Move to Recycle Bin */}
              <button
                type="button"
                onClick={() => setIsDeleteConfirmOpen(true)}
                className="p-1.5 sm:p-2 rounded-xl text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 transition-all cursor-pointer"
                title="Move to Recycle Bin"
                aria-label="Move to Recycle Bin"
              >
                <TrashIcon size={16} />
              </button>
            </div>
          </div>

          {/* SCROLLABLE EDITOR CONTENT (Unified Apple Notes single canvas) */}
          <div className="flex-1 overflow-y-auto px-5 sm:px-12 py-5 sm:py-8 flex flex-col gap-4 sm:gap-5">
            <AutoGrowTextarea
              aria-label="Note title"
              value={title.text}
              onChange={(e) => {
                hasEdited.current = true
                title.change(e.target.value)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  editor?.commands.focus('start')
                }
              }}
              placeholder="Note Title..."
              className="flex-shrink-0 font-extrabold text-2xl sm:text-3xl tracking-tight placeholder:text-ink-muted/40 leading-snug"
            />

            {/* Customization Bar: Color Swatches & Tags inside document flow */}
            <div className="flex flex-wrap items-center justify-between gap-3 py-1">
              <div className="flex items-center gap-2">
                <ColorSwatchPicker
                  selectedColor={color}
                  onSelectColor={(hex) => updateNote(note.id, { color: hex })}
                />
              </div>

              <div className="flex items-center gap-2">
                <TagPicker noteId={note.id} />
              </div>
            </div>

            {/* Tiptap Rich Text Content Canvas */}
            <div className="flex-1 min-h-[350px] cursor-text pb-28 pt-1" onClick={() => editor?.commands.focus()}>
              <EditorContent editor={editor} />
            </div>
          </div>

          {/* DOCKED FLOATING FORMATTING TOOLBAR (Unified Apple Notes Accessory Bar - Zero Cutoff) */}
          <div
            style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 10px)' }}
            className="flex-shrink-0 px-2 py-2 sm:py-2.5 bg-black/[0.03] dark:bg-white/[0.03] backdrop-blur-xl border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center"
          >
            <EditorToolbar editor={editor} />
          </div>
        </motion.div>
      </div>

      {/* Modern Glass Confirm Dialog for Note Deletion */}
      <GlassConfirmDialog
        isOpen={isDeleteConfirmOpen}
        title="Move Note to Bin?"
        description="Are you sure you want to move this note to the Recycle Bin? You can restore it anytime."
        confirmText="Move to Bin"
        variant="danger"
        onConfirm={() => {
          setIsDeleteConfirmOpen(false)
          void softDeleteNote(note.id)
        }}
        onCancel={() => setIsDeleteConfirmOpen(false)}
      />

      <CreateFolderModal
        isOpen={isFolderModalOpen}
        onClose={() => setIsFolderModalOpen(false)}
        onCreated={(folderId) => updateNote(note.id, { folder_id: folderId })}
      />
    </>
  )
}

export const NoteEditor: React.FC = () => {
  const setSelectedNoteId = useNoteStore((s) => s.setSelectedNoteId)
  const selectedNoteId = useNoteStore((s) => s.selectedNoteId)
  const note = useNoteStore((s) => s.notes.find((n) => n.id === s.selectedNoteId && n.deleted_at === null))
  const isGone = selectedNoteId !== null && !note

  // Deleted on the other device while open here
  useEffect(() => {
    if (isGone) setSelectedNoteId(null)
  }, [isGone, setSelectedNoteId])

  return (
    <AnimatePresence>
      {note && <NoteEditorModalContent key={note.id} note={note} onClose={() => setSelectedNoteId(null)} />}
    </AnimatePresence>
  )
}

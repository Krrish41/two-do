import React, { useId, useRef, useState } from 'react'
import { FolderIcon } from '../icons'
import { GlassModal } from '../glass/GlassModal'
import { GlassInput } from '../glass/GlassInput'
import { GlassButton } from '../glass/GlassButton'
import { ColorDots } from './ColorDots'
import { FOLDER_ICON_OPTIONS, FolderIconRenderer, getFolderIcon } from './FolderIconRenderer'
import { getChosenFolderColor, NO_FOLDER_COLOR } from '../../lib/colors'
import { useNoteStore } from '../../stores/noteStore'
import type { Folder } from '../../lib/database.types'
import { cn } from '../../lib/utils'

export interface FolderModalProps {
  isOpen: boolean
  onClose: () => void
  /** The folder to edit. Without it the window makes a new one. */
  folder?: Folder
  onCreated?: (folderId: string) => void
}

/** Made anew each time the window opens, so nothing that was typed and cancelled is left in it. */
const FolderForm: React.FC<Omit<FolderModalProps, 'isOpen'>> = ({ onClose, folder: current, onCreated }) => {
  // As it was when the window opened. The other person may change it in the meantime.
  const [folder] = useState(current)
  const createFolder = useNoteStore((s) => s.createFolder)
  const updateFolder = useNoteStore((s) => s.updateFolder)
  const [name, setName] = useState(folder?.name ?? '')
  const nameId = useId()
  const nameRef = useRef<HTMLInputElement>(null)
  /** Nobody is told that the name is missing before they want to save. */
  const [isChecked, setIsChecked] = useState(false)
  const isNameMissing = !name.trim()
  const currentIcon = getFolderIcon(folder?.icon).id
  const [selectedIcon, setSelectedIcon] = useState(currentIcon)
  const currentColor = getChosenFolderColor(folder?.color)
  // Without a choice the folder has the color of its icon, and changes it together with the icon
  const [chosenColor, setChosenColor] = useState(currentColor)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (isNameMissing) {
      setIsChecked(true)
      nameRef.current?.focus()
      return
    }
    onClose()
    if (!folder) {
      const created = createFolder(name, selectedIcon, chosenColor ?? undefined)
      onCreated?.(created.id)
      return
    }
    // Only what was changed here, so that a change of the other person to the rest stays
    const changes = {
      ...(name.trim() !== folder.name && { name: name.trim() }),
      ...(selectedIcon !== currentIcon && { icon: selectedIcon }),
      ...(chosenColor && chosenColor !== currentColor && { color: chosenColor }),
    }
    if (Object.keys(changes).length > 0) void updateFolder(folder.id, changes)
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      {/* Icon Selection Grid */}
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-bold text-ink-muted">Icon</span>
        <div className="grid grid-cols-6 gap-2 p-2 rounded-2xl bg-surface border border-glass-border">
          {FOLDER_ICON_OPTIONS.map((opt) => {
            const isSelected = selectedIcon === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelectedIcon(opt.id)}
                aria-pressed={isSelected}
                className={cn(
                  'h-10 rounded-xl flex items-center justify-center transition-all',
                  isSelected
                    ? 'bg-lavender-accent/20 ring-2 ring-lavender-accent'
                    : 'hover:bg-surface-elevated text-ink-muted hover:text-ink'
                )}
                title={opt.label}
              >
                <FolderIconRenderer folder={{ icon: opt.id, color: chosenColor ?? NO_FOLDER_COLOR }} size={20} />
              </button>
            )
          })}
        </div>
      </div>

      <div role="group" aria-label="Color" className="flex flex-col gap-1.5">
        <span className="text-xs font-bold text-ink-muted">Color</span>
        <div className="px-3 py-2.5 rounded-2xl bg-surface border border-glass-border">
          <ColorDots value={chosenColor ?? getFolderIcon(selectedIcon).nearest} onChange={setChosenColor} />
        </div>
      </div>

      {/* Folder Name Input */}
      <div className="flex flex-col gap-1">
        <label htmlFor={nameId} className="text-xs font-bold text-ink-muted">
          Name
        </label>
        <GlassInput
          ref={nameRef}
          id={nameId}
          placeholder="e.g. Travel Plans, Work Projects, Home..."
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={isChecked && isNameMissing ? 'Please give the folder a name.' : undefined}
          required
          autoFocus
        />
      </div>

      {/* Actions */}
      <div className="flex items-center justify-end gap-2 pt-1">
        <GlassButton type="button" variant="secondary" size="sm" onClick={onClose}>
          Cancel
        </GlassButton>
        <GlassButton type="submit" size="sm">
          {folder ? 'Save' : 'Create Folder'}
        </GlassButton>
      </div>
    </form>
  )
}

export const FolderModal: React.FC<FolderModalProps> = ({ isOpen, ...form }) => (
  <GlassModal
    isOpen={isOpen}
    onClose={form.onClose}
    title={form.folder ? 'Edit Folder' : 'New Folder'}
    icon={<FolderIcon size={18} />}
    maxWidth="sm"
  >
    <FolderForm {...form} />
  </GlassModal>
)

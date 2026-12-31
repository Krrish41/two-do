import React, { useState } from 'react'
import { FolderIcon } from '../icons'
import { GlassModal } from '../glass/GlassModal'
import { GlassInput } from '../glass/GlassInput'
import { GlassButton } from '../glass/GlassButton'
import { FOLDER_ICON_OPTIONS, getFolderIcon } from './FolderIconRenderer'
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
const FolderForm: React.FC<Omit<FolderModalProps, 'isOpen'>> = ({ onClose, folder, onCreated }) => {
  const createFolder = useNoteStore((s) => s.createFolder)
  const updateFolder = useNoteStore((s) => s.updateFolder)
  const [name, setName] = useState(folder?.name ?? '')
  const currentIcon = getFolderIcon(folder?.icon).id
  const [selectedIcon, setSelectedIcon] = useState(currentIcon)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    onClose()
    if (!folder) {
      const created = createFolder(name, selectedIcon)
      onCreated?.(created.id)
    } else if (name.trim() !== folder.name || selectedIcon !== currentIcon) {
      void updateFolder(folder.id, { name: name.trim(), icon: selectedIcon })
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {/* Icon Selection Grid */}
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-bold text-ink-muted">Icon</span>
        <div className="grid grid-cols-6 gap-2 p-2 rounded-2xl bg-surface border border-glass-border">
          {FOLDER_ICON_OPTIONS.map((opt) => {
            const IconComp = opt.icon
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
                <IconComp size={20} className={cn('flex-shrink-0', opt.color)} />
              </button>
            )
          })}
        </div>
      </div>

      {/* Folder Name Input */}
      <label className="flex flex-col gap-1">
        <span className="text-xs font-bold text-ink-muted">Name</span>
        <GlassInput
          placeholder="e.g. Travel Plans, Work Projects, Home..."
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          autoFocus
        />
      </label>

      {/* Actions */}
      <div className="flex items-center justify-end gap-2 pt-1">
        <GlassButton type="button" variant="secondary" size="sm" onClick={onClose}>
          Cancel
        </GlassButton>
        <GlassButton type="submit" size="sm" disabled={!name.trim()}>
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

import React, { useDeferredValue, useMemo, useState } from 'react'
import {
  NotesIcon,
  PlusIcon,
  SearchIcon,
  GridIcon,
  ListIcon,
  PinIcon,
} from '../components/icons'
import { NoteCard } from '../components/notes/NoteCard'
import { GlassInput } from '../components/glass/GlassInput'
import { GlassButton } from '../components/glass/GlassButton'
import { CreatorFilterTabs } from '../components/common/CreatorFilterTabs'
import { SlidingHighlight } from '../components/common/SlidingHighlight'
import { FolderIconRenderer } from '../components/common/FolderIconRenderer'
import { CreateFolderModal } from '../components/common/CreateFolderModal'
import { TagPillBar } from '../components/notes/TagPillBar'
import { useNoteStore } from '../stores/noteStore'
import { useAuthStore } from '../stores/authStore'
import { getTagsByNote, matchesNoteSearch } from '../lib/noteQueries'
import { getCustomFolders } from '../lib/taskQueries'
import { cn } from '../lib/utils'
import { CollapsingHeader } from '../components/layout/CollapsingHeader'

export const NotesPage: React.FC = () => {
  const notes = useNoteStore((s) => s.notes)
  const folders = useNoteStore((s) => s.folders)
  const tags = useNoteStore((s) => s.tags)
  const noteTags = useNoteStore((s) => s.noteTags)
  const hasLoaded = useNoteStore((s) => s.hasLoaded)
  const selectedTagIds = useNoteStore((s) => s.selectedTagIds)
  const viewMode = useNoteStore((s) => s.viewMode)
  const setViewMode = useNoteStore((s) => s.setViewMode)
  const addNote = useNoteStore((s) => s.addNote)
  const clearTagFilters = useNoteStore((s) => s.clearTagFilters)

  const authorizedUser = useAuthStore((s) => s.authorizedUser)
  const partnerUser = useAuthStore((s) => s.partnerUser)

  const [searchQuery, setSearchQuery] = useState('')
  // Typing stays fluid, the list follows as soon as there is time for it
  const deferredQuery = useDeferredValue(searchQuery)
  const [folderFilter, setSelectedFolderId] = useState<string | null>(null)
  const [creatorFilter, setCreatorFilter] = useState<'all' | 'mine' | 'partner'>('all')
  // The tabs answer at once, the notes follow as soon as they are ready
  const listCreator = useDeferredValue(creatorFilter)

  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false)

  const assignableFolders = getCustomFolders(folders)
  // A deleted folder must not keep hiding every note
  const selectedFolderId = assignableFolders.some((f) => f.id === folderFilter) ? folderFilter : null

  const filteredNotes = useMemo(() => {
    const tagsByNote = getTagsByNote(tags, noteTags)
    return notes.filter((n) => {
      if (n.deleted_at !== null) return false
      if (selectedFolderId && n.folder_id !== selectedFolderId) return false
      if (listCreator === 'mine' && n.created_by !== authorizedUser?.id) return false
      if (listCreator === 'partner' && n.created_by !== partnerUser?.id) return false

      const ownTags = tagsByNote.get(n.id) ?? []
      if (selectedTagIds.length > 0 && !ownTags.some((t) => selectedTagIds.includes(t.id))) return false
      return matchesNoteSearch(n, ownTags, deferredQuery)
    })
  }, [notes, tags, noteTags, deferredQuery, selectedFolderId, selectedTagIds, listCreator, authorizedUser, partnerUser])

  const pinnedNotes = useMemo(() => filteredNotes.filter((n) => n.is_pinned), [filteredNotes])
  const otherNotes = useMemo(() => filteredNotes.filter((n) => !n.is_pinned), [filteredNotes])

  const handleNewNote = () => {
    // Otherwise the note would be gone from the page as soon as it is closed
    setSearchQuery('')
    clearTagFilters()
    if (creatorFilter === 'partner') setCreatorFilter('all')
    void addNote({ folder_id: selectedFolderId })
  }

  const gridClass = cn(
    'grid',
    viewMode === 'grid' ? 'gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3' : 'gap-2.5 grid-cols-1'
  )

  return (
    <div className="flex flex-col max-w-5xl mx-auto pb-32 sm:pb-16">
      {/* Mobile Collapsing Large-Title Header (<768px) */}
      <CollapsingHeader title="Notes" />

      {/* Main Page Content */}
      <div className="flex flex-col gap-2.5 sm:gap-4 px-3.5 sm:px-0 pt-1 sm:pt-0">
        {/* Header & Main Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
          <div className="hidden sm:block">
            <div className="flex items-center gap-2 text-skyblue-accent font-bold text-xs uppercase tracking-wider mb-1">
              <NotesIcon size={16} />
              <span>Shared Workspace</span>
            </div>
            <h1 className="hidden md:block text-xl sm:text-3xl font-extrabold text-ink tracking-tight">Notes</h1>
            <p className="text-xs sm:text-sm text-ink-muted mt-0.5">
              Rich-text documents, meeting notes, recipes, and ideas.
            </p>
          </div>

          {/* Search bar + View Mode Toggle (desktop only) + New Note Button */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="flex-1 sm:w-64">
              <GlassInput
                type="search"
                data-shortcut="search"
                aria-label="Search notes or #tags"
                placeholder="Search notes or #tags..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                icon={<SearchIcon size={15} />}
              />
            </div>

            {/* View Mode Toggle - only visible on md+ (hidden on phone) */}
            <div className="hidden md:flex relative items-center p-1 rounded-[18px] bg-slate-200/75 dark:bg-white/[0.05] border border-black/5 dark:border-white/[0.08] shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-[inset_0_1px_2px_rgba(0,0,0,0.25)] flex-shrink-0">
              <SlidingHighlight index={viewMode === 'grid' ? 0 : 1} count={2} inset="0.25rem" className="rounded-[14px]" />
              {([
                { mode: 'grid', title: 'Grid View', label: 'Grid view', icon: GridIcon },
                { mode: 'list', title: 'List View', label: 'List view', icon: ListIcon },
              ] as const).map(({ mode, title, label, icon: Icon }) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  className={cn(
                    'relative p-2 rounded-[14px] transition-colors focus:outline-none cursor-pointer',
                    viewMode === mode ? 'text-ink' : 'text-ink-muted hover:text-ink'
                  )}
                  title={title}
                  aria-label={label}
                  aria-pressed={viewMode === mode}
                >
                  <Icon size={18} />
                </button>
              ))}
            </div>

            {/* New Note Button */}
            <GlassButton
              variant="primary"
              size="md"
              data-shortcut="new"
              onClick={handleNewNote}
              className="flex items-center gap-1.5 flex-shrink-0 px-3.5 h-[42px]"
            >
              <PlusIcon size={17} />
              <span className="text-xs sm:text-sm font-semibold">New Note</span>
            </GlassButton>
          </div>
        </div>

        {/* Creator Tabs Filter (Full-width) */}
        <CreatorFilterTabs
          value={creatorFilter}
          onChange={setCreatorFilter}
          allLabel="All Notes"
        />

        {/* Unified Folders & Tags Filter Bar */}
        <TagPillBar
          wrap
          prefixChildren={
            <>
              <button
                type="button"
                onClick={() => setSelectedFolderId(null)}
                className={cn(
                  'flex-shrink-0 h-7 px-3 rounded-full text-xs font-semibold transition-all border whitespace-nowrap cursor-pointer flex items-center justify-center',
                  selectedFolderId === null
                    ? 'bg-lavender-accent/25 text-lavender-accent dark:text-[#E4DBF7] border-lavender-accent/40 shadow-xs'
                    : 'bg-surface text-ink-muted hover:text-ink border-glass-border hover:bg-surface-elevated'
                )}
              >
                All Notes
              </button>
              {assignableFolders.map((folder) => {
                const isSelected = selectedFolderId === folder.id
                return (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => setSelectedFolderId(isSelected ? null : folder.id)}
                    className={cn(
                      'flex-shrink-0 h-7 px-3 rounded-full text-xs font-semibold transition-all border flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer',
                      isSelected
                        ? 'bg-lavender-accent/25 text-lavender-accent dark:text-[#E4DBF7] border-lavender-accent/40 shadow-xs'
                        : 'bg-surface text-ink-muted hover:text-ink border-glass-border hover:bg-surface-elevated'
                    )}
                  >
                    <FolderIconRenderer icon={folder.icon} size={13} className="flex-shrink-0" />
                    <span>{folder.name}</span>
                  </button>
                )
              })}

              <button
                type="button"
                onClick={() => setIsFolderModalOpen(true)}
                className="flex-shrink-0 h-7 px-2.5 rounded-full text-xs font-semibold transition-all border border-dashed border-lavender-accent/40 text-lavender-accent hover:bg-lavender-accent/15 flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
                title="Create New Folder"
              >
                <PlusIcon size={12} />
                <span>Folder</span>
              </button>
            </>
          }
        />

      {/* Pinned Notes Section */}
      {pinnedNotes.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-lavender-accent uppercase tracking-wider">
            <PinIcon size={14} className="fill-current" />
            <span>Pinned ({pinnedNotes.length})</span>
          </div>

          <div className={gridClass}>
            {pinnedNotes.map((note) => (
              <NoteCard key={note.id} note={note} viewMode={viewMode} />
            ))}
          </div>
        </div>
      )}

      {/* All Notes Section */}
      <div className="flex flex-col gap-3">
        {pinnedNotes.length > 0 && otherNotes.length > 0 && (
          <div className="flex items-center gap-2 text-xs font-bold text-ink-muted uppercase tracking-wider">
            <NotesIcon size={14} />
            <span>Other Notes ({otherNotes.length})</span>
          </div>
        )}

        {filteredNotes.length === 0 && !hasLoaded ? (
          <div role="status" aria-label="Loading notes" className={gridClass}>
            {[0, 1, 2].map((n) => (
              <div
                key={n}
                className={cn(
                  'rounded-3xl bg-surface/60 border border-glass-border-subtle animate-pulse',
                  viewMode === 'grid' ? 'h-[170px]' : 'h-[70px]'
                )}
              />
            ))}
          </div>
        ) : filteredNotes.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center rounded-3xl bg-surface/50 border border-glass-border">
            <div className="w-12 h-12 rounded-2xl bg-lavender-accent/10 flex items-center justify-center text-lavender-accent mb-3 shadow-xs">
              <NotesIcon size={24} />
            </div>
            <h3 className="text-sm font-bold text-ink">No notes found</h3>
            <p className="text-xs text-ink-muted mt-1 max-w-xs">
              {searchQuery || selectedFolderId || selectedTagIds.length > 0 || creatorFilter !== 'all'
                ? 'Try adjusting your filters or search query.'
                : 'Capture your thoughts, ideas, lists, and stories together.'}
            </p>
          </div>
        ) : (
          <div className={gridClass}>
            {otherNotes.map((note) => (
              <NoteCard key={note.id} note={note} viewMode={viewMode} />
            ))}
          </div>
        )}
      </div>

      {/* New Folder Modal */}
      <CreateFolderModal
        isOpen={isFolderModalOpen}
        onClose={() => setIsFolderModalOpen(false)}
        onCreated={(id) => setSelectedFolderId(id)}
      />
      </div>
    </div>
  )
}

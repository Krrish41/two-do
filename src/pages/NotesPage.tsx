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
import { FolderModal } from '../components/common/FolderModal'
import { LongList } from '../components/common/LongList'
import { TagPillBar } from '../components/notes/TagPillBar'
import { useNoteStore } from '../stores/noteStore'
import { useAuthStore } from '../stores/authStore'
import { getTagsByNote, matchesNoteSearch, sortByLastChange } from '../lib/noteQueries'
import { getCustomFolders } from '../lib/taskQueries'
import type { Note } from '../lib/database.types'
import { cn, orUntitled } from '../lib/utils'
import { EmptyState } from '../components/common/EmptyState'
import { FilterChip } from '../components/common/FilterChip'
import { PageLayout } from '../components/layout/PageLayout'

export const NotesPage: React.FC = () => {
  const notes = useNoteStore((s) => s.notes)
  const folders = useNoteStore((s) => s.folders)
  const tags = useNoteStore((s) => s.tags)
  const noteTags = useNoteStore((s) => s.noteTags)
  const hasLoaded = useNoteStore((s) => s.hasLoaded)
  const folderFilter = useNoteStore((s) => s.selectedFolderId)
  const setSelectedFolderId = useNoteStore((s) => s.setSelectedFolderId)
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
  const [creatorFilter, setCreatorFilter] = useState<'all' | 'mine' | 'partner'>('all')
  // The tabs answer at once, the notes follow as soon as they are ready
  const listCreator = useDeferredValue(creatorFilter)

  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false)

  const assignableFolders = getCustomFolders(folders)
  // A deleted folder must not keep hiding every note
  const selectedFolderId = assignableFolders.some((f) => f.id === folderFilter) ? folderFilter : null

  const filteredNotes = useMemo(() => {
    const tagsByNote = getTagsByNote(tags, noteTags)
    const matching = notes.filter((n) => {
      if (n.deleted_at !== null) return false
      if (selectedFolderId && n.folder_id !== selectedFolderId) return false
      if (listCreator === 'mine' && n.created_by !== authorizedUser?.id) return false
      if (listCreator === 'partner' && n.created_by !== partnerUser?.id) return false

      const ownTags = tagsByNote.get(n.id) ?? []
      if (selectedTagIds.length > 0 && !ownTags.some((t) => selectedTagIds.includes(t.id))) return false
      return matchesNoteSearch(n, ownTags, deferredQuery)
    })
    return sortByLastChange(matching)
  }, [notes, tags, noteTags, deferredQuery, selectedFolderId, selectedTagIds, listCreator, authorizedUser, partnerUser])

  const pinnedNotes = useMemo(() => filteredNotes.filter((n) => n.is_pinned), [filteredNotes])
  const otherNotes = useMemo(() => filteredNotes.filter((n) => !n.is_pinned), [filteredNotes])

  const handleNewNote = (e: React.MouseEvent) => {
    if (e.detail > 1) return // the second half of a double click
    // Otherwise the note would be gone from the page as soon as it is closed
    setSearchQuery('')
    clearTagFilters()
    if (creatorFilter === 'partner') setCreatorFilter('all')
    void addNote({ folder_id: selectedFolderId })
  }

  const gridClass = cn(
    'grid',
    viewMode === 'grid' ? 'gap-4 grid-cols-1 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-3' : 'gap-2.5 grid-cols-1'
  )

  const placeholderClass = viewMode === 'grid' ? 'h-[170px]' : 'h-[72px]'
  const renderNote = (note: Note) => <NoteCard key={note.id} note={note} viewMode={viewMode} />

  const noteCount = filteredNotes.length
  const isLoading = !hasLoaded && notes.length === 0

  return (
    <PageLayout
      title="Notes"
      subtitle={isLoading ? 'Loading...' : `${noteCount} ${noteCount === 1 ? 'note' : 'notes'}`}
      actions={
        <>
          <GlassInput
            type="search"
            data-shortcut="search"
            aria-label="Search notes or #tags"
            placeholder="Search notes or #tags..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            icon={<SearchIcon size={16} />}
            containerClassName="flex-1 min-w-0 lg:flex-none lg:w-56 xl:w-64"
          />

          {/* Phones have room for one way only */}
          <div className="hidden md:flex relative h-[42px] items-center p-1 rounded-2xl bg-surface border border-glass-border flex-shrink-0">
            <SlidingHighlight index={viewMode === 'grid' ? 0 : 1} count={2} inset="0.25rem" className="rounded-xl" />
            {([
              { mode: 'grid', title: 'Grid View', label: 'Grid view', icon: GridIcon },
              { mode: 'list', title: 'List View', label: 'List view', icon: ListIcon },
            ] as const).map(({ mode, title, label, icon: Icon }) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={cn(
                  'relative w-9 h-full flex items-center justify-center rounded-xl transition-colors focus:outline-none cursor-pointer',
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

          <GlassButton size="bar" data-shortcut="new" onClick={handleNewNote} className="flex-shrink-0">
            <PlusIcon size={16} />
            New Note
          </GlassButton>
        </>
      }
    >
      <CreatorFilterTabs value={creatorFilter} onChange={setCreatorFilter} />

      {/* Folders and tags in one row */}
      <TagPillBar>
        {assignableFolders.length > 0 && (
          <FilterChip isSelected={selectedFolderId === null} onClick={() => setSelectedFolderId(null)}>
            All Folders
          </FilterChip>
        )}
        {assignableFolders.map((folder) => {
          const isSelected = selectedFolderId === folder.id
          return (
            <FilterChip
              key={folder.id}
              isSelected={isSelected}
              onClick={() => setSelectedFolderId(isSelected ? null : folder.id)}
            >
              <FolderIconRenderer folder={folder} size={14} isOnAccent={isSelected} className="flex-shrink-0" />
              <span className="truncate">{orUntitled(folder.name)}</span>
            </FilterChip>
          )
        })}
        <FilterChip kind="add" title="New Folder" onClick={() => setIsFolderModalOpen(true)}>
          <PlusIcon size={14} />
          Folder
        </FilterChip>
      </TagPillBar>

      {/* Pinned Notes Section */}
      {pinnedNotes.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-ink-muted">
            <PinIcon size={16} className="fill-current text-lavender-accent" />
            <span>Pinned ({pinnedNotes.length})</span>
          </div>

          <LongList items={pinnedNotes} className={gridClass} placeholderClassName={placeholderClass}>
            {renderNote}
          </LongList>
        </div>
      )}

      {/* All Notes Section */}
      <div className="flex flex-col gap-3">
        {pinnedNotes.length > 0 && otherNotes.length > 0 && (
          <div className="flex items-center gap-2 text-xs font-bold text-ink-muted">
            <NotesIcon size={16} className="text-skyblue-accent" />
            <span>Other notes ({otherNotes.length})</span>
          </div>
        )}

        {filteredNotes.length === 0 && !hasLoaded ? (
          <div role="status" aria-label="Loading notes" className={gridClass}>
            {[0, 1, 2].map((n) => (
              <div
                key={n}
                className={cn(
                  'bg-surface/60 border border-glass-border-subtle animate-pulse',
                  placeholderClass,
                  viewMode === 'grid' ? 'rounded-3xl' : 'rounded-2xl'
                )}
              />
            ))}
          </div>
        ) : filteredNotes.length === 0 ? (
          <EmptyState
            icon={<NotesIcon size={32} />}
            title="No notes found"
            text={
              searchQuery || selectedFolderId || selectedTagIds.length > 0 || creatorFilter !== 'all'
                ? 'Try other filters or another search.'
                : 'Write down what you both want to keep.'
            }
          />
        ) : (
          <LongList items={otherNotes} className={gridClass} placeholderClassName={placeholderClass}>
            {renderNote}
          </LongList>
        )}
      </div>

      <FolderModal
        isOpen={isFolderModalOpen}
        onClose={() => setIsFolderModalOpen(false)}
        onCreated={(id) => setSelectedFolderId(id)}
      />
    </PageLayout>
  )
}

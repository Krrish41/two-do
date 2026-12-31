import React, { useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { CloseIcon, PlusIcon } from '../icons'
import { useNoteStore } from '../../stores/noteStore'
import { FilterChip } from '../common/FilterChip'
import { TagMark } from '../common/TagMark'
import { ManageTagsModal } from './ManageTagsModal'
import { getSortedTags } from '../../lib/noteQueries'
import { orUntitled } from '../../lib/utils'

export interface TagPillBarProps {
  /** Shown before the tags */
  children?: React.ReactNode
}

export const TagPillBar: React.FC<TagPillBarProps> = ({ children }) => {
  const tags = useNoteStore((s) => getSortedTags(s.tags))
  const selectedTagIds = useNoteStore((s) => s.selectedTagIds)
  const toggleTagFilter = useNoteStore((s) => s.toggleTagFilter)
  const clearTagFilters = useNoteStore((s) => s.clearTagFilters)

  const [tagWindow, setTagWindow] = useState<'new' | 'all' | null>(null)

  return (
    <>
      {/* About four rows. With more folders and tags than that, the notes would start below the screen. */}
      <div className="flex flex-wrap items-center gap-1.5 -m-1 p-1 max-h-[168px] overflow-y-auto select-none">
        {children}

        {tags.length > 0 && <div className="hidden sm:block h-4 w-px bg-glass-border mx-1 flex-shrink-0" />}

        {tags.map((tag) => {
          const isSelected = selectedTagIds.includes(tag.id)
          return (
            <FilterChip key={tag.id} isSelected={isSelected} onClick={() => toggleTagFilter(tag.id)}>
              <TagMark color={tag.color} isSelected={isSelected} />
              <span className="truncate">#{orUntitled(tag.name)}</span>
            </FilterChip>
          )
        })}

        {tags.length === 0 ? (
          <FilterChip kind="add" title="New Tag" onClick={() => setTagWindow('new')}>
            <PlusIcon size={14} />
            Tag
          </FilterChip>
        ) : (
          <FilterChip title="Manage Tags" onClick={() => setTagWindow('all')}>
            <SlidersHorizontal size={14} />
            Manage
          </FilterChip>
        )}

        {/* Last, so that it does not push the pills away when it appears */}
        {selectedTagIds.length > 0 && (
          <FilterChip kind="clear" onClick={clearTagFilters}>
            <CloseIcon size={14} />
            Clear ({selectedTagIds.length})
          </FilterChip>
        )}
      </div>

      <ManageTagsModal isOpen={tagWindow !== null} isNew={tagWindow === 'new'} onClose={() => setTagWindow(null)} />
    </>
  )
}

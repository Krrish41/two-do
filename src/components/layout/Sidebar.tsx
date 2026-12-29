import React, { useMemo, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  SunIcon,
  CheckCircleIcon,
  FlameIcon,
  NotesIcon,
  CheckCheckIcon,
  HeartIcon,
  TrashIcon,
  PlusIcon,
  LogOutIcon,
} from '../icons'
import { SlidersHorizontal } from 'lucide-react'
import { CoupleAvatar } from '../common/CoupleAvatar'
import { ThemeToggle } from './ThemeToggle'
import { GlassConfirmDialog } from '../glass/GlassConfirmDialog'
import { FolderIconRenderer } from '../common/FolderIconRenderer'
import { CountBadge } from '../common/CountBadge'
import { CreateFolderModal } from '../common/CreateFolderModal'
import { SignOutDialog } from '../common/SignOutDialog'
import { ManageTagsModal } from '../notes/ManageTagsModal'
import { useTaskStore } from '../../stores/taskStore'
import { useNoteStore } from '../../stores/noteStore'
import { useAuthStore } from '../../stores/authStore'
import { useActivePath } from '../../hooks/useActivePath'
import { useOnline } from '../../hooks/useOnline'
import { useToday } from '../../hooks/useToday'
import { getSortedTags, getTagCounts } from '../../lib/noteQueries'
import { getBucketListFolderId, getCustomFolders, getTaskCounts } from '../../lib/taskQueries'
import { cn } from '../../lib/utils'

const rowClass = (isActive: boolean) =>
  cn(
    'w-full h-[42px] flex items-center justify-between gap-2 px-3 rounded-2xl text-xs sm:text-sm font-semibold transition-colors duration-150 select-none border cursor-pointer',
    isActive
      ? 'bg-lavender-accent/15 text-lavender-accent border-lavender-accent/25'
      : 'text-ink-muted hover:text-ink hover:bg-surface border-transparent'
  )

// Without a mouse the bin is always there, beside the number instead of over it
const ROW_WITH_BIN = '[@media(hover:none)]:pr-11'
const BIN_BUTTON =
  'swap-actions absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer'
const HEADING = 'text-[11px] font-bold uppercase tracking-wider text-ink-subtle'
const HEADING_BUTTON = 'p-1 rounded-lg text-ink-muted hover:text-lavender-accent hover:bg-surface transition-colors cursor-pointer'

export const Sidebar: React.FC = () => {
  const navigate = useNavigate()
  const [activePath, openPath] = useActivePath()
  const tasks = useTaskStore((s) => s.tasks)
  const notes = useNoteStore((s) => s.notes)
  const folders = useNoteStore((s) => s.folders)
  const tags = useNoteStore((s) => getSortedTags(s.tags))
  const noteTags = useNoteStore((s) => s.noteTags)
  const deleteFolder = useNoteStore((s) => s.deleteFolder)
  const deleteTag = useNoteStore((s) => s.deleteTag)
  const toggleTagFilter = useNoteStore((s) => s.toggleTagFilter)
  const setTagFilter = useNoteStore((s) => s.setTagFilter)
  const selectedTagIds = useNoteStore((s) => s.selectedTagIds)

  const authorizedUser = useAuthStore((s) => s.authorizedUser)

  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false)
  const [isTagModalOpen, setIsTagModalOpen] = useState(false)
  const [folderToDelete, setFolderToDelete] = useState<{ id: string; name: string } | null>(null)
  const [tagToDelete, setTagToDelete] = useState<{ id: string; name: string } | null>(null)
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false)

  const today = useToday()
  const isOnline = useOnline()

  const counts = useMemo(
    () => getTaskCounts(tasks, getBucketListFolderId(folders), today),
    [tasks, folders, today]
  )
  const notesCount = useMemo(() => notes.filter((n) => n.deleted_at === null).length, [notes])
  const tagCounts = useMemo(() => getTagCounts(notes, noteTags), [notes, noteTags])
  const customFolders = getCustomFolders(folders)

  const navItems = [
    { to: '/today', label: 'Today', icon: SunIcon, count: counts.today, color: 'text-amber-500' },
    { to: '/tasks', label: 'All Tasks', icon: CheckCircleIcon, count: counts.all, color: 'text-lavender-accent' },
    { to: '/important', label: 'Important', icon: FlameIcon, count: counts.important, color: 'text-rose-500' },
    { to: '/notes', label: 'Notes', icon: NotesIcon, count: notesCount, color: 'text-skyblue-accent' },
    { to: '/completed', label: 'Completed', icon: CheckCheckIcon, count: 0, color: 'text-emerald-500' },
    { to: '/bucket-list', label: 'Bucket List', icon: HeartIcon, count: counts.bucketList, color: 'text-blossom-accent' },
  ]

  return (
    <>
      <aside
        className={cn(
          'hidden md:flex flex-col justify-between w-64 lg:w-72 p-3 lg:p-4 m-2 lg:m-3 sticky top-3 self-start h-[calc(100vh-1.5rem)] rounded-3xl flex-shrink-0 z-30',
          'glass-panel border border-glass-border shadow-glass'
        )}
      >
        <div className="flex flex-col gap-5 overflow-y-auto -mr-1.5 pr-1.5 scrollbar-none">
          {/* Logo & Header */}
          <div className="flex items-center gap-3 px-2 pt-2">
            <img
              src="./logo.svg"
              alt="Two-Do"
              className="w-10 h-10 drop-shadow-md transition-transform hover:scale-105"
            />
            <div className="flex flex-col">
              <span className="font-extrabold text-lg text-ink tracking-tight">Two-Do</span>
              <span className="text-[11px] font-semibold text-ink-muted">Yours, mine, ours.</span>
            </div>
          </div>

          {/* Core Views Navigation */}
          <div className="flex flex-col gap-1">
            <span className={cn('px-3 mb-1', HEADING)}>Views</span>
            {navItems.map(({ to, label, icon: Icon, count, color }) => {
              const isActive = activePath === to
              return (
                <NavLink key={to} to={to} onClick={(e) => openPath(e, to)} className={rowClass(isActive)}>
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon size={18} className={cn('flex-shrink-0', isActive ? 'text-lavender-accent' : color)} />
                    <span className="truncate">{label}</span>
                  </span>
                  {count > 0 && <CountBadge isActive={isActive}>{count}</CountBadge>}
                </NavLink>
              )
            })}
          </div>

          {/* Folders & Projects Navigation */}
          <div className="flex flex-col gap-1 pt-3 border-t border-glass-border-subtle">
            <div className="flex items-center justify-between pl-3 pr-2.5 mb-1">
              <span className={HEADING}>Folders & Projects</span>
              <button
                type="button"
                onClick={() => setIsFolderModalOpen(true)}
                className={HEADING_BUTTON}
                title="Create New Folder"
                aria-label="Create new folder"
              >
                <PlusIcon size={18} />
              </button>
            </div>

            {customFolders.map((folder) => {
              const folderTaskCount = counts.byFolder[folder.id] ?? 0
              const path = `/folder/${folder.id}`
              const isActive = activePath === path

              return (
                <div key={folder.id} className="relative group">
                  <NavLink to={path} onClick={(e) => openPath(e, path)} className={cn(rowClass(isActive), ROW_WITH_BIN)}>
                    <span className="flex items-center gap-3 min-w-0">
                      <FolderIconRenderer icon={folder.icon} size={18} className="flex-shrink-0" />
                      <span className="truncate">{folder.name}</span>
                    </span>
                    {folderTaskCount > 0 && (
                      <CountBadge isActive={isActive} className="swap-details">
                        {folderTaskCount}
                      </CountBadge>
                    )}
                  </NavLink>

                  <button
                    type="button"
                    onClick={() => setFolderToDelete({ id: folder.id, name: folder.name })}
                    className={BIN_BUTTON}
                    title="Delete Folder"
                    aria-label={`Delete folder ${folder.name}`}
                  >
                    <TrashIcon size={16} />
                  </button>
                </div>
              )
            })}
          </div>

          {/* Tags Section */}
          <div className="flex flex-col gap-1 pt-3 border-t border-glass-border-subtle">
            <div className="flex items-center justify-between pl-3 pr-2.5 mb-1">
              <span className={HEADING}>Tags</span>
              <div className="flex items-center gap-1">
                {tags.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setIsTagModalOpen(true)}
                    className={HEADING_BUTTON}
                    title="Manage Tags"
                    aria-label="Manage tags"
                  >
                    <SlidersHorizontal size={18} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsTagModalOpen(true)}
                  className={HEADING_BUTTON}
                  title="Create New Tag"
                  aria-label="Create new tag"
                >
                  <PlusIcon size={18} />
                </button>
              </div>
            </div>

            {tags.map((tag) => {
              // On the notes page a tag is switched on and off. From another page it leads to its notes.
              const isOnNotesPage = activePath === '/notes'
              const isSelected = isOnNotesPage && selectedTagIds.includes(tag.id)

              return (
                <div key={tag.id} className="relative group">
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={(e) => {
                      if (isOnNotesPage) return toggleTagFilter(tag.id)
                      setTagFilter(tag.id)
                      openPath(e, '/notes')
                      navigate('/notes')
                    }}
                    className={cn(rowClass(isSelected), ROW_WITH_BIN)}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span className="w-[18px] flex justify-center flex-shrink-0">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: tag.color || '#8B5CF6' }} />
                      </span>
                      <span className="truncate">#{tag.name}</span>
                    </span>
                    <CountBadge isActive={isSelected} className="swap-details">
                      {tagCounts.get(tag.id) ?? 0}
                    </CountBadge>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTagToDelete({ id: tag.id, name: tag.name })}
                    className={BIN_BUTTON}
                    title="Delete Tag"
                    aria-label={`Delete tag ${tag.name}`}
                  >
                    <TrashIcon size={16} />
                  </button>
                </div>
              )
            })}
          </div>

          {/* Recycle Bin Navigation */}
          <div className="pt-3 border-t border-glass-border-subtle">
            <NavLink
              to="/recycle-bin"
              onClick={(e) => openPath(e, '/recycle-bin')}
              className={rowClass(activePath === '/recycle-bin')}
            >
              <span className="flex items-center gap-3 min-w-0">
                <TrashIcon
                  size={18}
                  className={cn('flex-shrink-0', activePath === '/recycle-bin' ? 'text-lavender-accent' : 'text-ink-subtle')}
                />
                <span className="truncate">Recycle Bin</span>
              </span>
            </NavLink>
          </div>
        </div>

        {/* Footer & User Profile Row */}
        <div className="pt-4 border-t border-glass-border-subtle">
          <div className="flex items-center justify-between gap-2 p-2 rounded-2xl bg-surface border border-glass-border-subtle">
            <div className="flex items-center gap-2.5 min-w-0">
              {authorizedUser && (
                <CoupleAvatar
                  userId={authorizedUser.id}
                  displayName={authorizedUser.display_name}
                  size={32}
                  showOnlineBadge={isOnline}
                />
              )}
              <div className="flex flex-col min-w-0">
                <span className="font-bold text-xs text-ink truncate">
                  {authorizedUser?.display_name || 'Authorized'}
                </span>
                <span
                  className={cn(
                    'text-[10px] font-semibold flex items-center gap-1',
                    isOnline ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                  )}
                >
                  <span className={cn('w-1.5 h-1.5 rounded-full', isOnline ? 'bg-emerald-500' : 'bg-amber-500')} />
                  {isOnline ? 'Online' : 'Offline'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-shrink-0">
              <ThemeToggle size="sm" />
              <button
                type="button"
                onClick={() => setIsLogoutConfirmOpen(true)}
                className="w-8 h-8 flex items-center justify-center rounded-xl bg-surface border border-glass-border text-ink-muted hover:text-rose-500 hover:bg-surface-elevated transition-colors cursor-pointer"
                title="Sign Out"
                aria-label="Sign out"
              >
                <LogOutIcon size={16} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* New Folder Modal */}
      <CreateFolderModal
        isOpen={isFolderModalOpen}
        onClose={() => setIsFolderModalOpen(false)}
      />

      {/* Modern Glass Confirm Dialog for Folder Deletion */}
      <GlassConfirmDialog
        isOpen={Boolean(folderToDelete)}
        title="Delete Folder?"
        description={`Are you sure you want to delete "${folderToDelete?.name}"? Tasks and notes in this folder will not be deleted.`}
        confirmText="Delete Folder"
        variant="danger"
        onConfirm={() => {
          if (folderToDelete) {
            deleteFolder(folderToDelete.id)
            setFolderToDelete(null)
          }
        }}
        onCancel={() => setFolderToDelete(null)}
      />

      <SignOutDialog isOpen={isLogoutConfirmOpen} onClose={() => setIsLogoutConfirmOpen(false)} />

      {/* Manage Tags Modal */}
      <ManageTagsModal
        isOpen={isTagModalOpen}
        onClose={() => setIsTagModalOpen(false)}
      />

      {/* Delete Tag Confirmation Dialog */}
      <GlassConfirmDialog
        isOpen={Boolean(tagToDelete)}
        title={`Delete #${tagToDelete?.name || ''}?`}
        description={
          tagToDelete
            ? `Are you sure you want to delete #${tagToDelete.name}? It will be removed from all notes.`
            : ''
        }
        confirmText="Delete Tag"
        variant="danger"
        onConfirm={() => {
          if (tagToDelete) {
            void deleteTag(tagToDelete.id)
            setTagToDelete(null)
          }
        }}
        onCancel={() => setTagToDelete(null)}
      />
    </>
  )
}

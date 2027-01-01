import React, { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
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
import { FolderIconRenderer } from '../common/FolderIconRenderer'
import { CountBadge } from '../common/CountBadge'
import { DeleteFolderDialog } from '../common/DeleteFolderDialog'
import { FolderModal } from '../common/FolderModal'
import { SignOutDialog } from '../common/SignOutDialog'
import { GlassButton } from '../glass/GlassButton'
import { DeleteTagDialog } from '../notes/DeleteTagDialog'
import { ManageTagsModal } from '../notes/ManageTagsModal'
import { useNoteStore } from '../../stores/noteStore'
import { useAuthStore } from '../../stores/authStore'
import { useActivePath } from '../../hooks/useActivePath'
import { useCounts } from '../../hooks/useCounts'
import { useOnline } from '../../hooks/useOnline'
import type { Folder, Tag } from '../../lib/database.types'
import { DEFAULT_TAG_COLOR } from '../../lib/colors'
import { isDemoVisit, leaveDemo } from '../../lib/demo'
import { getSortedTags } from '../../lib/noteQueries'
import { getCustomFolders } from '../../lib/taskQueries'
import { cn, orUntitled } from '../../lib/utils'

const rowClass = (isActive: boolean) =>
  cn(
    'w-full h-[42px] flex items-center justify-between gap-2 px-3 rounded-2xl text-xs sm:text-sm font-semibold transition-colors duration-150 select-none border cursor-pointer',
    isActive
      ? 'bg-accent text-on-accent border-transparent'
      : 'text-ink-muted hover:text-ink hover:bg-field border-transparent'
  )

// Without a mouse the bin is always there, beside the number instead of over it
const ROW_WITH_BIN = '[@media(hover:none)]:pr-11'
const BIN_BUTTON =
  'swap-actions absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer'
const HEADING = 'text-[11px] font-bold uppercase tracking-wider text-ink-subtle'
const HEADING_BUTTON = 'p-1 rounded-lg text-ink-muted hover:text-lavender-accent hover:bg-field transition-colors cursor-pointer'

export const Sidebar: React.FC = () => {
  const navigate = useNavigate()
  const [activePath, openPath] = useActivePath()
  const folders = useNoteStore((s) => s.folders)
  const tags = useNoteStore((s) => getSortedTags(s.tags))
  const toggleTagFilter = useNoteStore((s) => s.toggleTagFilter)
  const setTagFilter = useNoteStore((s) => s.setTagFilter)
  const selectedTagIds = useNoteStore((s) => s.selectedTagIds)

  const authorizedUser = useAuthStore((s) => s.authorizedUser)
  const isDemoMode = useAuthStore((s) => s.isDemoMode)

  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false)
  const [tagWindow, setTagWindow] = useState<'new' | 'all' | null>(null)
  const [folderToDelete, setFolderToDelete] = useState<Folder | null>(null)
  const [tagToDelete, setTagToDelete] = useState<Tag | null>(null)
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false)

  const isOnline = useOnline()
  const counts = useCounts()
  const customFolders = getCustomFolders(folders)

  const navItems = [
    { to: '/today', label: 'Today', icon: SunIcon, count: counts.today, color: 'text-amber-500' },
    { to: '/tasks', label: 'All Tasks', icon: CheckCircleIcon, count: counts.all, color: 'text-lavender-accent' },
    { to: '/important', label: 'Important', icon: FlameIcon, count: counts.important, color: 'text-rose-500' },
    { to: '/notes', label: 'Notes', icon: NotesIcon, count: counts.notes, color: 'text-skyblue-accent' },
    { to: '/completed', label: 'Completed', icon: CheckCheckIcon, count: counts.completed, color: 'text-emerald-500' },
    { to: '/bucket-list', label: 'Bucket List', icon: HeartIcon, count: counts.bucketList, color: 'text-blossom-accent' },
  ]

  return (
    <>
      <aside
        className={cn(
          'hidden md:flex flex-col justify-between w-64 lg:w-72 p-3 lg:p-4 m-2 lg:m-3 sticky top-3 self-start h-[calc(100vh-1.5rem)] rounded-3xl flex-shrink-0 z-30',
          'bg-raised border border-glass-border shadow-glass'
        )}
      >
        <div className="flex flex-col gap-5 overflow-y-auto -mr-1.5 pr-1.5 scrollbar-none">
          {/* Logo & Header */}
          <Link to="/today" onClick={(e) => openPath(e, '/today')} className="flex items-center gap-3 mx-2 mt-2 w-fit rounded-xl">
            <img src="./logo.svg" alt="" className="w-10 h-10 drop-shadow-md" />
            <span className="flex flex-col">
              <span className="font-extrabold text-lg text-ink tracking-tight">Two-Do</span>
              <span className="text-[11px] font-semibold text-ink-muted">Yours, mine, ours.</span>
            </span>
          </Link>

          {/* Core Views Navigation */}
          <div className="flex flex-col gap-1">
            <span className={cn('px-3 mb-1', HEADING)}>Views</span>
            {navItems.map(({ to, label, icon: Icon, count, color }) => {
              const isActive = activePath === to
              return (
                <NavLink key={to} to={to} onClick={(e) => openPath(e, to)} className={rowClass(isActive)}>
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon size={18} className={cn('flex-shrink-0', !isActive && color)} />
                    <span className="truncate">{label}</span>
                  </span>
                  {count > 0 && <CountBadge isActive={isActive}>{count}</CountBadge>}
                </NavLink>
              )
            })}
          </div>

          {/* Folders */}
          <div className="flex flex-col gap-1 pt-3 border-t border-glass-border-subtle">
            <div className="flex items-center justify-between pl-3 pr-2.5 mb-1">
              <span className={HEADING}>Folders</span>
              <button
                type="button"
                onClick={() => setIsFolderModalOpen(true)}
                className={HEADING_BUTTON}
                title="New Folder"
                aria-label="New folder"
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
                      <FolderIconRenderer folder={folder} size={18} isOnAccent={isActive} className="flex-shrink-0" />
                      <span className="truncate">{orUntitled(folder.name)}</span>
                    </span>
                    {folderTaskCount > 0 && (
                      <CountBadge isActive={isActive} className="swap-details">
                        {folderTaskCount}
                      </CountBadge>
                    )}
                  </NavLink>

                  <button
                    type="button"
                    onClick={() => setFolderToDelete(folder)}
                    className={BIN_BUTTON}
                    title="Delete Folder"
                    aria-label={`Delete folder ${orUntitled(folder.name)}`}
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
                    onClick={() => setTagWindow('all')}
                    className={HEADING_BUTTON}
                    title="Manage Tags"
                    aria-label="Manage tags"
                  >
                    <SlidersHorizontal size={18} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setTagWindow('new')}
                  className={HEADING_BUTTON}
                  title="New Tag"
                  aria-label="New tag"
                >
                  <PlusIcon size={18} />
                </button>
              </div>
            </div>

            {tags.map((tag) => {
              // On the notes page a tag is switched on and off. From another page it leads to its notes.
              const isOnNotesPage = activePath === '/notes'
              const isSelected = isOnNotesPage && selectedTagIds.includes(tag.id)
              const tagNoteCount = counts.byTag.get(tag.id) ?? 0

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
                        <span className={cn('w-2.5 h-2.5 rounded-full', isSelected && 'ring-2 ring-on-accent')} style={{ backgroundColor: tag.color || DEFAULT_TAG_COLOR }} />
                      </span>
                      <span className="truncate">#{orUntitled(tag.name)}</span>
                    </span>
                    {tagNoteCount > 0 && (
                      <CountBadge isActive={isSelected} className="swap-details">
                        {tagNoteCount}
                      </CountBadge>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setTagToDelete(tag)}
                    className={BIN_BUTTON}
                    title="Delete Tag"
                    aria-label={`Delete tag ${orUntitled(tag.name)}`}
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
                  className={cn('flex-shrink-0', activePath !== '/recycle-bin' && 'text-ink-subtle')}
                />
                <span className="truncate">Recycle Bin</span>
              </span>
              {counts.bin > 0 && <CountBadge isActive={activePath === '/recycle-bin'}>{counts.bin}</CountBadge>}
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
                  {authorizedUser?.display_name || 'Signed in'}
                </span>
                {isDemoMode ? (
                  <span className="text-[10px] font-semibold text-ink-muted truncate">Changes are not saved</span>
                ) : (
                  <span
                    className={cn(
                      'text-[10px] font-semibold',
                      isOnline ? 'text-emerald-800 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-300'
                    )}
                  >
                    {isOnline ? 'Online' : 'Offline'}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-shrink-0">
              <ThemeToggle />
              {!isDemoMode && (
                <button
                  type="button"
                  onClick={() => setIsLogoutConfirmOpen(true)}
                  className="w-8 h-8 flex items-center justify-center rounded-xl bg-field border border-glass-border text-ink-muted hover:text-rose-500 hover:bg-field-hover transition-colors cursor-pointer"
                  title="Sign Out"
                  aria-label="Sign out"
                >
                  <LogOutIcon size={16} />
                </button>
              )}
            </div>
          </div>
          {isDemoVisit && (
            <GlassButton variant="secondary" onClick={leaveDemo} className="w-full mt-2">
              Back to sign-in
            </GlassButton>
          )}
        </div>
      </aside>

      <FolderModal isOpen={isFolderModalOpen} onClose={() => setIsFolderModalOpen(false)} />
      <ManageTagsModal
        isOpen={tagWindow !== null}
        isNew={tagWindow === 'new'}
        onClose={() => setTagWindow(null)}
      />
      <DeleteFolderDialog folder={folderToDelete} onClose={() => setFolderToDelete(null)} />
      <DeleteTagDialog tag={tagToDelete} onClose={() => setTagToDelete(null)} />
      <SignOutDialog isOpen={isLogoutConfirmOpen} onClose={() => setIsLogoutConfirmOpen(false)} />
    </>
  )
}

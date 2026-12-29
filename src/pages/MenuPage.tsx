import React, { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FlameIcon, CheckCheckIcon, TrashIcon, PlusIcon, LogOutIcon } from '../components/icons'
import { SlidersHorizontal } from 'lucide-react'
import { CoupleAvatar } from '../components/common/CoupleAvatar'
import { CountBadge } from '../components/common/CountBadge'
import { FolderIconRenderer } from '../components/common/FolderIconRenderer'
import { CreateFolderModal } from '../components/common/CreateFolderModal'
import { SignOutDialog } from '../components/common/SignOutDialog'
import { GlassButton } from '../components/glass/GlassButton'
import { GlassConfirmDialog } from '../components/glass/GlassConfirmDialog'
import { CollapsingHeader } from '../components/layout/CollapsingHeader'
import { ThemeToggle } from '../components/layout/ThemeToggle'
import { ManageTagsModal } from '../components/notes/ManageTagsModal'
import { useTaskStore } from '../stores/taskStore'
import { useNoteStore } from '../stores/noteStore'
import { useAuthStore } from '../stores/authStore'
import { useOnline } from '../hooks/useOnline'
import { useToday } from '../hooks/useToday'
import { getSortedTags, getTagCounts } from '../lib/noteQueries'
import { getBucketListFolderId, getCustomFolders, getDeletedTasks, getTaskCounts } from '../lib/taskQueries'
import { cn } from '../lib/utils'

const CARD =
  'h-[60px] flex items-center justify-between gap-3 px-3.5 rounded-2xl bg-surface border border-glass-border select-none'
const CARD_LINK = 'flex-1 min-w-0 h-full flex items-center gap-3 text-left cursor-pointer'
const HINT = 'px-4 py-5 rounded-2xl bg-surface border border-glass-border text-center text-xs text-ink-muted'
const BIN_BUTTON = 'p-2 -mr-1.5 rounded-lg text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer'

const MenuSection: React.FC<{ title: string; actions?: React.ReactNode; children: React.ReactNode }> = ({
  title,
  actions,
  children,
}) => (
  <section className="flex flex-col gap-2">
    <div className="h-8 flex items-center justify-between px-1">
      <h2 className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">{title}</h2>
      {actions && <div className="flex items-center gap-1.5">{actions}</div>}
    </div>
    {children}
  </section>
)

/** A square of the same size in front of every row */
const RowIcon: React.FC<{ className?: string; children: React.ReactNode }> = ({ className, children }) => (
  <span className={cn('w-8 h-8 rounded-xl bg-surface-subtle flex items-center justify-center flex-shrink-0', className)}>
    {children}
  </span>
)

/** Everything on phones that has no place in the tab bar. Wider screens have the sidebar for it. */
export const MenuPage: React.FC = () => {
  const navigate = useNavigate()
  const tasks = useTaskStore((s) => s.tasks)
  const notes = useNoteStore((s) => s.notes)
  const folders = useNoteStore((s) => s.folders)
  const tags = useNoteStore((s) => getSortedTags(s.tags))
  const noteTags = useNoteStore((s) => s.noteTags)
  const deleteFolder = useNoteStore((s) => s.deleteFolder)
  const deleteTag = useNoteStore((s) => s.deleteTag)
  const setTagFilter = useNoteStore((s) => s.setTagFilter)

  const authorizedUser = useAuthStore((s) => s.authorizedUser)
  const email = useAuthStore((s) => s.user?.email)
  const isDemoMode = useAuthStore((s) => s.isDemoMode)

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
  const trashCount = useMemo(
    () => getDeletedTasks(tasks).length + notes.filter((n) => n.deleted_at !== null).length,
    [tasks, notes]
  )
  const tagCounts = useMemo(() => getTagCounts(notes, noteTags), [notes, noteTags])
  const customFolders = getCustomFolders(folders)

  return (
    <div className="flex flex-col max-w-xl mx-auto pb-32">
      <CollapsingHeader title="Menu" />

      <div className="flex flex-col gap-4 px-3.5 sm:px-0 pt-1">
        <MenuSection title="Views">
          <Link to="/important" className={CARD}>
            <span className="flex items-center gap-3 text-sm font-semibold text-ink">
              <RowIcon className="bg-rose-500/15 text-rose-500">
                <FlameIcon size={18} />
              </RowIcon>
              Important
            </span>
            {counts.important > 0 && <CountBadge>{counts.important}</CountBadge>}
          </Link>
          <Link to="/completed" className={CARD}>
            <span className="flex items-center gap-3 text-sm font-semibold text-ink">
              <RowIcon className="bg-emerald-500/15 text-emerald-500">
                <CheckCheckIcon size={18} />
              </RowIcon>
              Completed
            </span>
            {counts.completed > 0 && <CountBadge>{counts.completed}</CountBadge>}
          </Link>
        </MenuSection>

        <MenuSection
          title="Folders & Projects"
          actions={
            <GlassButton size="sm" variant="secondary" onClick={() => setIsFolderModalOpen(true)}>
              <PlusIcon size={14} />
              New
            </GlassButton>
          }
        >
          {customFolders.length === 0 && (
            <p className={HINT}>No folders yet. Folders keep the tasks and notes of a project together.</p>
          )}
          {customFolders.map((folder) => (
            <div key={folder.id} className={CARD}>
              <Link to={`/folder/${folder.id}`} className={CARD_LINK}>
                <RowIcon>
                  <FolderIconRenderer icon={folder.icon} size={18} />
                </RowIcon>
                <span className="text-sm font-semibold text-ink truncate">{folder.name}</span>
              </Link>
              <div className="flex items-center gap-2 flex-shrink-0">
                {counts.byFolder[folder.id] > 0 && <CountBadge>{counts.byFolder[folder.id]}</CountBadge>}
                <button
                  type="button"
                  onClick={() => setFolderToDelete({ id: folder.id, name: folder.name })}
                  className={BIN_BUTTON}
                  title="Delete Folder"
                  aria-label={`Delete folder ${folder.name}`}
                >
                  <TrashIcon size={18} />
                </button>
              </div>
            </div>
          ))}
        </MenuSection>

        <MenuSection
          title="Tags"
          actions={
            <>
              {tags.length > 0 && (
                <GlassButton size="sm" variant="secondary" title="Manage Tags" onClick={() => setIsTagModalOpen(true)}>
                  <SlidersHorizontal size={14} />
                  Manage
                </GlassButton>
              )}
              <GlassButton size="sm" variant="secondary" title="Create New Tag" onClick={() => setIsTagModalOpen(true)}>
                <PlusIcon size={14} />
                New
              </GlassButton>
            </>
          }
        >
          {tags.length === 0 && <p className={HINT}>No tags yet. Tags group your notes by topic.</p>}
          {tags.map((tag) => {
            const count = tagCounts.get(tag.id) ?? 0
            return (
              <div key={tag.id} className={CARD}>
                <button
                  type="button"
                  onClick={() => {
                    setTagFilter(tag.id)
                    navigate('/notes')
                  }}
                  className={CARD_LINK}
                >
                  <RowIcon>
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: tag.color || '#8B5CF6' }} />
                  </RowIcon>
                  <span className="text-sm font-semibold text-ink truncate">#{tag.name}</span>
                </button>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <CountBadge>
                    {count} {count === 1 ? 'note' : 'notes'}
                  </CountBadge>
                  <button
                    type="button"
                    onClick={() => setTagToDelete({ id: tag.id, name: tag.name })}
                    className={BIN_BUTTON}
                    title="Delete Tag"
                    aria-label={`Delete tag ${tag.name}`}
                  >
                    <TrashIcon size={18} />
                  </button>
                </div>
              </div>
            )
          })}
        </MenuSection>

        <MenuSection title="Deleted">
          <Link to="/recycle-bin" className={CARD}>
            <span className="flex items-center gap-3 text-sm font-semibold text-ink">
              <RowIcon className="text-ink-muted">
                <TrashIcon size={18} />
              </RowIcon>
              Recycle Bin
            </span>
            {trashCount > 0 && <CountBadge>{trashCount}</CountBadge>}
          </Link>
        </MenuSection>

        <MenuSection title="Account">
          <div className={CARD}>
            <div className="flex items-center gap-3 min-w-0">
              {authorizedUser && (
                <CoupleAvatar
                  userId={authorizedUser.id}
                  displayName={authorizedUser.display_name}
                  size={32}
                  showOnlineBadge={isOnline}
                />
              )}
              <div className="flex flex-col min-w-0">
                <span className="font-bold text-sm text-ink truncate">
                  {authorizedUser?.display_name || 'Authorized User'}
                </span>
                <span className="text-[11px] text-ink-muted truncate">
                  {isDemoMode ? 'Demo mode, changes are not saved' : email}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-shrink-0">
              <ThemeToggle size="sm" />
              <button
                type="button"
                onClick={() => setIsLogoutConfirmOpen(true)}
                className="w-8 h-8 flex items-center justify-center rounded-xl bg-surface border border-glass-border text-ink-muted hover:text-rose-500 transition-colors cursor-pointer"
                title="Sign Out"
                aria-label="Sign out"
              >
                <LogOutIcon size={16} />
              </button>
            </div>
          </div>
        </MenuSection>
      </div>

      <CreateFolderModal isOpen={isFolderModalOpen} onClose={() => setIsFolderModalOpen(false)} />
      <ManageTagsModal isOpen={isTagModalOpen} onClose={() => setIsTagModalOpen(false)} />
      <SignOutDialog isOpen={isLogoutConfirmOpen} onClose={() => setIsLogoutConfirmOpen(false)} />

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
    </div>
  )
}

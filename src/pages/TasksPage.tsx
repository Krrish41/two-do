import React, { useCallback, useDeferredValue, useMemo, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { Edit2 } from 'lucide-react'
import {
  PlusIcon,
  SearchIcon,
  CheckCheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  HeartIcon,
  NotesIcon,
} from '../components/icons'
import { TaskList } from '../components/tasks/TaskList'
import { QuickAddForm } from '../components/tasks/QuickAddForm'
import { FilterSortDrawer } from '../components/common/FilterSortDrawer'
import { GlassButton } from '../components/glass/GlassButton'
import { GlassInput } from '../components/glass/GlassInput'
import { GlassDatePicker } from '../components/glass/GlassDatePicker'
import { GlassDropdown } from '../components/glass/GlassDropdown'
import { CreatorFilterTabs } from '../components/common/CreatorFilterTabs'
import { FolderModal } from '../components/common/FolderModal'
import { getFolderOptions } from '../components/common/folderOptions'
import { Fold } from '../components/common/Fold'
import { NotLoaded } from '../components/common/NotLoaded'
import { CountBadge } from '../components/common/CountBadge'
import { PageLayout } from '../components/layout/PageLayout'
import { useTaskStore } from '../stores/taskStore'
import { useAuthStore } from '../stores/authStore'
import { useNoteStore } from '../stores/noteStore'
import { useFilterSortStore } from '../stores/filterSortStore'
import { showToast } from '../stores/toastStore'
import { useBucketList } from '../hooks/useBucketList'
import { getLowestPriority, useTaskFilters, type TaskView } from '../hooks/useTaskFilters'
import { useIsAnimated } from '../hooks/useIsAnimated'
import { useIsFolderGone } from '../hooks/useIsFolderGone'
import { useToday } from '../hooks/useToday'
import type { Task } from '../lib/database.types'
import { getLoadingText, getLoadState } from '../lib/loadState'
import { IMPORTANT_FROM, URGENT } from '../lib/priorities'
import { cn, orUntitled } from '../lib/utils'
import {
  getCustomFolders,
  isBucketTask,
  matchesDueDateFilter,
  sortByCompletedAt,
  sortTasks,
} from '../lib/taskQueries'

export interface TasksPageProps {
  viewType: TaskView
}

const VIEWS = {
  all: { title: 'All Tasks', emptyMessage: 'No open tasks', emptySubtext: 'Add one with the field above.' },
  important: {
    title: 'Important',
    emptyMessage: 'Nothing important is open',
    emptySubtext: 'Tasks with a medium or urgent priority are listed here.',
  },
  completed: {
    title: 'Completed',
    emptyMessage: 'No completed tasks yet',
    emptySubtext: 'Tasks you tick off are kept here.',
  },
  'bucket-list': {
    title: 'Bucket List',
    emptyMessage: 'No bucket list items yet 💕',
    emptySubtext: 'Add things you wanna do together with the field above.',
  },
  folder: { title: 'Folder', emptyMessage: 'No open tasks', emptySubtext: 'Add one with the field above.' },
}

export const TasksPage: React.FC<TasksPageProps> = ({ viewType }) => {
  const { folderId } = useParams<{ folderId?: string }>()
  const today = useToday()

  const tasks = useTaskStore((s) => s.tasks)
  const tasksState = useTaskStore(getLoadState)
  const addTask = useTaskStore((s) => s.addTask)

  const authorizedUser = useAuthStore((s) => s.authorizedUser)
  const partnerUser = useAuthStore((s) => s.partnerUser)
  const folders = useNoteStore((s) => s.folders)
  const foldersState = useNoteStore(getLoadState)
  const folderNoteCount = useNoteStore((s) =>
    viewType === 'folder' ? s.notes.filter((n) => n.folder_id === folderId && n.deleted_at === null).length : 0
  )
  const setNotesFolder = useNoteStore((s) => s.setSelectedFolderId)
  const clearTagFilters = useNoteStore((s) => s.clearTagFilters)

  const sortField = useFilterSortStore((s) => s.sortField)
  const sortDirection = useFilterSortStore((s) => s.sortDirection)
  const filters = useTaskFilters(viewType)
  const { priority: priorityFilter, dueDate: dueDateFilter, folderId: folderFilter, showBucketList } = filters
  const toggleShowBucketListInAll = useFilterSortStore((s) => s.toggleShowBucketListInAll)
  const clearFilters = useFilterSortStore((s) => s.clearFilters)

  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false)
  const [isEditFolderOpen, setIsEditFolderOpen] = useState(false)
  const [selectedDueDate, setSelectedDueDate] = useState<string | null>(null)
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null)
  const [isBucketQuickAdd, setIsBucketQuickAdd] = useState(false)

  const [creatorFilter, setCreatorFilter] = useState<'all' | 'mine' | 'partner'>('all')
  // The tabs answer at once, the list follows as soon as it is ready
  const listCreator = useDeferredValue(creatorFilter)
  const [searchQuery, setSearchQuery] = useState('')
  const deferredQuery = useDeferredValue(searchQuery.trim().toLowerCase())
  const [showCompleted, setShowCompleted] = useState(true)

  const { folderId: bucketListFolderId, state: bucketListState } = useBucketList()
  const customFolders = getCustomFolders(folders)
  const currentFolder = viewType === 'folder' ? folders.find((f) => f.id === folderId) : undefined
  const isFolderGone = useIsFolderGone(viewType === 'folder' ? folderId : undefined)
  // Without the folders there is no name, but the tasks are there all the same
  const isWaitingForFolder = viewType === 'folder' && !currentFolder && foldersState !== 'failed'
  // These two pages are right only when it is known what belongs to the Bucket List. If that cannot be loaded, all
  // tasks together are better than none.
  const isBucketListMissing =
    viewType === 'bucket-list' ? bucketListState !== 'loaded' : viewType === 'all' && bucketListState === 'loading'
  const listState = tasksState === 'loaded' && isBucketListMissing ? bucketListState : tasksState
  const newTaskFolder = customFolders.some((f) => f.id === selectedFolder) ? selectedFolder : null

  // Top-level tasks, without the ones in the bin
  const rootTasks = useMemo(() => tasks.filter((t) => !t.parent_task_id && t.deleted_at === null), [tasks])

  // Open bucket list items, for the number on the toggle
  const bucketListCount = useMemo(
    () => rootTasks.filter((t) => !t.is_completed && isBucketTask(t, bucketListFolderId)).length,
    [rootTasks, bucketListFolderId]
  )

  /** The filters from the window "Sort & Filter". They stay on when the page changes. */
  const passesFilters = useCallback(
    (task: Pick<Task, 'folder_id' | 'priority' | 'due_date' | 'is_completed'>) =>
      (!folderFilter || task.folder_id === folderFilter) &&
      (priorityFilter === null || task.priority === priorityFilter) &&
      matchesDueDateFilter(task, dueDateFilter, today),
    [folderFilter, priorityFilter, dueDateFilter, today]
  )

  const { pendingTasks, completedTasks } = useMemo(() => {
    const matching = rootTasks.filter((task) => {
      const isBucket = isBucketTask(task, bucketListFolderId)

      // Route View Types
      if (viewType === 'important' && task.priority < IMPORTANT_FROM) return false
      if (viewType === 'bucket-list' && !isBucket) return false
      // 'All Tasks' leaves bucket list dreams out unless they are switched on
      if (viewType === 'all' && isBucket && !showBucketList) return false
      if (viewType === 'folder' && task.folder_id !== folderId) return false

      if (
        deferredQuery &&
        !orUntitled(task.title).toLowerCase().includes(deferredQuery) &&
        !task.notes?.toLowerCase().includes(deferredQuery)
      ) {
        return false
      }

      if (listCreator === 'mine' && task.created_by !== authorizedUser?.id) return false
      if (listCreator === 'partner' && task.created_by !== partnerUser?.id) return false

      return passesFilters(task)
    })

    const completed = matching.filter((t) => t.is_completed)
    return {
      pendingTasks: sortTasks(
        matching.filter((t) => !t.is_completed),
        sortField,
        sortDirection
      ),
      // Manual order says nothing about finished tasks: show the latest first
      completedTasks:
        sortField === 'position' ? sortByCompletedAt(completed) : sortTasks(completed, sortField, sortDirection),
    }
  }, [
    rootTasks,
    viewType,
    folderId,
    bucketListFolderId,
    showBucketList,
    deferredQuery,
    listCreator,
    authorizedUser,
    partnerUser,
    passesFilters,
    sortField,
    sortDirection,
  ])

  const listView = [
    listCreator,
    deferredQuery,
    folderFilter,
    priorityFilter,
    dueDateFilter,
    showBucketList,
    sortField,
    sortDirection,
  ].join('|')
  // The moment the lists are there for the first time is a change of the view, too
  const isAnimated = useIsAnimated(isBucketListMissing ? '' : listView)

  // Deleted folder, here or on the other person's device
  if (isFolderGone) return <Navigate to="/tasks" replace />

  const isAddingToBucket = viewType === 'bucket-list' || isBucketQuickAdd

  const handleAdd = async (title: string, priority: number) => {
    const fields = {
      priority,
      due_date: selectedDueDate,
      folder_id: isAddingToBucket ? bucketListFolderId : folderId || newTaskFolder,
    }
    const adding = addTask({ title, ...fields })
    setSelectedDueDate(null)
    setSelectedFolder(null)
    setIsBucketQuickAdd(false)

    // Without the new task in the list it would look as if nothing had happened
    setSearchQuery('')
    if (creatorFilter === 'partner') setCreatorFilter('all')
    if (isBucketQuickAdd && (viewType === 'folder' || (viewType === 'all' && !showBucketList))) {
      showToast({ message: 'Added to the Bucket List.' })
    } else if (!passesFilters({ ...fields, is_completed: false })) {
      showToast({ message: 'Added, but your filter hides it.', action: { label: 'Show all', onClick: clearFilters } })
    }
    return (await adding) !== null
  }

  const putOptionsBack = () => {
    setSelectedDueDate(selectedDueDate)
    setSelectedFolder(selectedFolder)
    setIsBucketQuickAdd(isBucketQuickAdd)
  }

  const view = VIEWS[viewType]
  const title = currentFolder ? orUntitled(currentFolder.name) : view.title
  const isSubView = viewType === 'important' || viewType === 'completed' || viewType === 'folder'

  // With a search or a filter an empty list does not mean that there is nothing
  const isNarrowed = deferredQuery !== '' || listCreator !== 'all' || filters.isHiding
  const getEmptyTexts = () => {
    if (isWaitingForFolder) return { emptyMessage: 'Loading...', emptySubtext: 'Looking for this folder.' }
    if (isNarrowed) return { emptyMessage: 'No tasks found', emptySubtext: 'Try other filters or another search.' }
    return { emptyMessage: view.emptyMessage, emptySubtext: view.emptySubtext }
  }

  const getSubtitle = () => {
    if (viewType === 'bucket-list') return 'Things we wanna do together 💕'
    if (listState !== 'loaded' || isWaitingForFolder) return getLoadingText(listState)
    const completed = `${completedTasks.length} completed`
    return viewType === 'completed' ? completed : `${pendingTasks.length} open, ${completed}`
  }

  return (
    <PageLayout
      title={title}
      subtitle={getSubtitle()}
      isInMenu={isSubView}
      actions={
        <>
          <GlassInput
            type="search"
            data-shortcut="search"
            aria-label="Search tasks"
            placeholder="Search tasks..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            icon={<SearchIcon size={16} />}
            containerClassName="flex-1 min-w-0 lg:flex-none lg:w-56 xl:w-64"
          />
          {currentFolder && (
            <GlassButton
              variant="secondary"
              size="bar"
              onClick={() => setIsEditFolderOpen(true)}
              aria-label="Edit folder"
              title="Edit Folder"
              className="flex-shrink-0 w-[42px] px-0 lg:order-first"
            >
              <Edit2 size={18} />
            </GlassButton>
          )}
          {viewType === 'all' && (
            <GlassButton
              variant="secondary"
              size="bar"
              onClick={toggleShowBucketListInAll}
              aria-label="Bucket List items"
              aria-pressed={showBucketList}
              title={showBucketList ? 'Hide Bucket List items' : 'Show Bucket List items in All Tasks'}
              className={cn(
                // Only this view has it. In front of the search field it moves nothing when the view changes.
                'flex-shrink-0 lg:order-first',
                showBucketList &&
                  'bg-rose-500/15 hover:bg-rose-500/20 border-rose-500/30 text-rose-600 dark:text-rose-400'
              )}
            >
              <HeartIcon size={16} className={cn(showBucketList && 'text-rose-500 fill-rose-500/40')} />
              <span className="hidden min-[430px]:inline">Bucket</span>
              {bucketListCount > 0 && (
                <CountBadge className={cn('-mr-1', showBucketList && 'bg-rose-500/20 text-inherit')}>
                  {bucketListCount}
                </CountBadge>
              )}
            </GlassButton>
          )}
          <FilterSortDrawer view={viewType} />
        </>
      }
    >
      {/* Quick Add Task */}
      {viewType !== 'completed' && (
        <QuickAddForm
          placeholder={isAddingToBucket ? 'Add a new dream to the list...' : 'Add a task...'}
          defaultPriority={viewType === 'important' ? URGENT : 0}
          lowestPriority={getLowestPriority(viewType)}
          draftKey={`${authorizedUser?.id} ${folderId ?? viewType}`}
          canAdd={!isAddingToBucket || bucketListFolderId !== null}
          onAdd={handleAdd}
          onPutBack={putOptionsBack}
        >
          {/* Bucket List Quick Toggle (when not already on bucket-list view) */}
          {viewType !== 'bucket-list' && (
            <button
              type="button"
              disabled={bucketListFolderId === null}
              onClick={() => setIsBucketQuickAdd(!isBucketQuickAdd)}
              aria-pressed={isBucketQuickAdd}
              className={cn(
                'h-8 px-3 rounded-xl font-semibold text-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed border select-none flex-shrink-0',
                isBucketQuickAdd
                  ? 'bg-rose-500/15 border-rose-500/30 text-rose-600 dark:text-rose-400'
                  : 'bg-surface hover:bg-surface-elevated border-glass-border text-ink-muted hover:text-ink'
              )}
              title={isBucketQuickAdd ? 'Adding as Bucket List dream' : 'Mark as Bucket List dream'}
            >
              <HeartIcon size={14} className={cn(isBucketQuickAdd ? 'text-rose-500 fill-rose-500/40' : 'text-ink-muted')} />
              <span>Bucket</span>
            </button>
          )}

          {/* Custom Glass Date Picker */}
          <GlassDatePicker value={selectedDueDate} onChange={setSelectedDueDate} className="flex-shrink-0" />

          {/* Custom Glass Dropdown for Folder */}
          {(viewType === 'all' || viewType === 'important') && !isBucketQuickAdd && (
            <GlassDropdown
              options={getFolderOptions(folders)}
              value={newTaskFolder || ''}
              onChange={(val) => setSelectedFolder(val || null)}
              placeholder="Folder"
              size="sm"
              className="flex-shrink-0 w-[130px]"
              actionItem={{
                label: 'New Folder',
                icon: <PlusIcon size={14} />,
                onClick: () => setIsFolderModalOpen(true),
              }}
            />
          )}
        </QuickAddForm>
      )}

      {/* Centralized Full-Width Creator Filter Tabs */}
      <CreatorFilterTabs value={creatorFilter} onChange={setCreatorFilter} />

      <NotLoaded
        state={listState}
        name={viewType === 'bucket-list' ? 'Bucket List' : 'tasks'}
        className="flex flex-col gap-2.5"
        placeholderClassName="h-[62px]"
      />

      {isBucketListMissing ? null : viewType === 'completed' ? (
        <TaskList tasks={completedTasks} pageSize={50} view={listView} {...getEmptyTexts()} />
      ) : (
        <>
          {/* Pending Tasks List */}
          <TaskList
            tasks={pendingTasks}
            view={listView}
            sortable={sortField === 'position'}
            {...getEmptyTexts()}
          />

          {/* A folder holds notes, too. This leads to them. */}
          <Fold isAnimated={isAnimated} className="-mt-[--gap] pt-[--gap]">
            {currentFolder && folderNoteCount > 0 && (
              <div className="mt-4 pt-4 border-t border-glass-border-subtle flex flex-col">
                <Link
                  to="/notes"
                  onClick={() => {
                    setNotesFolder(currentFolder.id)
                    clearTagFilters()
                  }}
                  title={`Notes in ${orUntitled(currentFolder.name)}`}
                  className="flex items-center gap-2 py-2 -my-2 text-xs font-bold text-ink-muted hover:text-ink transition-colors w-fit"
                >
                  <NotesIcon size={16} className="text-skyblue-accent" />
                  <span>Notes ({folderNoteCount})</span>
                  <ChevronRightIcon size={14} />
                </Link>
              </div>
            )}
          </Fold>

          {/* Completed Tasks Accordion */}
          <div className="-mt-[--gap] flex flex-col">
            <Fold isAnimated={isAnimated} className="pt-[--gap] pb-3">
              {completedTasks.length > 0 && (
                <div className="mt-4 pt-4 border-t border-glass-border-subtle flex flex-col">
                  <button
                    type="button"
                    onClick={() => setShowCompleted(!showCompleted)}
                    aria-expanded={showCompleted}
                    className="flex items-center gap-2 py-2 -my-2 text-xs font-bold text-ink-muted hover:text-ink transition-colors w-fit"
                  >
                    <CheckCheckIcon size={16} className="text-emerald-500" />
                    <span>Completed ({completedTasks.length})</span>
                    <ChevronDownIcon
                      size={14}
                      className={cn('transition-transform duration-200', !showCompleted && '-rotate-90')}
                    />
                  </button>
                </div>
              )}
            </Fold>
            {/* Not before the open tasks are there, too: they say whether this list is far down */}
            {showCompleted && (tasksState === 'loaded' || completedTasks.length > 0) && (
              <TaskList tasks={completedTasks} pageSize={20} isFarDown={pendingTasks.length > 20} view={listView} />
            )}
          </div>
        </>
      )}

      <FolderModal
        isOpen={isFolderModalOpen}
        onClose={() => setIsFolderModalOpen(false)}
        onCreated={(id) => setSelectedFolder(id)}
      />
      <FolderModal isOpen={isEditFolderOpen} onClose={() => setIsEditFolderOpen(false)} folder={currentFolder} />
    </PageLayout>
  )
}

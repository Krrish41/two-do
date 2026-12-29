import React, { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence, useIsPresent } from 'framer-motion'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable'
import {
  SunIcon,
  RepeatIcon,
  TrashIcon,
  PlusIcon,
  CheckIcon,
  FlagIcon,
  CloseIcon,
  FolderIcon,
  CalendarIcon,
  HeartIcon,
} from '../icons'
import { GlassButton } from '../glass/GlassButton'
import { GlassDropdown } from '../glass/GlassDropdown'
import { GlassDatePicker } from '../glass/GlassDatePicker'
import { GlassConfirmDialog } from '../glass/GlassConfirmDialog'
import { AutoGrowTextarea } from '../common/AutoGrowTextarea'
import { CoupleAvatar } from '../common/CoupleAvatar'
import { FolderIconRenderer } from '../common/FolderIconRenderer'
import { CreateFolderModal } from '../common/CreateFolderModal'
import { SubtaskItem } from './SubtaskItem'
import { useAutosavedText } from '../../hooks/useAutosave'
import { useDialog } from '../../hooks/useOverlay'
import { useOnline } from '../../hooks/useOnline'
import { useToday } from '../../hooks/useToday'
import { useTaskStore } from '../../stores/taskStore'
import { useAuthStore } from '../../stores/authStore'
import { useNoteStore } from '../../stores/noteStore'
import type { Task } from '../../lib/database.types'
import { cn } from '../../lib/utils'
import { formatMoment, isToday } from '../../lib/dates'
import { getRepeatName } from '../../lib/recurrence'
import { getBucketListFolderId, getCustomFolders, isBucketTask, sortTasks } from '../../lib/taskQueries'

const RECURRENCE_OPTIONS = [
  { value: '', label: 'Never' },
  { value: 'DAILY', label: 'Daily' },
  { value: 'WEEKLY', label: 'Weekly' },
  { value: 'MONTHLY', label: 'Monthly' },
]

interface TaskDetailContentProps {
  task: Task
  onClose: () => void
}

const TaskDetailContent: React.FC<TaskDetailContentProps> = ({ task, onClose }) => {
  const tasks = useTaskStore((s) => s.tasks)
  const updateTask = useTaskStore((s) => s.updateTask)
  const toggleComplete = useTaskStore((s) => s.toggleComplete)
  const toggleMyDay = useTaskStore((s) => s.toggleMyDay)
  const softDeleteTask = useTaskStore((s) => s.softDeleteTask)
  const addTask = useTaskStore((s) => s.addTask)
  const reorderTasks = useTaskStore((s) => s.reorderTasks)

  const folders = useNoteStore((s) => s.folders)
  const creatorUser = useAuthStore((s) => s.allUsers.find((u) => u.id === task.created_by))
  const today = useToday()

  const [newSubtaskTitle, setNewSubtaskTitle] = useState('')
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [subtaskToDelete, setSubtaskToDelete] = useState<string | null>(null)
  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false)
  const [isFolderOpen, setIsFolderOpen] = useState(false)
  const [isRepeatOpen, setIsRepeatOpen] = useState(false)
  const [isDateOpen, setIsDateOpen] = useState(false)

  // An emptied title is not saved, the task keeps its last one
  const title = useAutosavedText(task.title, async (text) =>
    text.trim() ? updateTask(task.id, { title: text }) : true
  )
  const notes = useAutosavedText(task.notes ?? '', (text) =>
    updateTask(task.id, { notes: text.trim() ? text : null })
  )
  const isOnline = useOnline()
  const isSaving = title.isSaving || notes.isSaving
  const savingLabel = isOnline ? 'Saving…' : 'Saved on this device'

  const handleClose = () => {
    void title.flush()
    void notes.flush()
    onClose()
  }
  const isPresent = useIsPresent()
  const panelRef = useDialog(isPresent, handleClose)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const subtasks = useMemo(
    () =>
      sortTasks(
        tasks.filter((t) => t.parent_task_id === task.id && t.deleted_at === null),
        'position',
        'asc'
      ),
    [tasks, task.id]
  )

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault()
    const subtaskTitle = newSubtaskTitle.trim()
    if (!subtaskTitle) return
    setNewSubtaskTitle('')
    const added = await addTask({ title: subtaskTitle, parent_task_id: task.id, folder_id: task.folder_id })
    if (!added) setNewSubtaskTitle((current) => current || subtaskTitle)
  }

  const handleSubtaskDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) void reorderTasks(String(active.id), String(over.id))
  }

  const repeatName = task.recurrence_rule ? getRepeatName(task.recurrence_rule) : ''

  const setDueDate = (date: string | null) => {
    const hasFixedDay = task.recurrence_rule !== null && task.recurrence_rule !== repeatName
    // A date chosen by hand also sets a new day of the month to repeat on
    void updateTask(task.id, hasFixedDay ? { due_date: date, recurrence_rule: repeatName } : { due_date: date })
  }

  const isTodayTask = isToday(task.is_my_day_date, today)

  // Bucket list resolution & toggle
  const bucketListFolderId = getBucketListFolderId(folders)
  const isInBucketList = isBucketTask(task, bucketListFolderId)

  const toggleBucketList = () => {
    void updateTask(task.id, { folder_id: isInBucketList ? null : bucketListFolderId })
  }

  const folderOptions = [
    { value: '', label: 'No Folder', icon: <FolderIcon size={14} className="text-ink-muted" /> },
    // Offered only when it is the current folder. Otherwise the button above adds to the Bucket List.
    ...(isInBucketList && bucketListFolderId
      ? [{ value: bucketListFolderId, label: 'Bucket List', icon: <HeartIcon size={14} className="text-rose-500" /> }]
      : []),
    ...getCustomFolders(folders).map((f) => ({
      value: f.id,
      label: f.name,
      icon: <FolderIconRenderer icon={f.icon} size={14} className="flex-shrink-0" />,
    })),
  ]

  return (
    <>
      <div className="fixed inset-0 z-[60] overflow-hidden flex items-end md:items-stretch md:justify-end">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 bg-black/40 backdrop-blur-sm"
          onClick={handleClose}
        />

        {/* Responsive Sheet */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 30 }}
          transition={{ type: 'spring', stiffness: 350, damping: 30 }}
          ref={panelRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label="Task details"
          className="relative w-full glass-panel-elevated shadow-2xl z-10 rounded-t-[32px] md:rounded-t-none md:rounded-l-[32px] md:rounded-r-none max-h-[92dvh] md:max-h-full md:w-[490px] md:h-full flex flex-col overflow-hidden outline-none"
        >
          {/* FIXED HEADER BAR */}
          <div className="flex-shrink-0 px-6 py-4 border-b border-glass-border-subtle flex items-center justify-between bg-surface/80 dark:bg-[#1E1630]/85 z-20">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-ink-muted uppercase tracking-wider">
                Task Details
              </span>
              {/* Saving / Saved Indicator */}
              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold transition-all bg-surface/60 border border-glass-border">
                <span
                  className={cn(
                    'w-1.5 h-1.5 rounded-full transition-colors',
                    isSaving ? 'bg-amber-400' : 'bg-emerald-400'
                  )}
                />
                <span className="text-ink-muted">{isSaving ? savingLabel : 'Saved'}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              data-testid="close-task-detail"
              aria-label="Close task details"
              className="p-1.5 rounded-xl hover:bg-surface text-ink-muted hover:text-ink transition-colors cursor-pointer"
            >
              <CloseIcon size={20} />
            </button>
          </div>

          {/* SCROLLABLE BODY (Never cuts off content on laptop or phone) */}
          <div className="flex-1 overflow-y-auto px-6 max-[359px]:px-4 py-6 flex flex-col gap-6 overscroll-contain">
            {/* Title & Checkbox */}
            <div className="flex items-start gap-3.5 p-4 rounded-2xl glass-panel-subtle">
              <button
                type="button"
                onClick={() => toggleComplete(task.id)}
                aria-label={task.is_completed ? 'Mark as not complete' : 'Mark as complete'}
                className={cn(
                  'mt-0.5 flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center transition-all duration-200 focus:outline-none checkbox-glass cursor-pointer',
                  task.is_completed
                    ? 'bg-lavender-accent border-lavender-accent text-white shadow-sm'
                    : 'bg-surface hover:border-lavender-accent'
                )}
              >
                {task.is_completed && <CheckIcon size={14} className="stroke-[3]" />}
              </button>

              <AutoGrowTextarea
                aria-label="Task title"
                value={title.text}
                onChange={(e) => title.change(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                  // A title is one line. Enter finishes it, and on phones that closes the keyboard.
                  e.preventDefault()
                  void title.flush()
                  panelRef.current?.focus({ preventScroll: true })
                }}
                className={cn(
                  'font-bold text-base sm:text-lg placeholder:text-ink-muted leading-snug',
                  task.is_completed && 'line-through text-ink-muted'
                )}
                placeholder="Task title..."
              />
            </div>

            {/* Quick Actions: Today Focus & Bucket List Toggle */}
            <div className="grid grid-cols-2 gap-3 relative z-10">
              {/* Today Focus Toggle */}
              <button
                type="button"
                onClick={() => toggleMyDay(task.id)}
                className={cn(
                  'flex items-center gap-2.5 p-3.5 rounded-2xl border text-xs font-semibold transition-all shadow-xs text-left cursor-pointer',
                  isTodayTask
                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-700 dark:text-amber-300'
                    : 'glass-panel-subtle hover:bg-surface text-ink'
                )}
              >
                <SunIcon size={18} className={cn(isTodayTask ? 'text-amber-500' : 'text-ink-muted')} />
                <div>
                  <div className="font-bold">{isTodayTask ? 'In Today' : 'Add to Today'}</div>
                  <div className="text-[10px] text-ink-muted font-normal">Today's focus</div>
                </div>
              </button>

              {/* Bucket List Toggle */}
              <button
                type="button"
                onClick={toggleBucketList}
                className={cn(
                  'flex items-center gap-2.5 p-3.5 rounded-2xl border text-xs font-semibold transition-all shadow-xs text-left cursor-pointer',
                  isInBucketList
                    ? 'bg-rose-500/15 border-rose-500/30 text-rose-600 dark:text-rose-400 font-bold'
                    : 'glass-panel-subtle hover:bg-surface text-ink'
                )}
              >
                <HeartIcon size={18} className={cn(isInBucketList ? 'text-rose-500 fill-rose-500/40' : 'text-ink-muted')} />
                <div>
                  <div className="font-bold">{isInBucketList ? 'In Bucket List' : 'Add to Bucket'}</div>
                  <div className="text-[10px] text-ink-muted font-normal">{isInBucketList ? 'Shared dream 💕' : 'Bucket list dream'}</div>
                </div>
              </button>
            </div>

            {/* Due Date & Recurrence Card */}
            <div className={cn(
              'p-4 rounded-2xl glass-panel-subtle grid grid-cols-2 gap-3.5 relative transition-all',
              (isDateOpen || isRepeatOpen) ? 'z-40' : 'z-30'
            )}>
              <div className={cn('flex flex-col gap-1.5 relative', isDateOpen ? 'z-50' : 'z-auto')}>
                <label className="text-xs font-bold text-ink-muted flex items-center gap-1.5">
                  <CalendarIcon size={14} className="text-lavender-accent" />
                  Due Date
                </label>
                <GlassDatePicker
                  value={task.due_date}
                  onChange={setDueDate}
                  onOpenChange={setIsDateOpen}
                />
              </div>

              <div className={cn('flex flex-col gap-1.5 relative', isRepeatOpen ? 'z-50' : 'z-auto')}>
                <label className="text-xs font-bold text-ink-muted flex items-center gap-1.5">
                  <RepeatIcon size={14} className="text-lavender-accent" />
                  Repeat
                </label>
                <GlassDropdown
                  options={RECURRENCE_OPTIONS}
                  value={repeatName}
                  onChange={(val) => updateTask(task.id, { recurrence_rule: val || null })}
                  placeholder="Never"
                  onOpenChange={setIsRepeatOpen}
                />
              </div>
            </div>

            {/* Folder Selection Card */}
            <div className={cn(
              'p-4 rounded-2xl glass-panel-subtle flex flex-col gap-1.5 relative transition-all',
              isFolderOpen ? 'z-40' : 'z-20'
            )}>
              <label className="text-xs font-bold text-ink-muted flex items-center gap-1.5">
                <FolderIcon size={14} className="text-lavender-accent" />
                Folder
              </label>
              <GlassDropdown
                options={folderOptions}
                value={task.folder_id || ''}
                onChange={(val) => updateTask(task.id, { folder_id: val || null })}
                placeholder="Select folder..."
                onOpenChange={setIsFolderOpen}
                actionItem={{
                  label: 'New Folder',
                  icon: <PlusIcon size={14} />,
                  onClick: () => setIsFolderModalOpen(true),
                }}
              />
            </div>

            {/* High-Contrast Priority Selector */}
            <div className="p-4 rounded-2xl glass-panel-subtle flex flex-col gap-2.5 relative z-0">
              <label className="text-xs font-bold text-ink-muted flex items-center gap-1.5">
                <FlagIcon size={14} className="text-lavender-accent" />
                Priority Level
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { val: 0, label: 'P0 - None' },
                  { val: 1, label: 'P1 - Low' },
                  { val: 2, label: 'P2 - Med' },
                  { val: 3, label: 'P3 - Urg' },
                ].map((p) => (
                  <button
                    key={p.val}
                    type="button"
                    onClick={() => updateTask(task.id, { priority: p.val })}
                    className={cn(
                      'py-2 px-1 rounded-xl text-xs font-bold transition-all text-center border cursor-pointer',
                      task.priority === p.val
                        ? 'bg-lavender-accent text-white shadow-xs border-lavender-accent'
                        : 'bg-surface text-ink border-glass-border hover:bg-surface-elevated'
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Subtasks Section with Drag-and-Drop */}
            <div className="p-4 rounded-2xl glass-panel-subtle flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-ink-muted uppercase tracking-wider">
                  Subtasks ({subtasks.filter((s) => s.is_completed).length}/{subtasks.length})
                </label>
              </div>

              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleSubtaskDragEnd}>
                <SortableContext items={subtasks.map((s) => s.id)} strategy={verticalListSortingStrategy}>
                  <div className="flex flex-col gap-1.5">
                    {subtasks.map((st) => (
                      <SubtaskItem key={st.id} subtask={st} onDelete={setSubtaskToDelete} />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>

              {/* Add Subtask Form */}
              <form onSubmit={handleAddSubtask} className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  placeholder="Add a subtask..."
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  className="flex-1 bg-surface/70 dark:bg-white/[0.06] border border-glass-border-subtle rounded-xl px-3.5 py-2 text-xs text-ink outline-none placeholder:text-ink-muted/50 font-medium focus:border-lavender-accent transition-colors"
                />
                <button
                  type="submit"
                  disabled={!newSubtaskTitle.trim()}
                  className="p-2 rounded-xl bg-lavender-accent text-white hover:opacity-90 transition-opacity disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer flex-shrink-0 shadow-xs"
                  title="Add Subtask"
                  aria-label="Add subtask"
                >
                  <PlusIcon size={18} />
                </button>
              </form>
            </div>

            {/* Task Description / Plain Notes Area */}
            <div className="p-4 rounded-2xl glass-panel-subtle flex flex-col gap-2">
              <label className="text-xs font-bold text-ink-muted uppercase tracking-wider">
                Description & Notes
              </label>
              <AutoGrowTextarea
                aria-label="Description and notes"
                value={notes.text}
                onChange={(e) => notes.change(e.target.value)}
                placeholder="Add detailed task notes or links..."
                rows={4}
                className="p-0 text-xs sm:text-sm placeholder:text-ink-muted/50 font-normal leading-relaxed"
              />
            </div>

            {/* Read-Only Creator Mascot Attribution (Bottom Metadata Area) */}
            {creatorUser && (
              <div className="p-3.5 rounded-2xl glass-panel-subtle flex items-center justify-between text-xs">
                <span className="text-ink-muted font-bold">Created By</span>
                <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-surface border border-glass-border font-bold text-ink">
                  <CoupleAvatar userId={creatorUser.id} displayName={creatorUser.display_name} size={20} />
                  <span>{creatorUser.display_name}</span>
                </div>
              </div>
            )}
          </div>

          {/* FIXED FOOTER WITH DELETE BUTTON & METADATA */}
          <div
            className="flex-shrink-0 px-6 py-3.5 border-t border-glass-border-subtle bg-surface/80 dark:bg-[#1E1630]/85 flex items-center justify-between z-20"
            style={{ paddingBottom: 'max(0.875rem, env(safe-area-inset-bottom, 0px))' }}
          >
            <div className="text-[11px] text-ink-muted font-medium">
              {task.updated_at ? `Updated ${formatMoment(task.updated_at)}` : ''}
            </div>
            <GlassButton
              variant="danger"
              size="sm"
              onClick={() => setIsDeleteDialogOpen(true)}
            >
              <TrashIcon size={14} className="mr-1.5" />
              Delete Task
            </GlassButton>
          </div>
        </motion.div>
      </div>

      {/* Modern Confirmation Dialogs */}
      <GlassConfirmDialog
        isOpen={isDeleteDialogOpen}
        title="Delete Task?"
        description="Are you sure you want to move this task and all its subtasks to the Recycle Bin?"
        confirmText="Move to Bin"
        variant="danger"
        onConfirm={() => {
          setIsDeleteDialogOpen(false)
          softDeleteTask(task.id)
        }}
        onCancel={() => setIsDeleteDialogOpen(false)}
      />

      <GlassConfirmDialog
        isOpen={Boolean(subtaskToDelete)}
        title="Delete Subtask?"
        description="Are you sure you want to delete this subtask?"
        confirmText="Delete"
        variant="danger"
        onConfirm={() => {
          if (subtaskToDelete) {
            softDeleteTask(subtaskToDelete)
            setSubtaskToDelete(null)
          }
        }}
        onCancel={() => setSubtaskToDelete(null)}
      />

      <CreateFolderModal
        isOpen={isFolderModalOpen}
        onClose={() => setIsFolderModalOpen(false)}
        onCreated={(folderId) => updateTask(task.id, { folder_id: folderId })}
      />
    </>
  )
}

export const TaskDetailSheet: React.FC = () => {
  const setSelectedTaskId = useTaskStore((s) => s.setSelectedTaskId)
  const selectedTaskId = useTaskStore((s) => s.selectedTaskId)
  const task = useTaskStore((s) => s.tasks.find((t) => t.id === s.selectedTaskId && t.deleted_at === null))
  const isGone = selectedTaskId !== null && !task

  // Deleted on the other device while open here
  useEffect(() => {
    if (isGone) setSelectedTaskId(null)
  }, [isGone, setSelectedTaskId])

  return (
    <AnimatePresence>
      {task && <TaskDetailContent key={task.id} task={task} onClose={() => setSelectedTaskId(null)} />}
    </AnimatePresence>
  )
}
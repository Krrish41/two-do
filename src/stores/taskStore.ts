import { create } from 'zustand'
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'
import type { Task } from '../lib/database.types'
import { DEMO_TASKS } from '../lib/demoData'
import { formatDate, getTodayDateString, isToday } from '../lib/dates'
import { buildNextOccurrence } from '../lib/recurrence'
import {
  applyRealtimeEvent,
  createReceiver,
  fetchAllRows,
  getSavedRows,
  inBatches,
  reconcileRows,
  revertFields,
  withServerTimes,
  type RealtimeEvent,
} from '../lib/rows'
import { getNewTaskPosition, getReorderedPositions } from '../lib/taskQueries'
import { dropFailedText, keepFailedText, sendUnsavedText } from '../lib/unsavedText'
import { enqueueWrite, hasPendingWrite, waitForWrites } from '../lib/writeQueue'
import { useAuthStore } from './authStore'
import { showSaveError, showToast } from './toastStore'

export interface NewTask {
  title: string
  notes?: string | null
  due_date?: string | null
  is_my_day_date?: string | null
  priority?: number
  recurrence_rule?: string | null
  assigned_to?: string | null
  parent_task_id?: string | null
  folder_id?: string | null
}

interface TaskState {
  tasks: Task[]
  /** False until the first load has finished, so pages can show a placeholder instead of "no tasks". */
  hasLoaded: boolean
  selectedTaskId: string | null

  // Actions
  fetchTasks: () => Promise<void>
  addTask: (params: NewTask) => Promise<Task | null>
  /** Resolves to false when the change could not be saved and was undone. */
  updateTask: (id: string, updates: Partial<Task>) => Promise<boolean>
  toggleComplete: (id: string) => Promise<void>
  toggleMyDay: (id: string) => Promise<void>
  softDeleteTask: (id: string) => Promise<void>
  restoreTask: (id: string) => Promise<void>
  deleteForeverTask: (id: string) => Promise<void>
  emptyTasksRecycleBin: () => Promise<void>
  /** Move a task or subtask to the place of another one with the same parent. */
  reorderTasks: (activeId: string, overId: string) => Promise<void>
  setSelectedTaskId: (id: string | null) => void
  receiveRealtimeTask: (event: RealtimeEvent<Task>) => void
  reset: () => void
}

const taskKey = (id: string) => `task:${id}`
const isPending = (id: string) => hasPendingWrite(taskKey(id))

// The database sets its own timestamps
const toInsertPayload = ({ created_at: _created, updated_at: _updated, ...row }: Task) => row

let activeFetch: Promise<void> | null = null

/** What completing a repeating task created, so that unticking it can take that back. */
interface Repeat {
  rule: string | null
  /** Id and time stamp of the next copy and its subtasks */
  copies: Map<string, string>
}
const repeats = new Map<string, Repeat>()

const getTimes = (rows: { id: string; updated_at: string }[]) => new Map(rows.map((row) => [row.id, row.updated_at]))

export const useTaskStore = create<TaskState>((set, get) => {
  const patchLocal = (ids: string[], updates: Partial<Task>) =>
    set({ tasks: get().tasks.map((t) => (ids.includes(t.id) ? { ...t, ...updates } : t)) })

  /** Optimistic update of several rows in one request. Undoes the fields again if the request fails. */
  const updateMany = async (ids: string[], updates: Partial<Task>, errorMessage: string): Promise<boolean> => {
    const before = new Map(get().tasks.filter((t) => ids.includes(t.id)).map((t) => [t.id, t]))
    if (before.size === 0) return false

    const optimistic = { ...updates, updated_at: new Date().toISOString() }
    patchLocal(ids, optimistic)
    if (!isSupabaseConfigured) return true

    try {
      await enqueueWrite(ids.map(taskKey), async () => {
        for (const batch of inBatches(ids)) {
          const saved = getSavedRows(
            await supabase.from('tasks').update(updates).in('id', batch).select('id, updated_at')
          )
          set({ tasks: withServerTimes(get().tasks, saved) })
        }
      })
      ids.forEach((id) => dropFailedText(taskKey(id), updates))
      return true
    } catch (error) {
      set({
        tasks: get().tasks.map((t) => {
          const original = before.get(t.id)
          return original ? revertFields(t, original, optimistic) : t
        }),
      })
      const isTextKept = ids
        .map((id) => keepFailedText(taskKey(id), updates, (text) => get().updateTask(id, text)))
        .includes(true)
      if (isTextKept) {
        showSaveError("Couldn't save the task yet. It is sent again when you are online.", error, sendUnsavedText)
      } else {
        showSaveError(errorMessage, error)
      }
      return false
    }
  }

  const deleteMany = async (ids: string[], errorMessage: string) => {
    const removed = get().tasks.filter((t) => ids.includes(t.id))
    if (removed.length === 0) return
    set({
      tasks: get().tasks.filter((t) => !ids.includes(t.id)),
      selectedTaskId: ids.includes(get().selectedTaskId ?? '') ? null : get().selectedTaskId,
    })
    if (!isSupabaseConfigured) return

    try {
      await enqueueWrite(ids.map(taskKey), async () => {
        for (const batch of inBatches(ids)) {
          const { error } = await supabase.from('tasks').delete().in('id', batch)
          if (error) throw error
        }
      })
    } catch (error) {
      set({ tasks: [...get().tasks, ...removed] })
      showSaveError(errorMessage, error)
    }
  }

  /** Complete a repeating task and put its next copy, with unchecked subtasks, in the list. */
  const completeRepeatingTask = async (task: Task, nextRows: Task[]) => {
    const nextIds = nextRows.map((r) => r.id)
    const repeat: Repeat = { rule: task.recurrence_rule, copies: getTimes(nextRows) }
    repeats.set(task.id, repeat)
    const completed: Partial<Task> = {
      is_completed: true,
      completed_at: new Date().toISOString(),
      recurrence_rule: null, // the next copy carries the rule on
    }
    set({
      tasks: [...nextRows, ...get().tasks.map((t) => (t.id === task.id ? { ...t, ...completed } : t))],
    })

    if (isSupabaseConfigured) {
      let wasFirst = true
      try {
        await enqueueWrite([task.id, ...nextIds].map(taskKey), async () => {
          const inserted = await supabase
            .from('tasks')
            .insert(nextRows.map(toInsertPayload))
            .select('id, updated_at')
          if (inserted.error) throw inserted.error
          try {
            const updated = await supabase
              .from('tasks')
              .update(completed)
              .eq('id', task.id)
              .eq('is_completed', false)
              .select('id, updated_at')
            if (updated.error) throw updated.error
            wasFirst = updated.data.length > 0
            if (wasFirst) {
              repeat.copies = getTimes(inserted.data)
              set({ tasks: withServerTimes(get().tasks, [...inserted.data, ...updated.data]) })
            }
          } catch (error) {
            // Do not leave two open copies behind
            await supabase.from('tasks').delete().in('id', nextIds)
            throw error
          }
        })
      } catch (error) {
        repeats.delete(task.id)
        set({
          tasks: get()
            .tasks.filter((t) => !nextIds.includes(t.id))
            .map((t) => (t.id === task.id ? revertFields(t, task, completed) : t)),
        })
        showSaveError("Couldn't complete the task. Check your connection and try again.", error)
        return
      }
      if (!wasFirst) {
        // The other person completed it a moment ago, and their next copy counts
        repeats.delete(task.id)
        await deleteMany(nextIds, `Couldn't finish "${task.title}". It may be in your list twice.`)
        await get().fetchTasks()
        return
      }
    }

    if (repeats.get(task.id) !== repeat) return // unticked again in the meantime
    showToast({
      message: `Done. The next one is due ${formatDate(nextRows[0].due_date)}.`,
      action: {
        label: 'Undo',
        onClick: () => {
          if (get().tasks.some((t) => t.id === task.id && t.is_completed)) void get().toggleComplete(task.id)
        },
      },
    })
  }

  /** Unticking a repeating task removes its next copy again, unless someone has worked on that copy already. */
  const reopenTask = async (id: string) => {
    const reopened: Partial<Task> = { is_completed: false, completed_at: null }
    const repeat = repeats.get(id)
    repeats.delete(id)
    const copies = get().tasks.filter((t) => repeat?.copies.has(t.id))
    const isUntouched =
      copies.length === repeat?.copies.size && copies.every((t) => t.updated_at === repeat.copies.get(t.id))
    if (!repeat || !isUntouched) {
      await get().updateTask(id, reopened)
      return
    }
    await Promise.all([
      deleteMany([...repeat.copies.keys()], "Couldn't undo. The next task is still in your list."),
      get().updateTask(id, { ...reopened, recurrence_rule: repeat.rule }),
    ])
  }

  return {
    tasks: [],
    hasLoaded: false,
    selectedTaskId: null,

    fetchTasks: () => {
      if (!isSupabaseConfigured) {
        if (!get().hasLoaded) set({ tasks: DEMO_TASKS, hasLoaded: true })
        return Promise.resolve()
      }
      // Calls that arrive while a load is running share its result
      activeFetch ??= (async () => {
        const before = get().tasks
        try {
          const rows = await fetchAllRows((from, to) =>
            supabase.from('tasks').select('*').order('position').order('id').range(from, to)
          )
          set({ tasks: reconcileRows(rows, get().tasks, before, isPending), hasLoaded: true })
        } catch (error) {
          console.error('Failed to fetch tasks:', error)
          showToast({
            message: "Couldn't load your tasks.",
            tone: 'error',
            action: { label: 'Try again', onClick: () => void get().fetchTasks() },
          })
        } finally {
          activeFetch = null
        }
      })()
      return activeFetch
    },

    addTask: async (params) => {
      const userId = useAuthStore.getState().user?.id ?? null
      const parentId = params.parent_task_id || null
      const now = new Date().toISOString()

      const newTask: Task = {
        id: crypto.randomUUID(),
        title: params.title.trim(),
        notes: params.notes || null,
        parent_task_id: parentId,
        folder_id: params.folder_id || null,
        due_date: params.due_date || null,
        is_my_day_date: params.is_my_day_date || null,
        priority: params.priority ?? 0,
        is_completed: false,
        completed_at: null,
        recurrence_rule: params.recurrence_rule || null,
        position: getNewTaskPosition(get().tasks, parentId),
        created_by: userId,
        assigned_to: params.assigned_to || userId,
        deleted_at: null,
        created_at: now,
        updated_at: now,
      }

      set({ tasks: [newTask, ...get().tasks] })
      if (!isSupabaseConfigured) return newTask

      try {
        await enqueueWrite([taskKey(newTask.id)], async () => {
          const { data, error } = await supabase
            .from('tasks')
            .insert(toInsertPayload(newTask))
            .select('id, updated_at')
          if (error) throw error
          set({ tasks: withServerTimes(get().tasks, data) })
        })
        return newTask
      } catch (error) {
        set({ tasks: get().tasks.filter((t) => t.id !== newTask.id) })
        showSaveError("Couldn't add the task. Check your connection and try again.", error)
        return null
      }
    },

    updateTask: (id, updates) =>
      updateMany([id], updates, "Couldn't save the task, so the change was undone."),

    toggleComplete: async (id) => {
      const task = get().tasks.find((t) => t.id === id)
      if (!task) return

      if (task.is_completed) {
        await reopenTask(id)
        return
      }

      const subtasks = get().tasks.filter((t) => t.parent_task_id === id && t.deleted_at === null)
      const nextRows = buildNextOccurrence(task, subtasks, getTodayDateString())
      if (nextRows.length > 0) {
        await completeRepeatingTask(task, nextRows)
      } else {
        await get().updateTask(id, { is_completed: true, completed_at: new Date().toISOString() })
      }
    },

    toggleMyDay: async (id) => {
      const task = get().tasks.find((t) => t.id === id)
      if (!task) return
      await get().updateTask(id, {
        is_my_day_date: isToday(task.is_my_day_date) ? null : getTodayDateString(),
      })
    },

    softDeleteTask: async (id) => {
      const subtaskIds = get()
        .tasks.filter((t) => t.parent_task_id === id && t.deleted_at === null)
        .map((t) => t.id)
      if (get().selectedTaskId === id) set({ selectedTaskId: null })

      const saved = await updateMany(
        [id, ...subtaskIds],
        { deleted_at: new Date().toISOString() },
        "Couldn't delete the task, so it is back in your list."
      )
      if (saved) {
        showToast({
          message: 'Moved to the Recycle Bin.',
          action: { label: 'Undo', onClick: () => void get().restoreTask(id) },
        })
      }
    },

    restoreTask: async (id) => {
      const task = get().tasks.find((t) => t.id === id)
      if (!task?.deleted_at) return
      // Only bring back subtasks that went to the bin together with the task
      const deletedAt = Date.parse(task.deleted_at)
      const subtaskIds = get()
        .tasks.filter(
          (t) => t.parent_task_id === id && t.deleted_at !== null && Date.parse(t.deleted_at) === deletedAt
        )
        .map((t) => t.id)
      await updateMany([id, ...subtaskIds], { deleted_at: null }, "Couldn't restore the task.")
    },

    deleteForeverTask: async (id) => {
      const subtaskIds = get()
        .tasks.filter((t) => t.parent_task_id === id)
        .map((t) => t.id)
      await deleteMany([id, ...subtaskIds], "Couldn't delete the task. It is still in the bin.")
    },

    emptyTasksRecycleBin: async () => {
      const ids = get()
        .tasks.filter((t) => t.deleted_at !== null)
        .map((t) => t.id)
      await deleteMany(ids, "Couldn't empty the bin.")
    },

    reorderTasks: async (activeId, overId) => {
      const active = get().tasks.find((t) => t.id === activeId)
      if (!active) return
      const siblings = get().tasks.filter(
        (t) => t.parent_task_id === active.parent_task_id && t.deleted_at === null
      )
      const positions = getReorderedPositions(siblings, activeId, overId)
      await Promise.all(
        [...positions].map(([id, position]) =>
          updateMany([id], { position }, "Couldn't save the new order.")
        )
      )
    },

    setSelectedTaskId: (id) => set({ selectedTaskId: id }),

    receiveRealtimeTask: createReceiver<Task>(
      (event) => set({ tasks: applyRealtimeEvent(get().tasks, event, isPending) }),
      isPending,
      (id) => waitForWrites(taskKey(id))
    ),

    reset: () => {
      repeats.clear()
      set({ tasks: [], hasLoaded: false, selectedTaskId: null })
    },
  }
})

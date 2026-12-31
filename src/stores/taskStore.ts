import { create } from 'zustand'
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'
import type { Task } from '../lib/database.types'
import { getData, getSavedRows, isTemporary } from '../lib/answers'
import { DEMO_TASKS } from '../lib/demoData'
import { formatDate, getTodayDateString, isToday } from '../lib/dates'
import { forgetDeleted, markDeleted, unmarkDeleted } from '../lib/deletedRows'
import { durable } from '../lib/outbox'
import { buildNextOccurrence } from '../lib/recurrence'
import {
  FIRST_ID,
  PAGE_SIZE,
  applyRealtimeEvents,
  createReceiver,
  deleteForGood,
  fetchAllRows,
  inBatches,
  insertInFolder,
  reconcileRows,
  rememberRows,
  revertFields,
  shareRunning,
  withServerTimes,
  type RealtimeEvent,
} from '../lib/rows'
import { getNewTaskPosition, getReorderedPositions, isInTodayView } from '../lib/taskQueries'
import { orUntitled } from '../lib/utils'
import { enqueueWrite, hasPendingWrite, waitForWrites } from '../lib/writeQueue'
import { useAuthStore } from './authStore'
import { setServerReachable } from './connectionStore'
import { showLoadError, showSaveError, showToast, tellAboutRestored } from './toastStore'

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
  /** False until there is something to show, so pages can show a placeholder instead of "no tasks". */
  hasLoaded: boolean
  /** Nothing has been loaded yet because it did not work */
  hasFailed: boolean
  selectedTaskId: string | null

  // Actions
  /** With `fresh`, a load that is already running does not count. */
  fetchTasks: (fresh?: boolean) => Promise<void>
  /** Loads again after a failure, and shows that. The app itself tries again without showing it. */
  retryLoad: () => void
  /** Resolves to null if the server refused the task. Without a connection it waits. */
  addTask: (params: NewTask) => Promise<Task | null>
  /** Resolves to false when the server refused the change and it was undone. */
  updateTask: (id: string, updates: Partial<Task>) => Promise<boolean>
  toggleComplete: (id: string) => Promise<void>
  /** Puts a task on the Today page, or takes it off there. */
  toggleToday: (id: string) => Promise<void>
  softDeleteTask: (id: string) => Promise<void>
  restoreTask: (id: string) => Promise<void>
  deleteForeverTask: (id: string) => Promise<void>
  emptyTasksRecycleBin: () => Promise<void>
  /** Move a task or subtask to the place of another one with the same parent. */
  reorderTasks: (activeId: string, overId: string) => Promise<void>
  setSelectedTaskId: (id: string | null) => void
  /** All changes that arrive together in one call: the page is drawn once. */
  receiveRealtimeTask: (...events: RealtimeEvent<Task>[]) => void
  reset: () => void
}

const taskKey = (id: string) => `task:${id}`
const isPending = (id: string) => hasPendingWrite(taskKey(id))

/** The folder and the parent task have to be in the database before a row can point to them. */
const getNeededRows = ({ folder_id, parent_task_id }: Partial<Task>) => [
  ...(folder_id ? [`folder:${folder_id}`] : []),
  ...(parent_task_id ? [taskKey(parent_task_id)] : []),
]

// The database sets its own timestamps
const toInsertPayload = ({ created_at: _created, updated_at: _updated, ...row }: Task) => row

/** Safe to repeat: rows that an earlier attempt has stored already stay as they are. */
async function storeRows(rows: Task[]) {
  const inserted = getData(
    await supabase
      .from('tasks')
      .upsert(rows.map(toInsertPayload), { ignoreDuplicates: true })
      .select('id, created_at, updated_at')
  )
  if (inserted.length === rows.length) return inserted
  const ids = rows.map((row) => row.id)
  return getSavedRows(await supabase.from('tasks').select('id, created_at, updated_at').in('id', ids))
}

const insertRows = (rows: Task[]) => insertInFolder(rows, storeRows)

/** What completing a repeating task created, so that unticking it can take that back. */
interface Repeat {
  rule: string | null
  /** The next copy and its subtasks */
  copyIds: string[]
}
const repeats = new Map<string, Repeat>()

/**
 * `rows` are the next copy of a repeating task and all that belongs to it now. True if nobody has worked on it: a new
 * row has the same time twice, and each change moves `updated_at`.
 */
const isUntouched = (rows: Task[], copyIds: string[]) =>
  rows.length === copyIds.length && rows.every((t) => copyIds.includes(t.id) && t.updated_at === t.created_at)

/** Two people can tick a task in the same millisecond. Random microseconds tell the server which of them was first. */
const getUniqueTime = () => {
  const microseconds = String(Math.floor(Math.random() * 1000)).padStart(3, '0')
  return new Date().toISOString().replace('Z', `${microseconds}Z`)
}

export const useTaskStore = create<TaskState>((set, get) => {
  /** Rows in front of the list, unless they are in it already. */
  const withNewRows = (rows: Task[]) => {
    const known = new Set(get().tasks.map((t) => t.id))
    return [...rows.filter((row) => !known.has(row.id)), ...get().tasks]
  }

  const getWithSubtasks = (id: string) => get().tasks.filter((t) => t.id === id || t.parent_task_id === id)

  const insertTask = durable('tasks.insert', async (task: Task): Promise<boolean> => {
    set({ tasks: withNewRows([task]) })
    if (!isSupabaseConfigured) return true

    try {
      await enqueueWrite(
        [taskKey(task.id)],
        async () => {
          const saved = await insertRows([task])
          set({ tasks: withServerTimes(get().tasks, saved) })
        },
        getNeededRows(task)
      )
      return true
    } catch (error) {
      set({ tasks: get().tasks.filter((t) => t.id !== task.id) })
      showSaveError("Couldn't add the task. Please try again.", error)
      return false
    }
  })

  /**
   * Shows the update of several rows at once and saves it. Undoes the fields again if the server refuses it.
   * After a restart a row can be missing here that the server has. The change is sent all the same.
   */
  const updateMany = durable(
    'tasks.update',
    async (ids: string[], updates: Partial<Task>, errorMessage: string): Promise<boolean> => {
      const before = new Map(get().tasks.filter((t) => ids.includes(t.id)).map((t) => [t.id, t]))

      const optimistic = { ...updates, updated_at: new Date().toISOString() }
      set({ tasks: get().tasks.map((t) => (before.has(t.id) ? { ...t, ...optimistic } : t)) })
      if (!isSupabaseConfigured) return true

      try {
        await enqueueWrite(
          ids.map(taskKey),
          async () => {
            for (const batch of inBatches(ids)) {
              const saved = getSavedRows(
                await supabase.from('tasks').update(updates).in('id', batch).select('id, updated_at')
              )
              set({ tasks: withServerTimes(get().tasks, saved) })
            }
          },
          getNeededRows(updates)
        )
        return true
      } catch (error) {
        set({
          tasks: get().tasks.map((t) => {
            const original = before.get(t.id)
            return original ? revertFields(t, original, optimistic) : t
          }),
        })
        showSaveError(errorMessage, error)
        return false
      }
    }
  )

  /**
   * Deletes for good. `isFromBin` spares what is not in the bin any more: the other person can restore something
   * before this arrives at the server, which takes hours without a connection.
   */
  const deleteMany = durable('tasks.delete', async (ids: string[], errorMessage: string, isFromBin = false) => {
    if (ids.length === 0) return
    markDeleted(ids)
    const removed = get().tasks.filter((t) => ids.includes(t.id))
    set({
      tasks: get().tasks.filter((t) => !ids.includes(t.id)),
      selectedTaskId: ids.includes(get().selectedTaskId ?? '') ? null : get().selectedTaskId,
    })
    if (!isSupabaseConfigured) return

    const gone = new Set<string>()
    const send = (batch: string[]) => {
      const request = supabase.from('tasks').delete().in('id', batch)
      return (isFromBin ? request.not('deleted_at', 'is', null) : request).select('id')
    }
    try {
      const restored = await enqueueWrite(ids.map(taskKey), () =>
        deleteForGood<Task>(ids, gone, send, (batch) => supabase.from('tasks').select('*').in('id', batch))
      )
      if (restored.length === 0) return
      unmarkDeleted(restored.map((t) => t.id))
      set({ tasks: withNewRows(restored) })
      tellAboutRestored()
    } catch (error) {
      unmarkDeleted(ids.filter((id) => !gone.has(id)))
      set({ tasks: [...get().tasks, ...removed.filter((t) => !gone.has(t.id))] })
      showSaveError(errorMessage, error)
    }
  })

  /** True if this device or an earlier attempt completed the task, false if the other person was faster. */
  const completeIfOpen = async (id: string, completed: Partial<Task>): Promise<boolean> => {
    const updated = getData(
      await supabase.from('tasks').update(completed).eq('id', id).eq('is_completed', false).select('id, updated_at')
    )
    set({ tasks: withServerTimes(get().tasks, updated) })
    if (updated.length > 0) return true
    // The answer to an earlier attempt may have been lost
    const own = getData(await supabase.from('tasks').select('id').eq('id', id).eq('completed_at', completed.completed_at!))
    return own.length > 0
  }

  /** Complete a repeating task and put its next copy, with unchecked subtasks, in the list. */
  const completeRepeatingTask = durable(
    'tasks.completeRepeating',
    async (id: string, completed: Partial<Task>, nextRows: Task[]) => {
      const task = get().tasks.find((t) => t.id === id)
      const nextIds = nextRows.map((r) => r.id)
      repeats.set(id, { rule: nextRows[0].recurrence_rule, copyIds: nextIds })
      set({ tasks: withNewRows(nextRows).map((t) => (t.id === id ? { ...t, ...completed } : t)) })
      if (!isSupabaseConfigured) return

      try {
        const wasFirst = await enqueueWrite([id, ...nextIds].map(taskKey), async () => {
          const inserted = await insertRows(nextRows)
          try {
            if (!(await completeIfOpen(id, completed))) return false
          } catch (error) {
            // Do not leave two open copies behind
            if (!isTemporary(error)) await supabase.from('tasks').delete().in('id', nextIds)
            throw error
          }
          set({ tasks: withServerTimes(get().tasks, inserted) })
          return true
        })
        if (wasFirst) return
      } catch (error) {
        repeats.delete(id)
        set({
          tasks: get()
            .tasks.filter((t) => !nextIds.includes(t.id))
            .map((t) => (t.id === id && task ? revertFields(t, task, completed) : t)),
        })
        showSaveError("Couldn't complete the task. Please try again.", error)
        return
      }
      // The other person completed it before, and their next copy counts, unless there is new work in this one
      repeats.delete(id)
      const title = orUntitled(nextRows[0].title)
      const own = getWithSubtasks(nextIds[0]) // nothing if the tick was taken back meanwhile
      if (isUntouched(own, nextIds)) {
        await deleteMany(nextIds, `Couldn't finish "${title}". It may be in your list twice.`)
      } else if (own.length > 0) {
        showToast({ message: `You both finished "${title}". The next one is there twice, because you have changed yours.` })
      }
      await get().fetchTasks()
    }
  )

  /**
   * Reopens a repeating task and takes its next copy back. The other person can work on that copy before this arrives
   * at the server. Then it stays, and the rule stays with it.
   */
  const takeBackRepeat = durable(
    'tasks.takeBackRepeat',
    async (id: string, reopened: Partial<Task>, copyIds: string[]) => {
      const before = get().tasks
      const optimistic = { ...reopened, updated_at: new Date().toISOString() }
      markDeleted(copyIds)
      set({
        tasks: before.filter((t) => !copyIds.includes(t.id)).map((t) => (t.id === id ? { ...t, ...optimistic } : t)),
        selectedTaskId: copyIds.includes(get().selectedTaskId ?? '') ? null : get().selectedTaskId,
      })
      if (!isSupabaseConfigured) return

      /** Shows the next copy again. `fields` take the place of what was changed in the reopened task. */
      const putBack = (copy: Task[], fields: Partial<Task>) => {
        unmarkDeleted(copyIds)
        set({ tasks: withNewRows(copy).map((t) => (t.id === id ? revertFields(t, { ...t, ...fields }, optimistic) : t)) })
      }
      const [nextId] = copyIds
      try {
        const kept = await enqueueWrite([id, ...copyIds].map(taskKey), async () => {
          const copy = getData(await supabase.from('tasks').select('*').or(`id.eq.${nextId},parent_task_id.eq.${nextId}`))
          // If there is nothing, an earlier attempt or the other person has deleted it
          const isKept = copy.length > 0 && !isUntouched(copy, copyIds)
          const fields = isKept ? { ...reopened, recurrence_rule: null } : reopened
          const saved = getSavedRows(await supabase.from('tasks').update(fields).eq('id', id).select('id, updated_at'))
          set({ tasks: withServerTimes(get().tasks, saved) })
          if (isKept) return copy
          getData(await supabase.from('tasks').delete().eq('id', nextId).select('id')) // with its subtasks
          return []
        })
        if (kept.length === 0) return
        putBack(kept, { recurrence_rule: null })
        showToast({ message: 'The next one was changed in the meantime, so it was not taken back.' })
      } catch (error) {
        repeats.set(id, { rule: reopened.recurrence_rule ?? null, copyIds })
        putBack(before.filter((t) => copyIds.includes(t.id)), before.find((t) => t.id === id) ?? {})
        showSaveError("Couldn't reopen the task. Please try again.", error)
      }
    }
  )

  const reopenTask = async (id: string) => {
    const reopened: Partial<Task> = { is_completed: false, completed_at: null }
    const repeat = repeats.get(id)
    repeats.delete(id)
    if (repeat && isUntouched(getWithSubtasks(repeat.copyIds[0]), repeat.copyIds)) {
      await takeBackRepeat(id, { ...reopened, recurrence_rule: repeat.rule }, repeat.copyIds)
    } else {
      await get().updateTask(id, reopened)
    }
  }

  return {
    tasks: [],
    hasLoaded: false,
    hasFailed: false,
    selectedTaskId: null,

    fetchTasks: shareRunning(async () => {
      if (!isSupabaseConfigured) {
        if (!get().hasLoaded) set({ tasks: DEMO_TASKS, hasLoaded: true })
        return
      }
      const before = rememberRows(get().tasks, isPending)
      try {
        const rows = await fetchAllRows<Task>((last) =>
          supabase.from('tasks').select('*').gt('id', last?.id ?? FIRST_ID).order('id').limit(PAGE_SIZE)
        )
        set({ tasks: reconcileRows(rows, get().tasks, before, isPending), hasLoaded: true, hasFailed: false })
        setServerReachable(true)
      } catch (error) {
        setServerReachable(!isTemporary(error))
        const { hasLoaded, hasFailed, retryLoad } = get()
        if (!hasLoaded) set({ hasFailed: true })
        showLoadError("Couldn't load your tasks.", error, hasLoaded || hasFailed, retryLoad)
      }
    }),

    retryLoad: () => {
      set({ hasFailed: false })
      void get().fetchTasks()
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
      return (await insertTask(newTask)) ? newTask : null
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

      const completed: Partial<Task> = { is_completed: true, completed_at: getUniqueTime() }
      const subtasks = get().tasks.filter((t) => t.parent_task_id === id && t.deleted_at === null)
      const nextRows = buildNextOccurrence(task, subtasks, getTodayDateString())
      if (nextRows.length === 0) {
        await get().updateTask(id, completed)
        return
      }

      // The next copy carries the rule on
      const saving = completeRepeatingTask(id, { ...completed, recurrence_rule: null }, nextRows)
      showToast({
        message: `Done. The next one is due ${formatDate(nextRows[0].due_date)}.`,
        action: {
          label: 'Undo',
          onClick: () => {
            if (get().tasks.some((t) => t.id === id && t.is_completed)) void get().toggleComplete(id)
          },
        },
      })
      await saving
    },

    toggleToday: async (id) => {
      const task = get().tasks.find((t) => t.id === id)
      if (!task) return
      const today = getTodayDateString()
      if (!isInTodayView(task, today)) {
        await get().updateTask(id, { is_my_day_date: today })
        return
      }
      // A task that is due today is on the page as well, so that date has to go, too
      const noLongerDue = isToday(task.due_date, today) ? { due_date: null } : {}
      await get().updateTask(id, { is_my_day_date: null, ...noLongerDue })
    },

    softDeleteTask: async (id) => {
      const subtaskIds = get()
        .tasks.filter((t) => t.parent_task_id === id && t.deleted_at === null)
        .map((t) => t.id)
      if (get().selectedTaskId === id) set({ selectedTaskId: null })

      const saving = updateMany(
        [id, ...subtaskIds],
        { deleted_at: new Date().toISOString() },
        "Couldn't delete the task, so it is back in your list."
      )
      showToast({
        message: 'Moved to the Recycle Bin.',
        action: { label: 'Undo', onClick: () => void get().restoreTask(id) },
      })
      await saving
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
      await deleteMany([id, ...subtaskIds], "Couldn't delete the task. It is still in the bin.", true)
    },

    emptyTasksRecycleBin: async () => {
      const ids = get()
        .tasks.filter((t) => t.deleted_at !== null)
        .map((t) => t.id)
      await deleteMany(ids, "Couldn't empty the bin.", true)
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
      (events) => set({ tasks: applyRealtimeEvents(get().tasks, events, isPending) }),
      isPending,
      (id) => waitForWrites(taskKey(id))
    ),

    reset: () => {
      repeats.clear()
      forgetDeleted()
      set({ tasks: [], hasLoaded: false, hasFailed: false, selectedTaskId: null })
    },
  }
})

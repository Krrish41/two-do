import type { User } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Task } from '../lib/database.types'
import { getTodayDateString } from '../lib/dates'
import { makeNote, makeTask } from '../lib/testData'
import { clearWrites, hasPendingWrites, retryWrites, waitForAllWrites } from '../lib/writeQueue'
import { useAuthStore } from './authStore'
import { useConnectionStore } from './connectionStore'
import { useNoteStore } from './noteStore'
import { useTaskStore } from './taskStore'
import { useToastStore } from './toastStore'

/** Answers of the fake database. Each test can make a table fail or fill it. */
const db = vi.hoisted(() => ({
  /** Tables that refuse every change */
  failing: new Set<string>(),
  /** No request gets an answer */
  offline: false,
  /** Tables that refuse a row because it exists already */
  taken: new Set<string>(),
  /** Id of a folder or tag that is deleted. Rows that point to it are refused. */
  deletedId: '',
  /** Rows that the other person has restored. They are not in the bin any more. */
  restored: [] as { id: string }[],
  /** The other person has completed every task already */
  isAllDone: false,
  writes: [] as string[],
  rows: {} as Record<string, { id: string }[]>,
  /** The lists are read at once, and arrive when this is done */
  listsArrive: null as Promise<void> | null,
}))

vi.mock('../lib/supabaseClient', () => {
  const from = (table: string) => {
    let isWrite = false
    let isSingle = false
    let pointsToDeleted = false
    let isDelete = false
    let isInBin = false
    let isForOpenOnes = false
    let added: { id: string }[] = []
    let ids: string[] = []
    const isWanted = ({ id }: { id: string }) => ids.includes(id)
    const answer = () => {
      if (db.offline) return { data: null, error: { message: 'Failed to fetch' }, status: 0 }
      if (isWrite && db.failing.has(table)) return { data: null, error: { message: 'refused' }, status: 403 }
      if (isWrite && db.taken.has(table)) return { data: null, error: { code: '23505', message: 'duplicate key' } }
      if (pointsToDeleted) return { data: null, error: { code: '23503', message: 'foreign key' } }
      if (isSingle) return { data: db.rows[table][0], error: null }
      if (isDelete) return { data: ids.filter((id) => !isInBin || !db.restored.some((row) => row.id === id)).map((id) => ({ id })), error: null }
      if (!isWrite && db.restored.some(isWanted)) return { data: db.restored.filter(isWanted), error: null }
      if (isForOpenOnes && db.isAllDone) return { data: [], error: null }
      const now = '2026-01-01T00:00:00.000Z'
      if (added.length > 0) return { data: added.map(({ id }) => ({ id, created_at: now, updated_at: now })), error: null }
      if (isWrite) return { data: [{ id: 'saved', updated_at: now }], error: null }
      return { data: db.rows[table] ?? [], error: null }
    }
    const write = (name: string) => (rows?: unknown) => {
      isWrite = true
      isDelete = name === 'delete'
      if (Array.isArray(rows)) added = rows
      pointsToDeleted = Boolean(db.deletedId) && JSON.stringify(rows ?? '').includes(`"${db.deletedId}"`)
      db.writes.push(`${name} ${table}`)
      return query
    }
    const query: Record<string, unknown> = {
      insert: write('insert'),
      update: write('update'),
      upsert: write('upsert'),
      delete: write('delete'),
      then: (resolve: (value: unknown) => void) => {
        const result = answer()
        if (isWrite || !db.listsArrive) resolve(result)
        else void db.listsArrive.then(() => resolve(result))
      },
    }
    for (const step of ['select', 'gt', 'or', 'match', 'order', 'limit']) query[step] = () => query
    query.eq = (column: string) => {
      isForOpenOnes ||= column === 'is_completed'
      return query
    }
    query.in = (_column: string, wanted: string[]) => {
      ids = wanted
      return query
    }
    query.not = () => {
      isInBin = true
      return query
    }
    query.single = () => {
      isSingle = true
      return query
    }
    return query
  }
  return { isSupabaseConfigured: true, supabase: { from } }
})

const makeTag = (id: string, name: string) => ({ id, name, color: '#A7C7E7' })
const makeFolder = (fields: { id: string; name: string; slug?: string; is_system?: boolean }) => ({
  slug: null,
  parent_folder_id: null,
  color: '',
  icon: '',
  is_system: false,
  created_by: null,
  created_at: '',
  ...fields,
})
const tasks = () => useTaskStore.getState()
const notes = () => useNoteStore.getState()
const findTask = (id: string) => tasks().tasks.find((t) => t.id === id)

beforeEach(() => {
  db.offline = false
  db.deletedId = ''
  db.restored = []
  db.isAllDone = false
  clearWrites()
  useConnectionStore.setState({ isServerReachable: true, waitingWrites: 0 })
  db.failing.clear()
  db.taken.clear()
  db.writes.length = 0
  db.rows = {}
  db.listsArrive = null
  tasks().reset()
  notes().reset()
  useToastStore.setState({ toast: null })
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('taskStore', () => {
  it('undoes a change that could not be saved and says so', async () => {
    useTaskStore.setState({ tasks: [makeTask({ id: 'a', title: 'Old' })] })
    db.failing.add('tasks')
    const saving = tasks().updateTask('a', { title: 'New' })
    expect(findTask('a')?.title).toBe('New')

    expect(await saving).toBe(false)
    expect(findTask('a')?.title).toBe('Old')
    expect(useToastStore.getState().toast?.tone).toBe('error')
  })

  it('takes a task that could not be added out of the list again', async () => {
    db.failing.add('tasks')
    expect(await tasks().addTask({ title: 'Lost' })).toBeNull()
    expect(tasks().tasks).toEqual([])
  })

  it('keeps a new task when its folder was deleted by the other person', async () => {
    db.deletedId = 'gone'
    expect(await tasks().addTask({ title: 'Stays', folder_id: 'gone' })).not.toBeNull()
    expect(tasks().tasks).toMatchObject([{ title: 'Stays' }])
    expect(await tasks().addTask({ title: 'Step', parent_task_id: 'gone' })).toBeNull()
  })

  it('takes a task off the Today page, also when it is there because it is due today', async () => {
    const today = getTodayDateString()
    useTaskStore.setState({
      tasks: [
        makeTask({ id: 'both', is_my_day_date: today, due_date: today }),
        makeTask({ id: 'due', due_date: today }),
        makeTask({ id: 'planned', is_my_day_date: today, due_date: '2099-01-01' }),
        makeTask({ id: 'later', due_date: '2099-01-01' }),
      ],
    })
    for (const id of ['both', 'due', 'planned', 'later']) await tasks().toggleToday(id)

    expect(findTask('both')).toMatchObject({ is_my_day_date: null, due_date: null })
    expect(findTask('due')).toMatchObject({ is_my_day_date: null, due_date: null })
    expect(findTask('planned')).toMatchObject({ is_my_day_date: null, due_date: '2099-01-01' })
    expect(findTask('later')).toMatchObject({ is_my_day_date: today, due_date: '2099-01-01' })
  })

  it('creates the next copy when a repeating task is completed', async () => {
    useTaskStore.setState({ tasks: [makeTask({ id: 'a', recurrence_rule: 'DAILY', due_date: '2026-01-01' })] })
    await tasks().toggleComplete('a')
    expect(findTask('a')).toMatchObject({ is_completed: true, recurrence_rule: null })
    const open = tasks().tasks.filter((t) => !t.is_completed)
    expect(open).toHaveLength(1)
    expect(open[0].recurrence_rule).toBe('DAILY')
  })

  it('takes the next copy back when a repeating task is unticked, but not once it was changed', async () => {
    const repeating = makeTask({ id: 'a', recurrence_rule: 'DAILY', due_date: '2026-01-01' })
    const openTasks = () => tasks().tasks.filter((t) => !t.is_completed)
    useTaskStore.setState({ tasks: [repeating] })
    await Promise.all([tasks().toggleComplete('a'), tasks().toggleComplete('a')])
    expect(openTasks()).toMatchObject([{ id: 'a', recurrence_rule: 'DAILY' }])
    expect(tasks().tasks).toHaveLength(1)

    await tasks().toggleComplete('a')
    const [next] = openTasks()
    useTaskStore.setState({
      tasks: tasks().tasks.map((t) => (t.id === next.id ? { ...t, title: 'Changed', updated_at: 'later' } : t)),
    })
    await tasks().toggleComplete('a')
    expect(openTasks().map((t) => t.recurrence_rule).sort()).toEqual(['DAILY', null])
  })

  it.each([
    ['changed', ([next, step]: Task[]) => [{ ...next, title: 'Changed', updated_at: 'later' }, step]],
    ['given a subtask', ([next, step]: Task[]) => [next, step, makeTask({ id: 'new', parent_task_id: next.id })]],
    ['taken a subtask from', ([next]: Task[]) => [next]],
  ])('does not take back a next copy that the other person has %s, also when only the server knows it', async (_what, work) => {
    const daily = makeTask({ id: 'a', recurrence_rule: 'DAILY', due_date: '2026-01-01' })
    for (const isKnownHere of [true, false]) {
      useTaskStore.setState({ tasks: [daily, makeTask({ id: 'b', parent_task_id: 'a' })] })
      await tasks().toggleComplete('a')
      const theirs = work(tasks().tasks.filter((t) => !['a', 'b'].includes(t.id)))
      if (isKnownHere) useTaskStore.setState({ tasks: [...theirs, findTask('a')!, findTask('b')!] })
      else db.rows = { tasks: theirs }
      db.writes.length = 0
      await tasks().toggleComplete('a')
      expect(findTask('a')).toMatchObject({ is_completed: false, recurrence_rule: null })
      expect(tasks().tasks).toEqual(expect.arrayContaining(theirs))
      expect(tasks().tasks).toHaveLength(theirs.length + 2)
      expect(db.writes).toEqual(['update tasks'])

      // It is not taken for deleted either, so what changes in it later still arrives
      const later = { ...theirs[0], title: 'Later', updated_at: '2099-01-01T00:00:00.000Z' }
      tasks().receiveRealtimeTask({ eventType: 'UPDATE', new: later, old: null })
      expect(findTask(later.id)?.title).toBe('Later')
    }
    expect(useToastStore.getState().toast?.message).toContain('changed in the meantime')
  })

  it('shows a repeating task as done again when it cannot be reopened, and the next try works like the first', async () => {
    useTaskStore.setState({ tasks: [makeTask({ id: 'a', recurrence_rule: 'DAILY', due_date: '2026-01-01' })] })
    await tasks().toggleComplete('a')
    const before = tasks().tasks
    db.failing.add('tasks')
    await tasks().toggleComplete('a')
    expect(tasks().tasks).toHaveLength(before.length)
    expect(findTask('a')).toMatchObject({ is_completed: true, recurrence_rule: null })
    expect(useToastStore.getState().toast?.message).toContain("Couldn't reopen")

    db.failing.clear()
    await tasks().toggleComplete('a')
    expect(tasks().tasks).toMatchObject([{ id: 'a', is_completed: false, recurrence_rule: 'DAILY' }])
  })

  it('counts the next copy of the person who was faster, but loses nothing that was added to the own one', async () => {
    db.isAllDone = true
    const finish = async (meanwhile: (nextId: string) => unknown) => {
      useTaskStore.setState({ tasks: [makeTask({ id: 'a', recurrence_rule: 'DAILY', due_date: '2026-01-01' })] })
      db.writes.length = 0
      const ticking = tasks().toggleComplete('a')
      await Promise.all([ticking, meanwhile(tasks().tasks.find((t) => t.id !== 'a')!.id)])
      return { isDeleted: db.writes.includes('delete tasks'), message: useToastStore.getState().toast?.message }
    }
    const expectTwice = expect.stringContaining('there twice, because you have changed yours')
    expect(await finish(() => undefined)).toEqual({ isDeleted: true, message: expect.stringContaining('Done.') })
    expect(await finish((id) => tasks().addTask({ title: 'Step', parent_task_id: id }))).toEqual({ isDeleted: false, message: expectTwice })
    // Ticked and unticked before it could be sent
    expect(await finish(() => tasks().toggleComplete('a'))).toEqual({ isDeleted: true, message: expect.stringContaining('Done.') })
  })

  it('leaves one open task when completing a repeating one fails', async () => {
    useTaskStore.setState({ tasks: [makeTask({ id: 'a', recurrence_rule: 'DAILY' })] })
    db.failing.add('tasks')
    await tasks().toggleComplete('a')
    expect(tasks().tasks).toHaveLength(1)
    expect(findTask('a')).toMatchObject({ is_completed: false, recurrence_rule: 'DAILY' })
  })

  it('restores a task with the subtasks that went to the bin together with it', async () => {
    useTaskStore.setState({
      tasks: [
        makeTask({ id: 'a' }),
        makeTask({ id: 'b', parent_task_id: 'a' }),
        makeTask({ id: 'c', parent_task_id: 'a', deleted_at: '2026-01-01T00:00:00.000Z' }),
      ],
    })
    await tasks().softDeleteTask('a')
    expect(findTask('b')?.deleted_at).not.toBeNull()

    await tasks().restoreTask('a')
    expect(findTask('a')?.deleted_at).toBeNull()
    expect(findTask('b')?.deleted_at).toBeNull()
    expect(findTask('c')?.deleted_at).not.toBeNull()
  })
})

describe('refresh', () => {
  it('leaves every list as it is when the server has nothing new', async () => {
    const load = async () => {
      db.rows = {
        tasks: [makeTask({ id: 'a' })],
        notes: [makeNote({ id: 'n' })],
        folders: [makeFolder({ id: 'f', name: 'Trips' })],
        tags: [makeTag('t', 'work')],
        note_tags: [{ note_id: 'n', tag_id: 't' }] as never,
      }
      await Promise.all([tasks().fetchTasks(), notes().fetchNotes()])
      useAuthStore.getState().setAuthorizedUsers([{ id: 'me', display_name: 'Partner A', accent_color: '#C4AEF0' }])
      return [tasks().tasks, ...(['notes', 'savedTexts', 'folders', 'tags', 'noteTags'] as const).map((name) => notes()[name]), useAuthStore.getState().allUsers]
    }
    const before = await load()
    expect(before.every((list) => (Array.isArray(list) ? list.length : (list as Map<string, unknown>).size) === 1)).toBe(true)
    ;(await load()).forEach((list, i) => expect(list).toBe(before[i]))
  })

  it('finds out again who is who when the other person has signed in', () => {
    const both = ['me', 'you'].map((id) => ({ id, display_name: id, accent_color: '#C4AEF0' }))
    for (const id of ['me', 'you']) {
      useAuthStore.setState({ user: { id } as User })
      useAuthStore.getState().setAuthorizedUsers(both)
      expect(useAuthStore.getState().authorizedUser?.id).toBe(id)
      expect(useAuthStore.getState().partnerUser?.id).not.toBe(id)
    }
  })

  it('keeps a task and a tag that were added while it was loading', async () => {
    const link = { note_id: 'n', tag_id: 't' }
    db.rows = { tasks: [makeTask({ id: 'a' })], notes: [makeNote({ id: 'n' })], tags: [{ id: 't' }] }
    await Promise.all([tasks().fetchTasks(), notes().fetchNotes()])

    const loading = Promise.all([tasks().fetchTasks(), notes().fetchNotes()])
    const adding = Promise.all([tasks().addTask({ title: 'Meanwhile' }), notes().toggleNoteTag('n', 't')])
    await Promise.all([loading, adding])
    expect(tasks().tasks.map((t) => t.title)).toContain('Meanwhile')
    expect(notes().noteTags).toEqual([link])
  })

  it('takes nothing away and brings nothing back that was added or deleted here right before it', async () => {
    const deleted_at = '2026-01-01T00:00:00.000Z'
    db.rows = {
      tasks: [makeTask({ id: 'old-task', deleted_at })],
      notes: [makeNote({ id: 'old-note', deleted_at })],
      folders: [makeFolder({ id: 'old-folder', name: 'Old' })],
      tags: [makeTag('old-tag', 'old')],
    }
    const load = () => Promise.all([tasks().fetchTasks(), notes().fetchNotes()])
    await load()

    void tasks().addTask({ title: 'New' })
    void notes().addNote({ title: 'New' })
    notes().createFolder('New')
    notes().createTag('new')
    void tasks().deleteForeverTask('old-task')
    void notes().deleteForeverNote('old-note')
    void notes().deleteFolder('old-folder')
    void notes().deleteTag('old-tag')

    // The server has read the lists before it stores these changes, and the lists arrive last
    let arrive = () => {}
    db.listsArrive = new Promise((resolve) => (arrive = resolve))
    const loading = load()
    await waitForAllWrites()
    arrive()
    await loading
    expect(tasks().tasks.map((t) => t.title)).toEqual(['New'])
    expect(notes().notes.map((n) => n.title)).toEqual(['New'])
    expect(notes().folders.map((f) => f.name)).toEqual(['New'])
    expect(notes().tags.map((t) => t.name)).toEqual(['new'])
  })

  it('shows a row again that could not be deleted', async () => {
    db.rows = { tasks: [makeTask({ id: 'a' })], tags: [makeTag('t', 'work')], folders: [makeFolder({ id: 'f', name: 'Trips' })] }
    await Promise.all([tasks().fetchTasks(), notes().fetchNotes()])
    for (const table of ['tasks', 'tags', 'folders']) db.failing.add(table)
    await Promise.all([tasks().deleteForeverTask('a'), notes().deleteTag('t'), notes().deleteFolder('f')])
    useTaskStore.setState({ tasks: [] })
    useNoteStore.setState({ tags: [], folders: [] })
    await Promise.all([tasks().fetchTasks(), notes().fetchNotes()])
    expect([tasks().tasks, notes().tags, notes().folders].map((rows) => rows.length)).toEqual([1, 1, 1])
  })

  it('emptying the bin spares what the other person has restored in the meantime', async () => {
    const deleted_at = '2026-01-01T00:00:00.000Z'
    useTaskStore.setState({ tasks: ['a', 'b'].map((id) => makeTask({ id, deleted_at })) })
    useNoteStore.setState({ notes: ['c', 'd'].map((id) => makeNote({ id, deleted_at })) })
    const [task, note] = [makeTask({ id: 'b' }), makeNote({ id: 'd' })]
    db.restored = [task, note]
    await Promise.all([tasks().emptyTasksRecycleBin(), notes().emptyRecycleBin()])
    expect(tasks().tasks).toEqual([task])
    expect(notes().notes).toEqual([note])
    expect(notes().savedTexts.has('d')).toBe(true)
    expect(useToastStore.getState().toast?.message).toContain('in the meantime')

    // It can be deleted again like any other
    db.restored = []
    await Promise.all([tasks().deleteForeverTask('b'), notes().deleteForeverNote('d')])
    expect([...tasks().tasks, ...notes().notes]).toEqual([])
  })

  it('takes over what the other person removed', async () => {
    useTaskStore.setState({ tasks: [makeTask({ id: 'a' }), makeTask({ id: 'b' })] })
    useNoteStore.setState({ noteTags: [{ note_id: 'n', tag_id: 't' }] })
    db.rows = { tasks: [makeTask({ id: 'a' })] }
    await Promise.all([tasks().fetchTasks(), notes().fetchNotes()])
    expect(tasks().tasks.map((t) => t.id)).toEqual(['a'])
    expect(notes().noteTags).toEqual([])
  })
})

describe('without a connection', () => {
  it('a change stays, and is saved as soon as the connection is back', async () => {
    useTaskStore.setState({ tasks: [makeTask({ id: 'saved', title: 'Old' })] })
    db.offline = true
    const saving = tasks().updateTask('saved', { title: 'Written offline' })
    await vi.waitFor(() => expect(useConnectionStore.getState()).toMatchObject({ isServerReachable: false, waitingWrites: 1 }))
    expect(findTask('saved')?.title).toBe('Written offline')
    expect(useToastStore.getState().toast?.message).toContain('Your changes are kept')

    db.offline = false
    retryWrites()
    expect(await saving).toBe(true)
    expect(useConnectionStore.getState()).toMatchObject({ isServerReachable: true, waitingWrites: 0 })
  })

  it('a note waits for its new folder', async () => {
    db.offline = true
    useNoteStore.setState({ notes: [makeNote({ id: 'saved' })] })
    const folder = notes().createFolder('Trips')
    const moving = notes().updateNote('saved', { folder_id: folder.id })
    await vi.waitFor(() => expect(db.writes).toEqual(['upsert folders']))
    db.offline = false
    retryWrites()
    await moving
    expect(db.writes).toEqual(['upsert folders', 'upsert folders', 'update notes'])
  })

  it('a list that cannot be loaded again keeps what it has, without a message', async () => {
    useTaskStore.setState({ tasks: [makeTask({ id: 'a' })], hasLoaded: true })
    db.offline = true
    await tasks().fetchTasks()
    expect(tasks().tasks).toHaveLength(1)
    expect(useToastStore.getState().toast).toBeNull()
    expect(useConnectionStore.getState().isServerReachable).toBe(false)
  })

  it('nothing is sent any more after signing out', async () => {
    db.offline = true
    void tasks().addTask({ title: 'Mine' })
    await vi.waitFor(() => expect(useConnectionStore.getState().waitingWrites).toBe(1))
    db.offline = false
    db.writes.length = 0
    clearWrites()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(db.writes).toEqual([])
    expect(hasPendingWrites()).toBe(false)
  })
})

describe('live changes', () => {
  it('that arrive during an own save are applied afterwards', async () => {
    useTaskStore.setState({ tasks: [makeTask({ id: 'saved' })] })
    const saving = tasks().updateTask('saved', { priority: 3 })
    const theirs = makeTask({ id: 'saved', title: 'Renamed by the other one', priority: 3, updated_at: '2026-01-02T00:00:00.000Z' })
    tasks().receiveRealtimeTask({ eventType: 'UPDATE', new: theirs, old: null })
    expect(findTask('saved')?.title).toBe('Task saved')

    await saving
    await vi.waitFor(() => expect(findTask('saved')?.title).toBe('Renamed by the other one'))
  })
})

describe('noteStore', () => {
  it('uses the tag the other person created at the same moment, also for a link that was set already', async () => {
    db.taken.add('tags')
    db.rows = { tags: [makeTag('theirs', 'travel')] }
    useNoteStore.setState({ notes: [makeNote({ id: 'n' })] })
    await notes().toggleNoteTag('n', notes().createTag('Travel')!.id)
    expect(notes().tags.map((t) => t.id)).toEqual(['theirs'])
    expect(notes().noteTags).toEqual([{ note_id: 'n', tag_id: 'theirs' }])
  })

  it('finds the tag that counts by its name, and forgets a link to a deleted one without an error', async () => {
    db.deletedId = 'mine'
    db.rows = { tags: [makeTag('theirs', 'travel')] }
    useNoteStore.setState({ notes: [makeNote({ id: 'n' })], tags: [makeTag('mine', 'travel')] })
    await notes().toggleNoteTag('n', 'mine')
    expect(notes().tags.map((t) => t.id)).toEqual(['theirs'])
    expect(notes().noteTags).toEqual([{ note_id: 'n', tag_id: 'theirs' }])

    db.deletedId = 'gone'
    db.rows = { tags: [] }
    useNoteStore.setState({ tags: [makeTag('gone', 'work')], noteTags: [] })
    await notes().toggleNoteTag('n', 'gone')
    expect(notes().noteTags).toEqual([])
    expect(useToastStore.getState().toast).toBeNull()
  })

  it('puts everything back when a folder could not be deleted', async () => {
    useNoteStore.setState({ folders: [makeFolder({ id: 'f', name: 'Trips' })], notes: [makeNote({ id: 'n', folder_id: 'f' })] })
    useTaskStore.setState({ tasks: [makeTask({ id: 'a', folder_id: 'f' })] })
    db.failing.add('folders')

    const deleting = notes().deleteFolder('f')
    expect(notes().notes[0].folder_id).toBeNull()
    expect(findTask('a')?.folder_id).toBeNull()

    await deleting
    expect(notes().folders).toHaveLength(1)
    expect(notes().notes[0].folder_id).toBe('f')
    expect(findTask('a')?.folder_id).toBe('f')
  })

  it('gives a folder another name and icon, and the old ones back if that cannot be saved', async () => {
    const { id } = notes().createFolder(' Trvel ')
    const folder = () => notes().folders.find((f) => f.id === id)
    expect(folder()).toMatchObject({ name: 'Trvel', icon: 'folder' })
    await notes().updateFolder(id, { name: 'Travel', icon: 'plane' })
    expect(folder()).toMatchObject({ name: 'Travel', icon: 'plane' })

    db.failing.add('folders')
    await notes().updateFolder(id, { name: 'Work', icon: 'briefcase' })
    expect(folder()).toMatchObject({ name: 'Travel', icon: 'plane' })
    expect(useToastStore.getState().toast?.tone).toBe('error')
  })

  it('leads from a tag to all of its notes, also with a folder chosen before', () => {
    notes().setSelectedFolderId('some-folder')
    notes().setTagFilter('some-tag')
    expect(notes()).toMatchObject({ selectedTagIds: ['some-tag'], selectedFolderId: null })
  })

  it('never deletes the Bucket List', async () => {
    useNoteStore.setState({ folders: [makeFolder({ id: 'b', name: 'Bucket List', slug: 'bucket-list', is_system: true })] })
    await notes().deleteFolder('b')
    expect(notes().folders).toHaveLength(1)
    expect(db.writes).toEqual([])
  })

  it('creates each hashtag once and links it once', async () => {
    useNoteStore.setState({ notes: [makeNote({ id: 'n' })] })
    await notes().extractAndSyncTags('n', '#travel and #Travel')
    await notes().extractAndSyncTags('n', '#travel')
    expect(notes().tags.map((t) => t.name)).toEqual(['travel'])
    expect(notes().noteTags).toHaveLength(1)
  })

  it('takes "# Trip" for the tag "trip", and never makes one without a name', async () => {
    const trip = notes().createTag('trip')!
    expect(notes().createTag('# Trip ')).toEqual(trip)
    expect(notes().createTag(' # ')).toBeNull()
    await notes().updateTag(trip.id, { name: '#', color: '#000000' })
    expect(notes().tags).toMatchObject([{ name: 'trip', color: '#000000' }])
  })
})

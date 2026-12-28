import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeNote, makeTask } from '../lib/testData'
import { clearUnsavedText, hasUnsavedText, sendUnsavedText } from '../lib/unsavedText'
import { useNoteStore } from './noteStore'
import { useTaskStore } from './taskStore'
import { useToastStore } from './toastStore'

/** Answers of the fake database. Each test can make a table fail or fill it. */
const db = vi.hoisted(() => ({
  failing: new Set<string>(),
  /** Tables that refuse a row because it exists already */
  taken: new Set<string>(),
  writes: [] as string[],
  rows: {} as Record<string, { id: string }[]>,
}))

vi.mock('../lib/supabaseClient', () => {
  const from = (table: string) => {
    let isWrite = false
    let isSingle = false
    const answer = () => {
      if (isWrite && db.failing.has(table)) return { data: null, error: { message: 'offline' } }
      if (isWrite && db.taken.has(table)) return { data: null, error: { code: '23505', message: 'duplicate key' } }
      if (isSingle) return { data: db.rows[table][0], error: null }
      if (isWrite) return { data: [{ id: 'saved', updated_at: '2026-01-01T00:00:00.000Z' }], error: null }
      return { data: db.rows[table] ?? [], error: null }
    }
    const write = (name: string) => () => {
      isWrite = true
      db.writes.push(`${name} ${table}`)
      return query
    }
    const query: Record<string, unknown> = {
      insert: write('insert'),
      update: write('update'),
      upsert: write('upsert'),
      delete: write('delete'),
      then: (resolve: (value: unknown) => void) => resolve(answer()),
    }
    for (const step of ['select', 'eq', 'in', 'match', 'order', 'range']) query[step] = () => query
    query.single = () => {
      isSingle = true
      return query
    }
    return query
  }
  return { isSupabaseConfigured: true, supabase: { from } }
})

const makeTag = (id: string, name: string) => ({ id, name, color: '#A7C7E7' })
const tasks = () => useTaskStore.getState()
const notes = () => useNoteStore.getState()
const findTask = (id: string) => tasks().tasks.find((t) => t.id === id)

beforeEach(() => {
  db.failing.clear()
  db.taken.clear()
  clearUnsavedText()
  db.writes.length = 0
  db.rows = {}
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

  it('takes over what the other person removed', async () => {
    useTaskStore.setState({ tasks: [makeTask({ id: 'a' }), makeTask({ id: 'b' })] })
    useNoteStore.setState({ noteTags: [{ note_id: 'n', tag_id: 't' }] })
    db.rows = { tasks: [makeTask({ id: 'a' })] }
    await Promise.all([tasks().fetchTasks(), notes().fetchNotes()])
    expect(tasks().tasks.map((t) => t.id)).toEqual(['a'])
    expect(notes().noteTags).toEqual([])
  })
})

describe('text that could not be saved', () => {
  const noteText = () => notes().notes[0].title

  it('is kept and sent again', async () => {
    useNoteStore.setState({ notes: [makeNote({ id: 'n', title: 'Old' })] })
    db.failing.add('notes')
    expect(await notes().updateNote('n', { title: 'Written offline' })).toBe(false)
    expect(noteText()).toBe('Old')
    expect(hasUnsavedText()).toBe(true)

    db.failing.clear()
    sendUnsavedText()
    await vi.waitFor(() => expect(hasUnsavedText()).toBe(false))
    expect(noteText()).toBe('Written offline')
  })

  it('never replaces something newer that was saved since', async () => {
    useNoteStore.setState({ notes: [makeNote({ id: 'n', title: 'Old' })] })
    db.failing.add('notes')
    await notes().updateNote('n', { title: 'First try' })
    db.failing.clear()
    await notes().updateNote('n', { title: 'Newer' })
    sendUnsavedText()
    expect(noteText()).toBe('Newer')
    expect(hasUnsavedText()).toBe(false)
  })

  it('does not keep other failed changes, those are only undone', async () => {
    useTaskStore.setState({ tasks: [makeTask({ id: 'a', priority: 0 })] })
    db.failing.add('tasks')
    await tasks().updateTask('a', { priority: 3 })
    expect(hasUnsavedText()).toBe(false)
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
  it('uses the tag the other person created at the same moment', async () => {
    db.taken.add('tags')
    db.rows = { tags: [makeTag('theirs', 'travel')] }
    expect(await notes().createTag('Travel')).toMatchObject({ id: 'theirs' })
    expect(notes().tags.map((t) => t.id)).toEqual(['theirs'])
  })
  it('puts everything back when a folder could not be deleted', async () => {
    const folder = { id: 'f', name: 'Trips', slug: null, parent_folder_id: null, color: '', icon: '', is_system: false, created_by: null, created_at: '' }
    useNoteStore.setState({ folders: [folder], notes: [makeNote({ id: 'n', folder_id: 'f' })] })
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

  it('never deletes the Bucket List', async () => {
    const bucket = { id: 'b', name: 'Bucket List', slug: 'bucket-list', parent_folder_id: null, color: '', icon: '', is_system: true, created_by: null, created_at: '' }
    useNoteStore.setState({ folders: [bucket] })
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
})

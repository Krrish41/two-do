import type { Note, Task } from './database.types'

/** Rows for the tests. Only the fields a test cares about have to be given. */
export function makeTask(fields: Partial<Task> & { id: string }): Task {
  return {
    title: `Task ${fields.id}`,
    notes: null,
    parent_task_id: null,
    folder_id: null,
    due_date: null,
    is_my_day_date: null,
    priority: 0,
    is_completed: false,
    completed_at: null,
    recurrence_rule: null,
    position: 100,
    created_by: null,
    assigned_to: null,
    deleted_at: null,
    created_at: '2026-01-01T08:00:00.000Z',
    updated_at: '2026-01-01T08:00:00.000Z',
    ...fields,
  }
}

export function makeNote(fields: Partial<Note> & { id: string }): Note {
  return {
    title: `Note ${fields.id}`,
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
    color: '#E4DBF7',
    folder_id: null,
    is_pinned: false,
    deleted_at: null,
    created_by: null,
    created_at: '2026-01-01T08:00:00.000Z',
    updated_at: '2026-01-01T08:00:00.000Z',
    ...fields,
  }
}

import { addDays } from 'date-fns'
import type { Folder, Note, NoteTag, Tag, Task } from './database.types'
import { toDateString } from './dates'

// Sample content for demo mode (no Supabase credentials). It lives in memory only, and all of it is made up.

const A = 'demo-user-1'
const B = 'demo-user-2'
const day = (fromToday: number) => toDateString(addDays(new Date(), fromToday))
const moment = (daysAgo: number) => addDays(new Date(), -daysAgo).toISOString()
const today = day(0)

const folder = (id: string, name: string, icon: string, color: string, more: Partial<Folder> = {}): Folder => ({
  id, name, icon, color, slug: null, parent_folder_id: null, is_system: false, created_by: null, created_at: moment(9), ...more,
})

export const DEMO_FOLDERS: Folder[] = [
  folder('folder-bucket-list', 'Bucket List', '💕', '#E86FA0', { slug: 'bucket-list', is_system: true }),
  folder('folder-home', 'Home', 'home', '#10B981'),
  folder('folder-trips', 'Trips', 'plane', '#3B82F6'),
  folder('folder-work', 'Projects', 'briefcase', '#F59E0B'),
]

let taskCount = 0
const task = (title: string, created_by: string, more: Partial<Task> = {}): Task => {
  taskCount++
  return {
    id: `demo-task-${taskCount}`, title, notes: null, parent_task_id: null, folder_id: null, due_date: null, is_my_day_date: null,
    priority: 0, is_completed: false, completed_at: null, recurrence_rule: null, position: taskCount * 100, created_by,
    assigned_to: created_by, deleted_at: null, created_at: moment(3), updated_at: moment(1), ...more,
  }
}
const forToday = { is_my_day_date: today, due_date: today }

export const DEMO_TASKS: Task[] = [
  task('Water the plants', A, { ...forToday, folder_id: 'folder-home', recurrence_rule: 'WEEKLY' }),
  task('Buy the train tickets', B, { ...forToday, folder_id: 'folder-trips', priority: 3, notes: 'Two seats by the window.' }),
  task('Book a table for Saturday', B, { ...forToday, priority: 2 }),
  task('Return the library books', A, { due_date: day(-1), priority: 1 }),
  task('Pack for the mountains', A, { due_date: day(3), folder_id: 'folder-trips', priority: 1 }),
  task('Repair the bicycle light', B, { due_date: day(5), folder_id: 'folder-home' }),
  task('Choose photos for the album', A, { folder_id: 'folder-work', priority: 1 }),
  task('Compare internet plans', B, { due_date: day(9), folder_id: 'folder-work', notes: 'The contract ends next month.' }),
  task('Find a birthday present for Mia', A, { due_date: day(12), priority: 2 }),
  task('Call the electrician', B, { ...forToday, folder_id: 'folder-home', is_completed: true, completed_at: moment(0) }),
  task('See the northern lights', B, { folder_id: 'folder-bucket-list', priority: 2 }),
  task('Cook ramen from scratch', A, { folder_id: 'folder-bucket-list', priority: 1 }),
  task('Head torches', A, { parent_task_id: 'demo-task-5', is_completed: true, completed_at: moment(1) }),
  task('Rain jackets', B, { parent_task_id: 'demo-task-5' }),
]

const text = (value: string) => ({ type: 'paragraph', content: [{ type: 'text', text: value }] })
const checklist = (...items: [string, boolean][]) => ({
  type: 'taskList',
  content: items.map(([value, checked]) => ({ type: 'taskItem', attrs: { checked }, content: [text(value)] })),
})
const note = (id: string, title: string, color: string, created_by: string, daysAgo: number, content: object[], more: Partial<Note> = {}): Note => ({
  id, title, color, created_by, content: { type: 'doc', content } as Note['content'], folder_id: null, is_pinned: false,
  deleted_at: null, created_at: moment(daysAgo + 2), updated_at: moment(daysAgo), ...more,
})

export const DEMO_NOTES: Note[] = [
  note('demo-note-1', 'Mountain weekend', '#E4DBF7', A, 0, [
    text('The train leaves at 8:10.'),
    checklist(['Book the cabin', true], ['Warm jackets', false], ['Camera and batteries', false]),
  ], { folder_id: 'folder-trips', is_pinned: true }),
  note('demo-note-2', 'Recipes to try', '#FBDDEA', B, 1, [
    text('Ramen from scratch, lemon cake, and the pasta with roasted peppers.'),
  ], { is_pinned: true }),
  note('demo-note-3', 'Films for rainy days', '#D6E8FF', A, 2, [text('Two each, and no one may look up the ending.')]),
  note('demo-note-4', 'Balcony plan', '#D9F5E3', B, 3, [
    text('Herbs on the left, tomatoes where the sun stays longest.'),
    checklist(['Measure the boxes', true], ['Buy soil', false]),
  ], { folder_id: 'folder-home' }),
  note('demo-note-5', 'Gift ideas', 'rgba(255,255,255,0.4)', A, 4, [text('A puzzle with a thousand pieces, a tea tin, concert tickets.')]),
]

export const DEMO_TAGS: Tag[] = [
  { id: 'tag-1', name: 'trip', color: '#3B82F6' },
  { id: 'tag-2', name: 'food', color: '#10B981' },
  { id: 'tag-3', name: 'home', color: '#EC4899' },
]

export const DEMO_NOTE_TAGS: NoteTag[] = [
  { note_id: 'demo-note-1', tag_id: 'tag-1' },
  { note_id: 'demo-note-2', tag_id: 'tag-2' },
  { note_id: 'demo-note-4', tag_id: 'tag-3' },
]

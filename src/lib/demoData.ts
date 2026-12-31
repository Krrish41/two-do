import type { Folder, Note, NoteTag, Tag, Task } from './database.types'
import { getTodayDateString } from './dates'

// Sample content for demo mode (no Supabase credentials). It lives in memory only.

const now = new Date().toISOString()
const today = getTodayDateString()

export const DEMO_TASKS: Task[] = [
  {
    id: 'demo-task-1',
    title: 'Review product roadmap & sprint goals',
    notes: 'Make sure our tasks align and check database performance.',
    parent_task_id: null,
    folder_id: 'folder-work',
    due_date: today,
    is_my_day_date: today,
    priority: 3,
    is_completed: false,
    completed_at: null,
    recurrence_rule: 'WEEKLY',
    position: 100,
    created_by: 'demo-user-1',
    assigned_to: 'demo-user-1',
    deleted_at: null,
    created_at: now,
    updated_at: now,
  },
  {
    id: 'demo-task-2',
    title: 'Plan mountain hike and hot spring trip',
    notes: 'Pack hiking boots, warm fleece, and camera.',
    parent_task_id: null,
    folder_id: 'folder-bucket-list',
    due_date: null,
    is_my_day_date: null,
    priority: 2,
    is_completed: false,
    completed_at: null,
    recurrence_rule: null,
    position: 200,
    created_by: 'demo-user-2',
    assigned_to: 'demo-user-2',
    deleted_at: null,
    created_at: now,
    updated_at: now,
  },
  {
    id: 'demo-task-3',
    title: 'Try cooking authentic ramen recipe from scratch',
    notes: 'Make 12-hour pork tonkotsu broth with fresh noodles.',
    parent_task_id: null,
    folder_id: 'folder-bucket-list',
    due_date: null,
    is_my_day_date: null,
    priority: 1,
    is_completed: false,
    completed_at: null,
    recurrence_rule: null,
    position: 300,
    created_by: 'demo-user-1',
    assigned_to: null,
    deleted_at: null,
    created_at: now,
    updated_at: now,
  },
]

export const DEMO_FOLDERS: Folder[] = [
  {
    id: 'folder-bucket-list',
    name: 'Bucket List',
    slug: 'bucket-list',
    parent_folder_id: null,
    color: '#E86FA0',
    icon: '💕',
    is_system: true,
    created_by: null,
    created_at: now,
  },
  {
    id: 'folder-work',
    name: 'Projects',
    slug: null,
    parent_folder_id: null,
    color: '#9B7EDC',
    icon: '🚀',
    is_system: false,
    created_by: null,
    created_at: now,
  },
  {
    id: 'folder-personal',
    name: 'Personal & Ideas',
    slug: null,
    parent_folder_id: null,
    color: '#6FA8DC',
    icon: '✨',
    is_system: false,
    created_by: null,
    created_at: now,
  },
]

export const DEMO_NOTES: Note[] = [
  {
    id: 'demo-note-1',
    title: 'Two-Do Features #roadmap #design',
    content: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Tasks and notes for two, with folders, tags, colors and a dark theme.' },
          ],
        },
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: true },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Changes appear for both at once' }] }],
            },
            {
              type: 'taskItem',
              attrs: { checked: true },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Recycle Bin with restore' }] }],
            },
            {
              type: 'taskItem',
              attrs: { checked: true },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A #word in the title becomes a tag' }] }],
            },
          ],
        },
      ],
    },
    color: '#E4DBF7',
    folder_id: 'folder-work',
    is_pinned: true,
    deleted_at: null,
    created_by: 'demo-user-1',
    created_at: now,
    updated_at: now,
  },
  {
    id: 'demo-note-2',
    title: 'Weekend Getaway & Stargazing #bucketlist',
    content: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Cozy cabin trip with hot cocoa, telescope stargazing, and polaroid photos.' }],
        },
      ],
    },
    color: '#D6E8FF',
    folder_id: 'folder-bucket-list',
    is_pinned: true,
    deleted_at: null,
    created_by: 'demo-user-2',
    created_at: now,
    updated_at: now,
  },
]

export const DEMO_TAGS: Tag[] = [
  { id: 'tag-1', name: 'roadmap', color: '#B79CF0' },
  { id: 'tag-2', name: 'design', color: '#8FC1F0' },
  { id: 'tag-3', name: 'bucketlist', color: '#F4A0C6' },
]

export const DEMO_NOTE_TAGS: NoteTag[] = [
  { note_id: 'demo-note-1', tag_id: 'tag-1' },
  { note_id: 'demo-note-1', tag_id: 'tag-2' },
  { note_id: 'demo-note-2', tag_id: 'tag-3' },
]

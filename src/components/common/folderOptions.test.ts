import { describe, expect, it } from 'vitest'
import type { Folder } from '../../lib/database.types'
import { getFolderIcon } from './FolderIconRenderer'
import { getFolderOptions } from './folderOptions'

const makeFolder = (fields: Partial<Folder> & { id: string }): Folder => ({
  name: `Folder ${fields.id}`,
  slug: null,
  parent_folder_id: null,
  color: '#C4AEF0',
  icon: 'folder',
  is_system: false,
  created_by: null,
  created_at: '2026-01-01T08:00:00.000Z',
  ...fields,
})

const FOLDERS = [
  makeFolder({ id: 'work' }),
  makeFolder({ id: 'dreams', name: 'Bucket List', slug: 'bucket-list', icon: '💕', is_system: true }),
]

describe('getFolderOptions', () => {
  const labels = (currentFolderId?: string | null) => getFolderOptions(FOLDERS, currentFolderId).map((o) => o.label)

  it('names the Bucket List only for something that lies in it', () => {
    expect(labels('dreams')).toEqual(['No Folder', 'Bucket List', 'Folder work'])
    for (const other of ['work', null, undefined]) expect(labels(other)).toEqual(['No Folder', 'Folder work'])
  })
})

describe('getFolderIcon', () => {
  it('knows the icon that the database gives the Bucket List', () => {
    expect(getFolderIcon('💕').id).toBe('heart')
  })
})

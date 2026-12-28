import type { AuthorizedUser, Folder, NoteTag, Note, Tag, Task } from './database.types'
import type { SavedText } from '../stores/noteStore'

/**
 * What the server last sent, kept in the browser's database on this device. The app starts with it and does not
 * have to wait for the server. It is deleted when the person signs out.
 */
export interface LocalCopy {
  users: AuthorizedUser[]
  tasks: Task[]
  /** Without their text, which is in `texts` */
  notes: Omit<Note, 'content'>[]
  texts: Map<string, SavedText>
  folders: Folder[]
  tags: Tag[]
  noteTags: NoteTag[]
}

const DATABASE = 'two-do'
/** Raise this when the form of the rows changes. The old copy is dropped then. */
const VERSION = 1
const STORE = 'copy'
const OWNER = 'owner'
/** Some browsers never answer the first request to their database */
const MAX_READ_MS = 1000

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (db.objectStoreNames.contains(STORE)) db.deleteObjectStore(STORE)
      db.createObjectStore(STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('The copy is in use by an older version of the app'))
  })
}

async function run(mode: IDBTransactionMode, work: (store: IDBObjectStore) => void): Promise<void> {
  const db = await open()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
      work(transaction.objectStore(STORE))
    })
  } finally {
    db.close()
  }
}

async function read(userId: string): Promise<LocalCopy | null> {
  const found = new Map<string, unknown>()
  await run('readonly', (store) => {
    const request = store.openCursor()
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) return
      found.set(String(cursor.key), cursor.value)
      cursor.continue()
    }
  })
  if (found.get(OWNER) !== userId) return null
  // justified: only `writeLocalCopy` fills this store, and the version number guards its form
  return Object.fromEntries(found) as unknown as LocalCopy
}

/** Resolves to null if there is no copy for this person, or if the browser does not let the app keep one. */
export async function readLocalCopy(userId: string): Promise<LocalCopy | null> {
  const tooSlow = new Promise<null>((resolve) => setTimeout(() => resolve(null), MAX_READ_MS))
  try {
    return await Promise.race([read(userId), tooSlow])
  } catch (error) {
    console.warn('The copy on this device could not be read:', error)
    return null
  }
}

/** Stores the given tables. The first time, `tables` has to contain all of them. */
export async function writeLocalCopy(userId: string, tables: Partial<LocalCopy>): Promise<void> {
  await run('readwrite', (store) => {
    store.put(userId, OWNER)
    Object.entries(tables).forEach(([name, rows]) => store.put(rows, name))
  })
}

export async function deleteLocalCopy(): Promise<void> {
  try {
    await run('readwrite', (store) => store.clear())
  } catch {
    // Nothing was kept here
  }
}

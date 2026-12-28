import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearOutbox, closeOutbox, dropUnsent, durable, keepUnsent, onReplay, openOutbox } from './outbox'

const NEVER = new Promise<never>(() => {})

/** Like in the browser, the stored names are the keys of the object itself. */
function makeStorage(): Storage {
  const methods = {
    getItem(this: Record<string, string>, key: string) {
      return this[key] ?? null
    },
    setItem(this: Record<string, string>, key: string, value: string) {
      this[key] = value
    },
    removeItem(this: Record<string, string>, key: string) {
      delete this[key]
    },
  }
  return Object.create(methods) as Storage
}
const stored = () => Object.keys(localStorage).length

/** The app is closed and opened again, and nothing of what was on its way arrives any more. */
const restart = (userId = 'me') => {
  closeOutbox()
  return openOutbox(userId)()
}

beforeEach(() => vi.stubGlobal('localStorage', makeStorage()))
afterEach(() => {
  closeOutbox()
  vi.unstubAllGlobals()
})

describe('durable', () => {
  it('forgets a change once it is settled, also when it was refused', async () => {
    openOutbox('me')
    await durable('test.save', async () => 'saved')()
    await expect(durable('test.refuse', async () => Promise.reject(new Error('refused')))()).rejects.toThrow('refused')
    expect(stored()).toBe(0)
  })

  it('makes unsettled changes again after a restart, in the same order', async () => {
    let answer: Promise<unknown> = NEVER
    const run = vi.fn((_title: string, _priority: number) => answer)
    const save = durable('test.save', run)
    openOutbox('me')
    void save('first', 1)
    void save('second', 2)
    run.mockClear()

    answer = Promise.resolve()
    void restart()
    expect(run.mock.calls).toEqual([['first', 1], ['second', 2]])
    await vi.waitFor(() => expect(stored()).toBe(0))
  })

  it('leaves the changes of another person alone', () => {
    const run = vi.fn(() => NEVER)
    openOutbox('me')
    void durable('test.save', run)()
    run.mockClear()
    void restart('someone else')
    expect(run).not.toHaveBeenCalled()
    void restart('me')
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('writes nothing down while nobody is signed in', () => {
    void durable('test.save', () => NEVER)()
    expect(stored()).toBe(0)
  })

  it('still sends the change when the storage is full', async () => {
    openOutbox('me')
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    expect(await durable('test.save', async () => 'saved')()).toBe('saved')
  })
})

describe('keepUnsent', () => {
  it('keeps only the latest version of a text, until it is dropped', () => {
    const resume = vi.fn(async () => {})
    onReplay('test.text', resume)
    openOutbox('me')
    keepUnsent('note', 'test.text', ['M'])
    keepUnsent('note', 'test.text', ['Monday'])
    void restart()
    expect(resume.mock.calls).toEqual([['Monday']])
    expect(stored()).toBe(1)
    dropUnsent('note')
    expect(stored()).toBe(0)
  })
})

it('clearOutbox leaves nothing behind', () => {
  openOutbox('me')
  void durable('test.save', () => NEVER)()
  keepUnsent('note', 'test.text', [])
  clearOutbox()
  expect(stored()).toBe(0)
})

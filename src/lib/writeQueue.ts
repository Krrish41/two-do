/**
 * Runs writes to the same row one after another.
 *
 * Without this, an edit made while the row's INSERT is still on its way reaches the database first,
 * matches no row and is lost without an error. It also tells the realtime code which rows still have
 * local changes on the way, so an older server copy does not overwrite them.
 */
const tails = new Map<string, Promise<void>>()

export function enqueueWrite<T>(keys: string[], write: () => Promise<T>): Promise<T> {
  const earlier = Promise.all(keys.map((key) => tails.get(key)))
  const result = earlier.then(write)

  const tail = result.then(
    () => undefined,
    () => undefined
  )
  keys.forEach((key) => tails.set(key, tail))
  void tail.then(() => {
    keys.forEach((key) => {
      if (tails.get(key) === tail) tails.delete(key)
    })
  })

  return result
}

export function hasPendingWrite(key: string): boolean {
  return tails.has(key)
}

/** Resolves when no write to this row is on the way any more. */
export async function waitForWrites(key: string): Promise<void> {
  while (tails.has(key)) await tails.get(key)
}

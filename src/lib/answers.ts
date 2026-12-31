/** What Supabase returns for a request. The status is 0 if the request never got an answer. */
export interface Answer<T> {
  data: T
  error: { message: string; code?: string } | null
  status?: number
}

export class RequestError extends Error {
  constructor(
    message: string,
    /** Error code of Postgres or PostgREST, for example '23505' */
    readonly code: string | undefined,
    /** Not the server's decision about this request: no connection, server fault, or a login that is over. */
    readonly isTemporary: boolean
  ) {
    super(message)
  }
}

const isTemporaryStatus = (status = 400) => status === 0 || status >= 500 || [401, 408, 429].includes(status)

/** Takes the data out of an answer. Supabase does not throw by itself. */
export function getData<T>({ data, error, status }: Answer<T>): NonNullable<T> {
  if (error) throw new RequestError(error.message, error.code, isTemporaryStatus(status))
  return data as NonNullable<T>
}

const ROW_IS_GONE = 'row-is-gone'

/**
 * The saved rows of an update. A save that matches no row is not an error for Supabase, but here it is one:
 * the row was deleted meanwhile, and nothing was stored.
 */
export function getSavedRows<T>(answer: Answer<T[] | null>): T[] {
  const rows = getData(answer)
  if (rows.length === 0) throw new RequestError('No row was saved', ROW_IS_GONE, false)
  return rows
}

export const isTemporary = (error: unknown) => error instanceof RequestError && error.isTemporary
export const getErrorCode = (error: unknown) => (error instanceof RequestError ? error.code : undefined)
/** The other person deleted the row for good before this change to it arrived. */
export const isRowGone = (error: unknown) => getErrorCode(error) === ROW_IS_GONE
/** The row points to another one that is not in the database, for example a folder that was deleted meanwhile. */
export const isReferenceMissing = (error: unknown) => getErrorCode(error) === '23503'

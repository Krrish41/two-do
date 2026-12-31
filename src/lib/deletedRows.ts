/**
 * Rows that were deleted for good on this device. A list that the server read before that, or a message about an
 * earlier change, can still have them. Ids are never used twice, so such a row is always an old copy.
 */
const deletedIds = new Set<string>()

export const isDeletedHere = (id: string) => deletedIds.has(id)
export const markDeleted = (ids: string[]) => ids.forEach((id) => deletedIds.add(id))
/** The server refused to delete them, so they are still there. */
export const unmarkDeleted = (ids: string[]) => ids.forEach((id) => deletedIds.delete(id))
/** For whoever signs in next, because an unsent deletion is forgotten when somebody signs out. */
export const forgetDeleted = () => deletedIds.clear()

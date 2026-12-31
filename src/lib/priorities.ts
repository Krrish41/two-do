/** The levels of a task, with the same names and colors everywhere in the app. */
export const PRIORITIES = [
  { value: 0, label: 'None', name: 'No priority', dot: '' },
  { value: 1, label: 'Low', name: 'Low priority', dot: 'bg-sky-500' },
  { value: 2, label: 'Med', name: 'Medium priority', dot: 'bg-amber-500' },
  { value: 3, label: 'Urgent', name: 'Urgent', dot: 'bg-rose-500' },
]

export const URGENT = 3

/** Tasks from this level on are listed under "Important". */
export const IMPORTANT_FROM = 2

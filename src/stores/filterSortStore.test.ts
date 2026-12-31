import { beforeEach, describe, expect, it } from 'vitest'
import { useFilterSortStore } from './filterSortStore'

const store = () => useFilterSortStore.getState()
const order = () => [store().sortField, store().sortDirection]

beforeEach(() => store().resetFilters())

describe('chooseSort', () => {
  it('turns the order around with the second click', () => {
    store().chooseSort('title')
    expect(order()).toEqual(['title', 'asc'])
    store().chooseSort('title')
    expect(order()).toEqual(['title', 'desc'])
    store().chooseSort('created_at')
    expect(order()).toEqual(['created_at', 'asc'])
  })

  it('leaves the manual order as it is, tasks can only be moved in it one way', () => {
    store().chooseSort('title')
    store().chooseSort('title')
    store().chooseSort('position')
    store().chooseSort('position')
    expect(order()).toEqual(['position', 'asc'])
  })
})

it('showing all tasks again keeps the order', () => {
  store().chooseSort('title')
  store().setPriorityFilter(3)
  store().setDueDateFilter('overdue')
  store().clearFilters()
  expect(store()).toMatchObject({ priorityFilter: null, dueDateFilter: 'all', sortField: 'title' })
})

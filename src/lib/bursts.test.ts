import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createBursts } from './bursts'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

it('runs the first call at once and the following ones together, in order', () => {
  const done: number[] = []
  const bursts = createBursts(100)
  for (const n of [1, 2, 3]) bursts.add(() => done.push(n))
  expect(done).toEqual([1])
  vi.advanceTimersByTime(100)
  expect(done).toEqual([1, 2, 3])

  // Quiet for a while: the next one does not wait
  vi.advanceTimersByTime(100)
  bursts.add(() => done.push(4))
  expect(done).toEqual([1, 2, 3, 4])
})

it('runs the same function once in each group', () => {
  const load = vi.fn()
  const bursts = createBursts(100)
  for (let i = 0; i < 6; i++) bursts.add(load)
  vi.advanceTimersByTime(500)
  expect(load).toHaveBeenCalledTimes(2)
})

it('drops what is waiting when it is stopped', () => {
  const late = vi.fn()
  const bursts = createBursts(100)
  bursts.add(() => undefined)
  bursts.add(late)
  bursts.stop()
  vi.advanceTimersByTime(500)
  expect(late).not.toHaveBeenCalled()
})

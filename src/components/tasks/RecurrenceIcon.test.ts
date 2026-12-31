import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { getNextRepeat } from '../../lib/recurrence'
import { RecurrenceIcon } from './RecurrenceIcon'

describe('RecurrenceIcon', () => {
  const draw = (rule: string | null) => renderToStaticMarkup(createElement(RecurrenceIcon, { rule }))

  it('marks exactly the tasks that are repeated', () => {
    expect(draw('MONTHLY:31')).toContain('Repeats: Monthly')
    expect(draw(null)).toBe('')
    for (const rule of ['DAILY', 'weekly', 'MONTHLY', 'MONTHLY:31', 'FREQ=WEEKLY', 'YEARLY', 'nonsense']) {
      const isRepeated = getNextRepeat(rule, '2026-03-10', '2026-03-10') !== null
      expect(draw(rule) !== '', rule).toBe(isRepeated)
    }
  })
})

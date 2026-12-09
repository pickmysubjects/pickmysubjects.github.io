import { describe, expect, it } from 'vitest'
import { addRecent, RECENT_MAX, recentPath } from '@/composables/useRecentPages'

describe('recently viewed pages', () => {
  it('keeps subject and course pages, newest first, once each', () => {
    let list: string[] = []
    list = addRecent(list, 'subject/COMP10001')
    list = addRecent(list, 'majors/computing-and-software-systems')
    list = addRecent(list, 'subject/COMP10001')
    expect(list).toEqual(['subject/COMP10001', 'majors/computing-and-software-systems'])
  })

  it('ignores other pages and stops at the limit', () => {
    let list: string[] = []
    list = addRecent(list, 'plan')
    for (let i = 0; i < RECENT_MAX + 3; i++) list = addRecent(list, `subject/COMP1000${i}`)
    expect(list).toHaveLength(RECENT_MAX)
    expect(list[0]).toBe(`subject/COMP1000${RECENT_MAX + 2}`)
  })

  it('maps a route to its page address', () => {
    expect(recentPath('subject', 'comp10001')).toBe('subject/COMP10001')
    expect(recentPath('majors', 'mc-it')).toBe('majors/mc-it')
    expect(recentPath('majors', '')).toBe(null)
    expect(recentPath('plan', '')).toBe(null)
  })
})

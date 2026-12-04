import { describe, expect, it } from 'vitest'
import { termTarget, termWith } from '../src/engine/semesterTarget'

const four = [
  { code: 'A', points: 12.5, earned: 40, left: 50 }, // 80% on half done
  { code: 'B', points: 12.5, earned: 30, left: 60 },
  { code: 'C', points: 12.5, earned: 0, left: 100 }, // nothing in yet
  { code: 'D', points: 12.5, earned: 35, left: 50 },
]

describe('what a semester needs for a target WAM', () => {
  it('finds the one percentage on everything left that reaches the target, and the finals it gives', () => {
    const r = termTarget(four, 70)!
    expect(r.status).toBe('possible')
    // banked (40+30+0+35)/4 = 26.25; left share (50+60+100+50)/4 = 65 → (70 − 26.25) / 0.65 = 67.3 → 68
    expect(r.needed).toBe(68)
    expect(r.finals.map((f) => f.mark)).toEqual([74, 71, 68, 69])
    expect(r.termWam).toBeGreaterThanOrEqual(70)
  })

  it('says when the target is already secured or out of reach', () => {
    expect(termTarget(four, 20)!.status).toBe('secured')
    const r = termTarget(four, 95)!
    expect(r.status).toBe('impossible')
    expect(r.needed).toBeNull()
    expect(r.best).toBeLessThan(95)
  })

  it('aims at the overall WAM when the record is given', () => {
    const r = termTarget(four, 70, { wam: 75, points: 100 })!
    // The record already sits above 70, so this semester needs less than for a term WAM of 70.
    expect(r.needed!).toBeLessThan(termTarget(four, 70)!.needed!)
    expect(r.overallWam!).toBeGreaterThanOrEqual(70)
  })

  it('works out a what-if for one percentage', () => {
    const w = termWith(four, 100)
    expect(w.finals.map((f) => f.mark)).toEqual([90, 90, 100, 85])
    expect(w.termWam).toBe(91.3)
    expect(w.overallWam).toBeNull()
  })
})

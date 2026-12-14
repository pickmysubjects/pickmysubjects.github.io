import { describe, expect, it } from 'vitest'
import { realData } from './realData'
import { generatePlan } from '../src/engine/generate'
import type { Profile } from '../src/engine/recommend'

const data = realData()
const base = {
  data,
  course: 'B-SCI',
  courseYear: 2026,
  major: 'computing-and-software-systems',
  minors: [],
  startYear: 2025,
  startPeriod: 'semester-1' as const,
}
const empty: Profile = { results: [], skills: {}, interests: [], goal: 'balanced' }

describe('rebuilding around semesters the student changed', () => {
  it('never plans a kept semester subject again', () => {
    // As usePlan.generate passes them: a kept, begun semester's subjects as taken, no mark yet.
    const kept = ['COMP10002', 'INFO20003', 'MAST10007'].map((code) => ({ code, year: 2024, period: 'semester-2' as const, planned: true }))
    const { plan } = generatePlan({ ...base, profile: { ...empty, results: kept } })
    const planned = plan.terms.flatMap((t) => t.subjects)
    for (const k of kept) expect(planned).not.toContain(k.code)
  })
  it('plans nothing more in a kept semester, an emptied one included', () => {
    const kept = ['COMP10002', 'INFO20003', 'MULT20015', 'MAST10007'].map((code) => ({ code, year: 2024, period: 'semester-2' as const, planned: true }))
    const fixedTerms = [{ year: 2024, period: 'semester-1' as const }, { year: 2024, period: 'semester-2' as const }]
    const { plan } = generatePlan({ ...base, startYear: 2024, profile: { ...empty, results: kept }, fixedTerms })
    const at = (y: number, p: string) => plan.terms.find((t) => t.year === y && t.period === p)?.subjects ?? []
    expect(at(2024, 'semester-1')).toEqual([])
    expect(at(2024, 'semester-2')).toEqual([])
    const planned = plan.terms.flatMap((t) => t.subjects)
    expect(new Set(planned).size).toBe(planned.length)
    for (const k of kept) expect(planned).not.toContain(k.code)
  })
})

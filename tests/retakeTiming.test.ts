import { describe, expect, it } from 'vitest'
import { realData } from './realData'
import { generatePlan } from '../src/engine/generate'
import { checkCourse } from '../src/engine/courseRules'
import { passedCodes, retakeCodes, type Profile } from '../src/engine/recommend'

const data = realData()
const profile = (results: Profile['results']): Profile => ({ results, skills: {}, interests: [], goal: 'balanced' })
const fails = (results: Profile['results'], course: string, startYear: number) => {
  const { plan, unplaced } = generatePlan({ data, course, courseYear: startYear, minors: [], startYear, startPeriod: 'semester-1', profile: profile(results) })
  const checked = { ...plan, completed: passedCodes(results, data.subjects), retakes: retakeCodes(results, data.subjects) }
  return { unplaced: unplaced.map((u) => u.code), failing: checkCourse(checked, data).statuses.filter((s) => s.status === 'fail').map((s) => s.ruleId) }
}

describe('first-semester and first-year subjects', () => {
  it('a failed first-year foundation subject is retaken, and what follows it waits', () => {
    for (const failed of ['SCIE10010', 'SCIE10006']) {
      const first = ['SCIE10010', 'SCIE10006', 'MAST10014', 'SCIE10005']
      const results = first.map((code) => ({ code, year: 2026, period: 'semester-1' as const, mark: code === failed ? 30 : 70 }))
      expect(fails(results, 'B-SCIEXTD', 2026)).toEqual({ unplaced: [], failing: [] })
    }
  })
  it('a failed first-semester subject is retaken', () => {
    const results = ['SCIE10005', 'MAST10006', 'COMP10001', 'CHEM10003'].map((code) => ({ code, year: 2026, period: 'semester-1' as const, mark: code === 'SCIE10005' ? 40 : 70 }))
    expect(fails(results, 'B-SCI', 2026)).toEqual({ unplaced: [], failing: [] })
  })
  it('a student who began before the rules we have is not held to their newer first-semester subject', () => {
    // B-SCI from 2024: our first version (2026) brought in SCIE10005, which didn't exist then.
    const results = ['MAST10006', 'COMP10001', 'CHEM10003', 'GEOG10001'].map((code) => ({ code, year: 2024, period: 'semester-1' as const, mark: 70 }))
    expect(fails(results, 'B-SCI', 2024)).toEqual({ unplaced: [], failing: [] })
  })
})

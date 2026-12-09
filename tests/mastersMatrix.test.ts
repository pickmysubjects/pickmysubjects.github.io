import { describe, expect, it } from 'vitest'
import { realData } from './realData'

// Every coursework master's specialisation, from Semester 1 and Semester 2, full-time and
// part-time: only the course's own subjects, nothing left out, every rule met, and no more than
// one semester past the fewest the points need.
// Plans the data genuinely can't finish within the bound, checked by hand: id → [start, load,
// semesters the shortest valid plan needs, why]. Each still has to carry the planner's
// extra-semester note.
type Longer = [string, number, number, string]
// One entry, or one per start and load that runs longer.
const LONGER: Record<string, Longer | Longer[]> = {
  // 2026-12-01: ACTL90025 runs Semester 1 only, ACTL90020 and then ACTL90004 (Semester 1 only)
  // chain from it, so ACTL90004 can't come before the sixth semester from a mid-year start. The
  // other option, ACTL90008, needs MAST20004 and MAST20005, which this course doesn't assume
  // (ACTL90025 even excludes them).
  'mc-actscra-200-risk-analytics': ['semester-2', 50, 6, 'Semester 1-only chain ACTL90025 → ACTL90020 → ACTL90004'],
  // 2026-12-02: COMP90095 and COMP90096 each run only in Online Term 4 (stored as winter), and
  // COMP90096 needs COMP90095, so they sit a year apart; COMP90098 needs COMP90096. From a
  // semester-2 start the first winter is after Semester 1 of year 2, so COMP90096 falls in the
  // winter of year 3 and COMP90098 in the fifth semester.
  // 2026-12-07: HORT90035 (Semester 2 only) needs HORT90033 and HORT90034, both Semester 1 only,
  // so from a mid-year start it waits for the second Semester 2: three semesters for 50 points.
  'GC-GARDES': ['semester-2', 50, 3, 'Semester 1-only HORT90033 + HORT90034 → Semester 2-only HORT90035'],
  // 2026-12-07: POPH90305 runs Semester 1 only and POPH90306 (needs it) Semester 2 only, so from a
  // mid-year start POPH90306 waits for the second Semester 2.
  'GC-DPHLTH': ['semester-2', 50, 3, 'Semester 1-only POPH90305 → Semester 2-only POPH90306'],
  // 2026-12-07: POPH90271 (Semester 2 only) needs POPH90112, which runs Semester 1 only.
  'GC-IDEPI': ['semester-2', 50, 3, 'Semester 1-only POPH90112 → Semester 2-only POPH90271'],
  // 2026-12-07: EDUC91192 runs Semester 1 only and needs EDUC91191, so it waits for the second
  // Semester 1 (the Handbook course is part-time only, one or two years).
  'GC-EDLD': ['semester-1', 50, 3, 'EDUC91191 first, then Semester 1-only EDUC91192'],
  // 2026-12-07: NURS90076 runs in January and June (summer, winter) only, NURS90122 follows it,
  // and NURS90148 runs from April (Semester 1) only, so from a Semester 1 start it waits for the
  // second Semester 1 and NURS90149 for the second Semester 2.
  'GC-CCNEM': ['semester-1', 50, 3, 'Winter NURS90076 → NURS90122 → Semester 1-only NURS90148'],
  // 2026-12-07: RURA90008 runs Semester 1 only and RURA90009 (taken after it) Semester 2 only.
  'GC-AHRC': ['semester-2', 50, 3, 'Semester 1-only RURA90008 → Semester 2-only RURA90009'],
  // 2026-12-07: MEDI90109 (Semester 2 only) needs MEDI90107, which runs in summer only, and
  // MEDI90108 runs Semester 1 only, so either start takes three semesters.
  'GC-DTM': [
    ['semester-1', 50, 3, 'Summer-only MEDI90107 → Semester 2-only MEDI90109'],
    ['semester-2', 50, 3, 'Summer-only MEDI90107 → Semester 2-only MEDI90109'],
  ],
  // 2026-12-07: POPH90095 (Semester 1 only) needs POPH90093, which runs Semester 2 only.
  'GC-HLTHEEE': ['semester-1', 50, 3, 'Semester 2-only POPH90093 → Semester 1-only POPH90095'],
  // 2026-12-07: the year-2 subjects need PSYT90121-90124, two of which run only in online terms
  // stored as summer and winter; the Handbook course is two years part-time.
  'GD-YMHMO': [
    ['semester-1', 50, 4, 'Year 1 subjects in summer/winter terms → year 2 PSYT90127/PSYT90128'],
    ['semester-2', 50, 4, 'Year 1 subjects in summer/winter terms → year 2 PSYT90127/PSYT90128'],
  ],
  'MC-CYBSCMO': ['semester-2', 50, 5, 'Term 4-only chain COMP90095 → COMP90096 → COMP90098'],
  // 2026-12-02: NURS90134 runs Semester 1 only, NURS90163 (needs it) Semester 2 only, and the Year
  // Long NURS90132 needs both, so from a mid-year start it begins in the third calendar year's
  // Semester 1 and ends in its Semester 2 (the course is two years part-time in the Handbook).
  'MC-ANPNP': ['semester-2', 50, 4, 'Semester 1-only NURS90134 → Semester 2-only NURS90163 → Year Long NURS90132'],
  // 2026-12-03: EDUC90803/EDUC90804 → EDUC90836 run in March (Semester 1) only and follow Year 1,
  // so full-time from either start EDUC90836 lands in the fifth semester (the Handbook course is
  // 36 months part-time).
  'MC-CLINED': [
    ['semester-1', 50, 5, 'Semester 1-only chain EDUC90803/EDUC90804 → EDUC90836'],
    ['semester-2', 50, 5, 'Semester 1-only chain EDUC90803/EDUC90804 → EDUC90836'],
  ],
}

describe("master's plans across every specialisation, start and load", async () => {
  const { generatePlan } = await import('../src/engine/generate')
  const { checkCourse } = await import('../src/engine/courseRules')
  const { isGraduateCode } = await import('../src/engine/graduateCourses')
  const data = realData()
  const masters = data.courses.filter((c) => isGraduateCode(c.code))
  const profile = { results: [], skills: {}, interests: [], goal: 'balanced' } as never
  for (const course of masters) {
    // A course with no specialisations (MC-IS) is planned without one.
    const specs = data.components.filter((c) => c.course === course.code)
    for (const spec of specs.length ? specs : [{ id: undefined as unknown as string }]) {
      // Courses that only take new students in some periods (the JD starts in Summer Term) start there.
      for (const startPeriod of (course.entryPeriods ?? ['semester-1', 'semester-2']) as ('semester-1' | 'semester-2')[]) {
        // A course offered full-time only is planned full-time whatever is asked (its own test below).
        for (const load of course.fullTimeOnly ? [50] : [50, 25]) {
          it(`${spec.id ?? course.code} from ${startPeriod}, ${load} a semester`, () => {
            const r = generatePlan({ data, profile, course: course.code, courseYear: 2027, specialisation: spec.id, startYear: 2027, startPeriod, load })
            const codes = r.plan.terms.flatMap((t) => t.subjects)
            expect(codes.filter((c) => data.subjects[c]?.categories[course.code] === undefined), 'outside the course').toEqual([])
            expect(r.unplaced.map((u) => u.code), 'left out').toEqual([])
            const check = checkCourse({ ...r.plan, course: course.code, courseYear: 2027, specialisation: spec.id } as never, data)
            expect(check.statuses.filter((s) => s.status === 'fail').map((s) => `${s.ruleId}: ${s.detail}`)).toEqual([])
            const semesters = r.plan.terms.filter((t) => t.subjects.length && t.period.startsWith('semester')).length
            const entry = LONGER[spec.id ?? course.code]
            const longer = (entry && (Array.isArray(entry[0]) ? (entry as Longer[]) : [entry as Longer]))?.find((l) => l[0] === startPeriod && l[1] === load)
            if (longer) {
              expect(semesters, `semesters (${longer[3]})`).toBe(longer[2])
              expect(r.notes.map((n) => n.key), 'extra-semester note').toContain('extraTerms')
            } else expect(semesters, 'semesters').toBeLessThanOrEqual(Math.ceil(course.totalPoints / load) + 1)
          })
        }
      }
    }
  }
})

describe('a course offered full-time only', async () => {
  const { generatePlan } = await import('../src/engine/generate')
  const data = realData()
  it('is planned full-time when part-time is asked, and the plan says why', () => {
    const course = data.courses.find((c) => c.fullTimeOnly)!
    expect(course).toBeDefined()
    const profile = { results: [], skills: {}, interests: [], goal: 'balanced' as const, credit: [] }
    const r = generatePlan({ data, profile, course: course.code, courseYear: 2027, startYear: 2027, startPeriod: 'semester-1', load: 25 } as never)
    expect(r.notes.some((n) => n.key === 'fullTimeOnly')).toBe(true)
    expect(Math.max(...r.plan.terms.map((t) => t.subjects.reduce((a, c) => a + (data.subjects[c]?.points ?? 12.5), 0)))).toBeGreaterThan(25)
  })
})

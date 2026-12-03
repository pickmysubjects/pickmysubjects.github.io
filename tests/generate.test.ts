import { describe, expect, it } from 'vitest'
import { cannotCombine, checkCourse } from '../src/engine/courseRules'
import { generatePlan } from '../src/engine/generate'
import { checkTerms } from '../src/engine/planCheck'
import type { Profile } from '../src/engine/recommend'
import { realData } from './realData'
import { dataset, demo, subject } from './helpers'
import { courseFileSchema } from '../src/engine/schema'
import { farCampusPlanned, majorsByFarCampusDistance, scienceCombos, wholeDegreeProblems } from './sciencePlans'

const data = demo()
const profile: Profile = {
  results: [],
  skills: { programming: 4, maths: 4, statistics: 3 },
  interests: ['machine-learning', 'ai', 'data-science'],
  goal: 'balanced',
}

function generate(over: Partial<Parameters<typeof generatePlan>[0]> = {}) {
  return generatePlan({
    data,
    profile,
    course: 'EX-SCI',
    courseYear: 2026,
    major: 'ex-data-science',
    startYear: 2026,
    startPeriod: 'semester-1',
    ...over,
  })
}

describe('generatePlan (demo course)', () => {
  it('builds a complete three-year plan with no term errors and every course rule met', () => {
    const { plan, unplaced } = generate()
    expect(unplaced).toEqual([])
    expect(plan.terms).toHaveLength(6)

    const termErrors = checkTerms(plan, data).filter((i) => i.severity === 'error')
    expect(termErrors).toEqual([])

    const { statuses } = checkCourse(plan, data)
    const notOk = statuses.filter((s) => s.status !== 'ok').map((s) => `${s.ruleId}: ${s.detail}`)
    expect(notOk).toEqual([])
  })

  it('puts the compulsory subject in the first semester and respects the load', () => {
    const { plan } = generate()
    expect(plan.terms[0]?.subjects).toContain('EXSC10001')
    for (const t of plan.terms) {
      const pts = t.subjects.reduce((sum, c) => sum + (data.subjects[c]?.points ?? 0), 0)
      expect(pts).toBeLessThanOrEqual(50)
    }
  })

  it('includes the whole major plus the prerequisite chain it needs', () => {
    const { plan } = generate()
    const all = plan.terms.flatMap((t) => t.subjects)
    for (const c of ['EXCS30001', 'EXST30001', 'EXCS20002', 'EXMA10002', 'EXST20001', 'EXST10001']) {
      expect(all).toContain(c)
    }
  })

  it('works for a mid-degree student starting in semester 2', () => {
    const { plan, unplaced } = generate({
      major: 'ex-computing',
      startPeriod: 'semester-2',
      profile: {
        ...profile,
        results: [
          { code: 'EXSC10001', mark: 75 },
          { code: 'EXCS10001', mark: 82 },
          { code: 'EXMA10001', mark: 70 },
          { code: 'EXST10001', mark: 78 },
        ],
      },
    })
    expect(unplaced).toEqual([])
    expect(checkTerms(plan, data).filter((i) => i.severity === 'error')).toEqual([])
    const notOk = checkCourse(plan, data).statuses.filter((s) => s.status !== 'ok').map((s) => s.ruleId)
    expect(notOk).toEqual([])
  })

  it('re-plans a failed subject before the subjects that need it', () => {
    const { plan } = generate({ profile: { ...profile, results: [{ code: 'EXSC10001', mark: 70 }, { code: 'EXCS10001', mark: 40 }] } })
    const termOf = (c: string) => plan.terms.findIndex((t) => t.subjects.includes(c))
    expect(termOf('EXCS10001')).toBeGreaterThanOrEqual(0)
    expect(termOf('EXCS20002')).toBeGreaterThan(termOf('EXCS10001'))
  })

  it('still builds a full plan when prerequisites are not curated yet and the profile is empty', () => {
    const sparse = demo()
    for (const s of Object.values(sparse.subjects)) s.prerequisites = 'unknown'
    const { plan, unplaced } = generatePlan({
      data: sparse,
      profile: { results: [], skills: {}, interests: [], goal: 'balanced' },
      course: 'EX-SCI',
      courseYear: 2026,
      major: 'ex-computing',
      startYear: 2026,
      startPeriod: 'semester-1',
    })
    expect(unplaced).toEqual([])
    const notOk = checkCourse(plan, sparse).statuses.filter((s) => s.status !== 'ok').map((s) => s.ruleId)
    expect(notOk).toEqual([])
  })

  it('explains what it could not do instead of silently dropping requirements', () => {
    const { notes } = generate({ major: 'no-such-major' })
    expect(notes.map((n) => n.text).join(' ')).toMatch(/no-such-major isn't in the dataset/)
  })
})

describe('generatePlan (real B-SCI data, whole degree)', () => {
  // A few representative combinations; tests/stress/scienceMajors.test.ts and
  // scienceSpecialisations.test.ts plan every major and specialisation the same way.
  const real = realData()
  const combos = [
    ['genetics', undefined],
    ['computing-and-software-systems', 'artificial-intelligence'],
    ['data-science', 'advanced-computing'],
  ] as const

  it.each(combos)('%s + %s: a whole degree with every course rule met and no term errors', (major, specialisation) => {
    expect(scienceCombos(real)).toContainEqual([major, specialisation])
    expect(wholeDegreeProblems(real, major, specialisation)).toEqual([])
  })

  it('knows when a major and a specialisation can never be combined', () => {
    // ENGR30004 (Mechatronics) is non-allowed with both COMP20003 and COMP20007.
    expect(cannotCombine(real, 'mechatronics-systems', 'artificial-intelligence')).toMatch(/ENGR30004/)
    expect(cannotCombine(real, 'computing-and-software-systems', 'artificial-intelligence')).toBeNull()
  })
})

describe('generatePlan (repair keeps points prerequisites)', () => {
  it('does not swap out a subject a later "25 points of level 2" prerequisite relies on', () => {
    const real = realData()
    const { plan } = generatePlan({
      data: real,
      profile: {
        results: [
          { code: 'SCIE10005', mark: 70 },
          { code: 'MAST10021', mark: 70 },
          { code: 'COMP10001', mark: 70 },
          { code: 'ACCT10002', mark: 70 },
          { code: 'MAST10009', mark: 70 },
          { code: 'JAPN10002', mark: 40 },
        ],
        skills: {},
        interests: [],
        goal: 'balanced',
      },
      course: 'B-SCI',
      courseYear: 2026,
      major: 'mathematics-and-statistics',
      specialisation: 'advanced-computing',
      startYear: 2028,
      startPeriod: 'semester-2',
    })
    expect(checkTerms(plan, real).filter((i) => i.severity === 'error').map((i) => i.message)).toEqual([])
  })
})

describe('generatePlan with a field but no major yet', () => {
  it('plans the first-year subjects most of the field’s majors need, so they all stay open', async () => {
    const real = realData()
    const biomed = ['biochemistry-and-molecular-biology', 'genetics', 'immunology', 'microbiology', 'pathology', 'pharmacology', 'physiology'].filter((id) =>
      real.components.some((c) => c.id === id),
    )
    const base = { data: real, profile: { results: [], skills: {}, interests: [], goal: 'balanced' as const }, course: 'B-SCI', courseYear: 2026, startYear: 2027, startPeriod: 'semester-1' as const }
    const open = generatePlan({ ...base, keepOpen: biomed })
    const year1 = open.plan.terms.slice(0, 2).flatMap((t) => t.subjects)
    // Biology and chemistry: what nearly every biomedical major starts from.
    expect(year1).toEqual(expect.arrayContaining(['BIOL10008', 'CHEM10003']))
    expect(open.notes.some((n) => n.key === 'keptOpen')).toBe(true)
    // Without a field, nothing is assumed.
    const blank = generatePlan(base)
    expect(blank.notes.some((n) => n.key === 'keptOpen')).toBe(false)
  })
})

describe('generatePlan with summer- or winter-only compulsory subjects', () => {
  it('adds a summer or winter term for them instead of leaving them out', async () => {
    const real = realData()
    // FRST30001 runs February–May (Semester 1), so the forest major no longer needs one.
    for (const major of ['marine-biology']) {
      const { plan, unplaced } = generatePlan({
        data: real,
        profile: { results: [], skills: {}, interests: [], goal: 'balanced' },
        course: 'B-SCI',
        courseYear: 2026,
        major,
        startYear: 2027,
        startPeriod: 'semester-1',
      })
      expect(unplaced.map((u) => u.code), major).toEqual([])
      const short = plan.terms.filter((t) => t.period === 'summer' || t.period === 'winter')
      expect(short.length, major).toBeGreaterThan(0)
      expect(checkTerms(plan, real).filter((i) => i.severity === 'error'), major).toEqual([])
    }
  })
})

describe('a winter-only subject that later semester subjects build on', () => {
  // A coursework master's from a mid-year start: W runs only in winter, C (Semester 2 only) is
  // taken with or after W, D runs only in Semester 2, and the two-part project needs W and D done.
  // The shortest valid plan runs one semester over the usual four.
  const C = 'MC-XWIN'
  const sub = (code: string, offerings: string[], more: Record<string, unknown> = {}) =>
    subject({ code, level: 9, source_year: 2027, offerings: Object.fromEntries([2027, 2028, 2029, 2030, 2031].map((y) => [String(y), offerings])), categories: { [C]: 'course' }, ...more })
  const both = ['semester-1', 'semester-2']
  const subjects = [
    sub('XXXX90001', both), sub('XXXX90002', both), sub('XXXX90003', both),
    sub('XXXX90004', both), sub('XXXX90005', both), sub('XXXX90006', both),
    sub('XXXX90007', both), sub('XXXX90008', both), sub('XXXX90009', both), sub('XXXX90010', both),
    sub('XXXX90011', ['winter'], { prerequisites: { all: ['XXXX90001', 'XXXX90002'] } }),
    sub('XXXX90012', ['semester-2'], { prerequisites: { all: ['XXXX90001', 'XXXX90002'] }, corequisites: 'XXXX90011' }),
    sub('XXXX90013', ['semester-2'], { prerequisites: { all: ['XXXX90002'] } }),
    sub('XXXX90014', both, { prerequisites: { all: ['XXXX90011', 'XXXX90013'] } }),
    sub('XXXX90015', both, { prerequisites: { all: ['XXXX90014', 'XXXX90011', 'XXXX90013'] } }),
    sub('XXXX90016', both),
  ]
  const course = courseFileSchema.parse({
    code: C, title: 'Test master', year: 2027, total_points: 200, standard_load: 50, listed_only: true, categories: ['course'],
    rules: [
      { id: 'total', kind: 'points', min: 200, description: '200 points' },
      { id: 'all', kind: 'requirement', paths: [[{ all: subjects.map((s) => s.code) }]], description: 'Everything' },
    ],
  })
  const data = dataset(subjects, { courses: [course] })

  it('plans the extra semester instead of leaving out the subjects that need it', () => {
    const r = generatePlan({ data, profile: { results: [], skills: {}, interests: [], goal: 'balanced' }, course: C, courseYear: 2027, startYear: 2027, startPeriod: 'semester-2', load: 50 })
    expect(r.unplaced.map((u) => u.code)).toEqual([])
    const at = (c: string) => r.plan.terms.findIndex((t) => t.subjects.includes(c))
    expect(r.plan.terms[at('XXXX90011')]?.period).toBe('winter')
    expect(at('XXXX90012')).toBeGreaterThan(at('XXXX90011'))
    expect(at('XXXX90015')).toBeGreaterThan(at('XXXX90014'))
    expect(r.plan.terms.filter((t) => t.subjects.length && t.period.startsWith('semester')).length).toBe(5)
    expect(r.notes.map((n) => n.key)).toContain('extraTerms')
  })
})

describe('a summer/winter-only subject a Semester 2 subject needs', () => {
  // A 100-point coursework master's from a mid-year start: W runs only in summer and winter and
  // needs the first semester's subjects; D (Semester 2 only) needs W. At the usual two semesters
  // D can't fit with or without short terms, and a longer plan without short terms never reaches
  // it (W is only placed once the semesters are filled), so the longer plans need short terms.
  const C = 'MC-XSHORT'
  const sub = (code: string, offerings: string[], more: Record<string, unknown> = {}) =>
    subject({ code, level: 9, source_year: 2027, offerings: Object.fromEntries([2027, 2028, 2029, 2030, 2031].map((y) => [String(y), offerings])), categories: { [C]: 'course' }, ...more })
  const both = ['semester-1', 'semester-2']
  const first = ['YYYY90001', 'YYYY90002', 'YYYY90003', 'YYYY90004']
  const subjects = [
    ...first.map((c) => sub(c, both)),
    sub('YYYY90008', ['summer', 'winter'], { prerequisites: { all: first } }),
    sub('YYYY90009', ['semester-2'], { prerequisites: { all: ['YYYY90008'] } }),
    sub('YYYY90010', both),
    sub('YYYY90011', both),
  ]
  const course = courseFileSchema.parse({
    code: C, title: 'Test master', year: 2027, total_points: 100, standard_load: 50, listed_only: true, categories: ['course'],
    rules: [
      { id: 'total', kind: 'points', min: 100, description: '100 points' },
      { id: 'all', kind: 'requirement', paths: [[{ all: subjects.map((s) => s.code) }]], description: 'Everything' },
    ],
  })
  const data = dataset(subjects, { courses: [course] })

  it('plans the Semester 2 after the short term instead of leaving the subject out', () => {
    const r = generatePlan({ data, profile: { results: [], skills: {}, interests: [], goal: 'balanced' }, course: C, courseYear: 2027, startYear: 2027, startPeriod: 'semester-2', load: 50 })
    expect(r.unplaced.map((u) => u.code)).toEqual([])
    const at = (c: string) => r.plan.terms.findIndex((t) => t.subjects.includes(c))
    expect(['summer', 'winter']).toContain(r.plan.terms[at('YYYY90008')]?.period)
    expect(r.plan.terms[at('YYYY90009')]?.period).toBe('semester-2')
    expect(at('YYYY90009')).toBeGreaterThan(at('YYYY90008'))
  })
})

describe('generatePlan never takes a graduate route', () => {
  it('plans Informatics the undergraduate way, with nothing from a master’s degree', async () => {
    const real = realData()
    const { plan, unplaced } = generatePlan({
      data: real,
      profile: { results: [], skills: {}, interests: [], goal: 'balanced' },
      course: 'B-SCI',
      courseYear: 2026,
      major: 'informatics',
      startYear: 2027,
      startPeriod: 'semester-1',
    })
    const all = plan.terms.flatMap((t) => t.subjects)
    expect(all.filter((c) => /^[A-Z]{4}9/.test(c))).toEqual([])
    // INFO30005 isn't open to B-SCI students (the major is only for pre-2018 starters): left out,
    // with why, and COMP30022 goes the other way in (SWEN30006).
    expect(unplaced.map((u) => [u.code, u.reasonKey])).toEqual([['INFO30005', 'closedToCourse']])
    expect(all).toEqual(expect.arrayContaining(['COMP30022']))
    expect(all).not.toContain('INFO30005')
  })
})

describe('generatePlan keeps chains to the usual length', () => {
  const real = realData()
  const plan = (major: string, startPeriod: 'semester-1' | 'semester-2') =>
    generatePlan({ data: real, profile: { results: [], skills: {}, interests: [], goal: 'balanced' }, course: 'B-SCI', courseYear: 2026, major, startYear: 2027, startPeriod })
  const semesters = (r: ReturnType<typeof plan>) => r.plan.terms.filter((t) => t.period.startsWith('semester')).length

  it('places a one-way corequisite in the same semester (MIIM30016 with MIIM30011)', () => {
    const r = plan('microbiology', 'semester-1')
    expect(r.unplaced).toEqual([])
    expect(semesters(r)).toBe(6)
    const term = (c: string) => r.plan.terms.findIndex((t) => t.subjects.includes(c))
    expect(term('MIIM30016')).toBe(term('MIIM30011'))
  })

  it('a summer-only subject replaces an elective instead of going past 300 points (marine biology)', () => {
    const r = plan('marine-biology', 'semester-1')
    const points = r.plan.terms.flatMap((t) => t.subjects).reduce((sum, c) => sum + (real.subjects[c]?.points ?? 0), 0)
    expect(r.plan.terms.some((t) => t.subjects.includes('ZOOL30008'))).toBe(true)
    expect(points).toBe(300)
    expect(checkCourse(r.plan, real).statuses.filter((st) => st.status === 'fail')).toEqual([])
  })

  it('uses summer for a chain subject rather than adding a semester (mid-year chemistry)', () => {
    const r = plan('chemistry-chemistry', 'semester-2')
    expect(r.unplaced).toEqual([])
    expect(semesters(r)).toBe(6)
    expect(r.plan.terms.find((t) => t.period === 'summer')?.subjects).toContain('CHEM10004')
    expect(r.notes.some((n) => n.key === 'shortTermChain')).toBe(true)
  })
  it('never plans a far-campus subject (Dookie) that no requirement needs', () => {
    // The majors with a Dookie subject fewest prerequisite steps away; every major runs in
    // tests/stress/scienceMajors.test.ts.
    const near = majorsByFarCampusDistance(real).slice(0, 3)
    expect(near).toHaveLength(3)
    for (const m of near) for (const sp of ['semester-1', 'semester-2'] as const) expect(farCampusPlanned(real, m, sp), `${m} ${sp}`).toEqual([])
  }, 60_000)
})

describe('one subject short after a fail', () => {
  it('uses a summer or winter term instead of a whole extra semester', async () => {
    const dataset = realData()
    const row = (code: string, year: number, period: 'semester-1' | 'semester-2', mark?: number) => ({ code, year, period, ...(mark === undefined ? {} : { mark }) })
    const results = [
      row('COMP10001', 2023, 'semester-1', 81), row('ECON10004', 2023, 'semester-1', 81), row('MAST10005', 2023, 'semester-1', 81), row('SCIE10005', 2023, 'semester-1'),
      row('COMP10002', 2023, 'semester-2', 81), row('MAST10006', 2023, 'semester-2', 69), row('MAST10007', 2023, 'semester-2', 75), row('MGMT10002', 2023, 'semester-2', 85),
      row('COMP20007', 2024, 'semester-1', 64), row('ECON20002', 2024, 'semester-1', 84), row('INFO20003', 2024, 'semester-1', 74), row('MGMT20002', 2024, 'semester-1', 82),
      row('COMP30020', 2024, 'semester-2', 68), row('MAST20018', 2024, 'semester-2', 71), row('MAST20026', 2024, 'semester-2', 48), row('SWEN20003', 2024, 'semester-2', 75),
    ]
    const profile: Profile = { results, skills: {}, interests: [], goal: 'balanced' }
    const r = generatePlan({ data: dataset, profile, course: 'B-SCI', courseYear: 2026, major: 'computing-and-software-systems', startYear: 2025, startPeriod: 'semester-1' })
    const main = r.plan.terms.filter((t) => t.period === 'semester-1' || t.period === 'semester-2')
    expect(main.at(-1)).toMatchObject({ year: 2025, period: 'semester-2' })
    expect(r.plan.terms.some((t) => (t.period === 'summer' || t.period === 'winter') && t.subjects.length > 0)).toBe(true)
    expect(r.notes.some((n) => typeof n !== 'string' && n.key === 'finishEarlier')).toBe(true)
  })
})

describe('generatePlan (real B-ARTS data, capstones limited to a major)', () => {
  const real = realData()
  const planFor = (major: string) =>
    generatePlan({
      data: real,
      profile: { results: [], skills: {}, interests: ['chinese', 'china', 'asia'], goal: 'balanced' },
      course: 'B-ARTS',
      courseYear: 2026,
      major,
      startYear: 2026,
      startPeriod: 'semester-1',
    }).plan.terms.flatMap((t) => t.subjects)

  it("never gives a History student another major's capstone, which a Chinese Studies plan can hold", () => {
    expect(planFor('history')).not.toContain('CHIN30029')
    expect(planFor('chinese-studies')).toContain('CHIN30029')
  }, 30_000)

  it("flags another major's capstone placed by hand in a History plan", () => {
    const plan = { course: 'B-ARTS', courseYear: 2026, major: 'history', completed: [], terms: [{ year: 2028, period: 'semester-2' as const, subjects: ['CHIN30029'] }] }
    const unmet = (major: string) => checkTerms({ ...plan, major }, real).filter((i) => i.kind === 'prereq-unmet' && i.subject === 'CHIN30029')
    expect(unmet('history').map((i) => i.params.needs)).toEqual(['a place in the Chinese Studies major'])
    expect(unmet('chinese-studies')).toEqual([])
  })
})

describe('generatePlan picks a major’s choice by fit', () => {
  // Every option of Computing's choice needs a subject first; they still have to be scored, or
  // the "best match among its options" is whichever comes first in the list.
  const chose = (interests: string[]) =>
    generate({ major: 'ex-computing', profile: { results: [], skills: {}, interests, goal: 'balanced' } }).notes.filter((n) => n.key === 'chose').map((n) => n.params.code)

  it('takes the option on the student’s own interest, though all of them have prerequisites', () => {
    expect(chose(['systems'])).toEqual(['EXCS30003'])
    expect(chose(['design'])).toEqual(['EXCS30006'])
    expect(['EXCS30001', 'EXCS30007']).toContain(chose(['machine-learning'])[0])
  })
})

describe('generatePlan counts a done subject it has no data for', () => {
  it('as a 12.5-point option of a choice, as the course check does, so it adds no second one', () => {
    // A choice met by a subject on the record that isn't curated yet (ZZZZ30001).
    const computing = data.components.find((c) => c.id === 'ex-computing')!
    const withUncurated = {
      ...computing,
      id: 'ex-computing-uncurated',
      requirements: [{ all: ['EXCS30002', 'EXCS30004', 'EXCS30005'] }, { choose: { points: 12.5, from: ['ZZZZ30001', 'EXCS30001', 'EXCS30003', 'EXCS30006', 'EXCS30007'] } }],
    } as typeof computing
    const r = generate({
      data: { ...data, components: [...data.components, withUncurated] },
      major: 'ex-computing-uncurated',
      profile: { ...profile, results: [{ code: 'ZZZZ30001', mark: 75 }] },
    })
    expect(r.notes.filter((n) => n.key === 'chose')).toEqual([])
  })
})

describe('part-time plans get the same extra points as full-time ones for a course rule', () => {
  it('a part-time B-DES double major with engineering chains still plans its breadth', () => {
    const real = realData()
    const year = Math.max(...real.courses.filter((c) => c.code === 'B-DES').map((c) => c.year))
    const g = generatePlan({ data: real, profile: { results: [], skills: {}, interests: [], goal: 'challenge', workHours: 35 }, course: 'B-DES', courseYear: year, startYear: year, startPeriod: 'semester-1', major: 'des-architecture', major2: 'des-civil-engineering-systems', minors: [], load: 37.5 })
    const fails = checkCourse(g.plan, real).statuses.filter((s) => s.status === 'fail').map((s) => s.ruleId)
    expect(fails).toEqual([])
  })
})

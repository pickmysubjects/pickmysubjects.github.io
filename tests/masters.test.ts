import { describe, expect, it } from 'vitest'
import { realData } from './realData'

// Coursework master's rules (2027 Handbook): one required specialisation per course.
describe("master's course rules", () => {
  const check = async (course: string, specialisation: string | undefined, completed: string[]) => {
    const { checkCourse } = await import('../src/engine/courseRules')
    const r = checkCourse({ course, courseYear: 2027, specialisation, completed, terms: [] } as never, realData())
    return Object.fromEntries(r.statuses.map((s) => [s.ruleId, s.status]))
  }

  const aiFull = [
    'COMP90041', 'COMP90038', 'COMP90007', 'INFO90002', // foundation
    'SWEN90016', 'COMP90049', 'COMP90054', 'COMP90087', // core
    'COMP90042', 'COMP90086', 'COMP90077', 'COMP90051', // selectives
    'COMP90015', 'COMP90024', // CIS electives
    'COMP90055', // capstone
  ]

  it('a complete MC-IT 200-point AI plan passes every rule', async () => {
    const s = await check('MC-IT-200', 'mc-it-200-artificial-intelligence', aiFull)
    expect(s).toEqual({ total: 'ok', specialisation: 'ok' })
  })

  it('the specialisation is required, and too many CIS electives fail it', async () => {
    expect((await check('MC-IT-200', undefined, aiFull)).specialisation).toBe('unknown')
    const tooMany = [...aiFull.filter((c) => c !== 'COMP90051'), 'COMP90057']
    expect((await check('MC-IT-200', 'mc-it-200-artificial-intelligence', tooMany)).specialisation).not.toBe('ok')
  })

  it('MC-DATASC: compulsory subjects, one capstone path and a specialisation', async () => {
    const compulsory = ['MAST90139', 'MAST90138', 'MAST90083', 'COMP90024', 'COMP90050', 'COMP90051']
    const foundational = ['MAST90105', 'MAST90104', 'COMP90041', 'COMP90038', 'COMP20008', 'INFO90002']
    const s = await check('MC-DATASC', 'mc-datasc-foundational', [...compulsory, ...foundational, 'MAST90106', 'MAST90107'])
    expect(s).toEqual({ total: 'ok', compulsory: 'ok', capstone: 'ok', specialisation: 'ok' })
    const noCapstone = await check('MC-DATASC', 'mc-datasc-foundational', [...compulsory, ...foundational])
    expect(noCapstone.capstone).not.toBe('ok')
  })
})

describe("master's plans", () => {
  const plan = async (course: string, specialisation: string) => {
    const { generatePlan } = await import('../src/engine/generate')
    const { checkCourse } = await import('../src/engine/courseRules')
    const data = realData()
    const profile = { results: [], skills: { programming: 4 }, interests: ['ai'], goal: 'balanced' } as never
    const r = generatePlan({ data, profile, course, courseYear: 2027, specialisation, startYear: 2027, startPeriod: 'semester-1' })
    const codes = r.plan.terms.flatMap((t) => t.subjects)
    const check = checkCourse({ ...r.plan, course, courseYear: 2027, specialisation } as never, data)
    return { r, codes, data, check }
  }

  for (const [course, spec, terms] of [
    ['MC-IT-200', 'mc-it-200-artificial-intelligence', 4],
    ['MC-IT-150', 'mc-it-150-cyber-security', 3],
    ['MC-IT-100', 'mc-it-100-artificial-intelligence', 2],
    // HCI in the 100-point program from Semester 1 can't fit two semesters: ISYS90039 runs only in
    // Semester 1 after SWEN90016, COMP30019 and COMP90018 only in Semester 2 (2027 Handbook).
    ['MC-IT-100', 'mc-it-100-human-computer-interaction', 3],
    ['MC-IT-200', 'mc-it-200-no-specialisation', 4],
    ['MC-DATASC', 'mc-datasc-statistical', 4],
    ['MC-DATASC', 'mc-datasc-computational', 4],
    ['MC-SOFTENG', 'mc-softeng-no-specialisation', 6],
    ['MC-SOFTENG', 'mc-softeng-artificial-intelligence', 6],
    // The four ENGM core subjects must be in Year 3 (Handbook): planned there, six semesters.
    ['MC-SOFTENG', 'mc-softeng-business', 6],
    ['MC-SOFTENG', 'mc-softeng-cyber-security', 6],
    ['MC-SOFTENG', 'mc-softeng-distributed-computing', 6],
    ['MC-SOFTENG', 'mc-softeng-human-computer-interaction', 6],
    ['MC-DATASC', 'mc-datasc-foundational', 4],
  ] as const) {
    it(`${course} ${spec}: only course subjects, full-time length, every rule met`, async () => {
      const { r, codes, data, check } = await plan(course, spec)
      expect(codes.filter((c) => data.subjects[c]?.categories[course] === undefined)).toEqual([])
      expect(r.plan.terms.filter((t) => t.subjects.length).length).toBe(terms)
      expect(check.statuses.filter((s) => s.status !== 'ok').map((s) => `${s.ruleId}: ${s.detail}`)).toEqual([])
      // Subjects a specialisation says must be done in a course year are never earlier.
      const comp = data.components.find((c) => c.id === spec)
      const termsWith = r.plan.terms.filter((t) => t.subjects.length && t.period.startsWith('semester'))
      for (const req of comp && comp.requirements !== 'unknown' ? comp.requirements : []) {
        if (!req.year) continue
        for (const c of 'all' in req ? req.all : req.choose.from) {
          const at = termsWith.findIndex((t) => t.subjects.includes(c))
          if (at >= 0) expect(Math.floor(at / 2) + 1, `${c} in year`).toBeGreaterThanOrEqual(req.year)
        }
      }
    })
  }
})

describe('MC-SOFTENG Year 1 Group A and B', () => {
  const base = ['COMP30026', 'INFO20003', 'SWEN20003', 'SWEN30006', 'ENGR90051', 'COMP20007', 'COMP30023', 'SWEN90004', 'SWEN90006', 'SWEN90009', 'SWEN90014', 'SWEN90016', 'SWEN90007', 'SWEN90010', 'SWEN90017', 'SWEN90018']
  const electives = ['COMP90048', 'COMP90049', 'COMP90050', 'COMP90053', 'COMP90054', 'COMP90073']
  const check = async (extra: string[]) => {
    const { checkCourse } = await import('../src/engine/courseRules')
    const r = checkCourse({ course: 'MC-SOFTENG', courseYear: 2027, specialisation: 'mc-softeng-no-specialisation', completed: [...base, ...electives, ...extra], terms: [] } as never, realData())
    return Object.fromEntries(r.statuses.map((s) => [s.ruleId, s.status]))
  }
  it('a Bachelor of Science level-2 subject can be half of the 25 (Group A)', async () => {
    expect(await check(['MAST20005', 'COMP30019'])).toMatchObject({ 'group-ab': 'ok', 'group-b': 'ok' })
  })
  it('at least 12.5 must be Group B, and no more than 25 of the two', async () => {
    expect((await check(['MAST20005', 'MAST20009']))['group-b']).not.toBe('ok')
    expect((await check(['MAST20005', 'COMP30019', 'COMP30024']))['group-ab']).not.toBe('ok')
  })
})

describe('admission to a course entry program', () => {
  const status = async (code: string, course: string) => {
    const { evaluateField } = await import('../src/engine/expr')
    const data = realData()
    return evaluateField(data.subjects[code]!.prerequisites, { completed: new Set(), subjects: data.subjects, admittedCourse: course }).status
  }
  it('a note naming the 100- and 150-point entry points leaves the 200-point program out (COMP90042)', async () => {
    expect(await status('COMP90042', 'MC-IT-150')).toBe('ok')
    expect(await status('COMP90042', 'MC-IT-100')).toBe('ok')
    expect(await status('COMP90042', 'MC-IT-200')).not.toBe('ok')
  })
  it('a note naming the whole course takes every entry program (COMP90041)', async () => {
    for (const c of ['MC-IT-200', 'MC-IT-150', 'MC-IT-100']) expect(await status('COMP90041', c)).toBe('ok')
  })
})

// An option that can only be taken alongside a summer- or winter-only subject (POPH90145 needs
// POPH90144, run in July) comes after the others: a semester-only plan otherwise left it out.
describe('options that need a short-term subject first', () => {
  it('a Public Health plan for a student who likes a challenge leaves nothing out', async () => {
    const { generatePlan } = await import('../src/engine/generate')
    const data = realData()
    const profile = { results: [], skills: { statistics: 4, writing: 2, lab: 5, presentation: 3 }, interests: ['probability'], goal: 'challenge', workHours: 25 } as never
    for (const course of ['244CW-100', '244CW-200'])
      for (const startPeriod of ['semester-1', 'semester-2'] as const)
        for (const load of [50, 25]) {
          const r = generatePlan({ data, profile, course, courseYear: 2027, startYear: 2027, startPeriod, load } as never)
          expect(r.unplaced.map((u) => u.code), `${course} ${startPeriod} ${load}`).toEqual([])
        }
  }, 300000)
})

// A first-year choice holds only the subjects it chose to the first year: an option also picked
// for a later rule (FNCE90065, a foundation selective that is also an elective) may go later.
describe('an option shared by a first-year choice and a later rule', () => {
  it('a part-time International Business plan places every elective and meets the total', async () => {
    const { generatePlan } = await import('../src/engine/generate')
    const { checkCourse } = await import('../src/engine/courseRules')
    const data = realData()
    const profile = { results: [], skills: { maths: 4, programming: 3, statistics: 4, lab: 2, exams: 1, teamwork: 3, presentation: 5 }, interests: ['economics', 'finance', 'accounting'], goal: 'wam', workHours: 25 } as never
    const r = generatePlan({ data, profile, course: 'MC-IB-200', courseYear: 2027, startYear: 2027, startPeriod: 'semester-1', load: 25 } as never)
    expect(r.unplaced.map((u) => u.code)).toEqual([])
    const total = checkCourse(r.plan, data).statuses.find((x) => x.ruleId === 'total')
    expect(total?.status).toBe('ok')
  }, 300000)
})

// A graduate's earlier bachelor's can rule a master's subject out (non-allowed in the Handbook):
// a stream path with it is passed over, and a compulsory one is left to the coordinator with a note.
describe("master's plans after a bachelor's", () => {
  it('never plans a subject non-allowed with one already passed', async () => {
    const { generatePlan } = await import('../src/engine/generate')
    const { checkTerms } = await import('../src/engine/planCheck')
    const data = realData()
    const profile = { results: [], skills: {}, interests: [], goal: 'balanced' as const }
    const bcom = generatePlan({ data, profile, course: 'B-COM', courseYear: 2027, startYear: 2024, startPeriod: 'semester-1', minors: [] } as never).plan
    const results = bcom.terms.flatMap((t) => t.subjects.map((code) => ({ code, mark: 70, year: t.year, period: t.period })))
    for (const [course, startPeriod, load] of [['MC-SCIBIT', 'semester-1', 50], ['MC-SCIBIT', 'semester-1', 25], ['MC-SCIBIF-200', 'semester-2', 25]] as const) {
      const r = generatePlan({ data, profile: { ...profile, results }, course, courseYear: 2027, startYear: 2027, startPeriod, load, minors: [] } as never)
      expect(checkTerms(r.plan, data).filter((i) => i.kind === 'non-allowed'), `${course} ${load}`).toEqual([])
    }
  })
})

// A UniMelb graduate's bachelor's is prior study: it meets prerequisites and the Handbook's
// non-allowed lists, but never counts towards the master's rules or totals.
describe("a UniMelb bachelor's as prior study", () => {
  const profile = { results: [], skills: {}, interests: [], goal: 'balanced' as const }
  it('MC-IT-200 after COMP20007: COMP90038 is left out, the totals are master\'s subjects only', async () => {
    const { generatePlan } = await import('../src/engine/generate')
    const { checkCourse } = await import('../src/engine/courseRules')
    const { checkTerms } = await import('../src/engine/planCheck')
    const data = realData()
    const input = { data, profile, course: 'MC-IT-200', courseYear: 2027, specialisation: 'mc-it-200-artificial-intelligence', startYear: 2027, startPeriod: 'semester-1' }
    // Without the bachelor's, COMP90038 is planned.
    expect(generatePlan(input as never).plan.terms.flatMap((t) => t.subjects)).toContain('COMP90038')
    const r = generatePlan({ ...input, priorStudy: ['COMP20007'] } as never)
    // COMP90038 is compulsory in the specialisation: left out and explained, the coordinator decides.
    expect(r.notes.find((n) => n.key === 'compulsoryNonAllowed')?.params).toEqual({ code: 'COMP90038', other: 'COMP20007' })
    expect(checkCourse(r.plan, data).statuses.filter((s) => s.status === 'fail').map((s) => s.ruleId)).toEqual(['specialisation'])
    const codes = r.plan.terms.flatMap((t) => t.subjects)
    expect(codes).not.toContain('COMP90038')
    expect(codes).not.toContain('COMP20007')
    expect(r.plan.completed).toEqual([])
    expect(codes.reduce((sum, c) => sum + (data.subjects[c]?.points ?? 12.5), 0)).toBe(200)
    expect(codes.filter((c) => data.subjects[c]?.categories['MC-IT-200'] === undefined)).toEqual([])
    expect(checkTerms(r.plan, data).filter((i) => i.kind === 'non-allowed')).toEqual([])
    // Planned by hand anyway, the semester check says it's barred by the bachelor's subject.
    const terms = r.plan.terms.map((t, i) => (i === 0 ? { ...t, subjects: [...t.subjects, 'COMP90038'] } : t))
    expect(checkTerms({ ...r.plan, terms }, data).some((i) => i.kind === 'non-allowed' && i.params.other === 'COMP20007')).toBe(true)
  })
  it('MC-SOFTENG business after a B-SCI: no rule fails', async () => {
    const { generatePlan } = await import('../src/engine/generate')
    const { checkCourse } = await import('../src/engine/courseRules')
    const data = realData()
    const bsci = generatePlan({ data, profile, course: 'B-SCI', courseYear: 2027, startYear: 2024, startPeriod: 'semester-1', minors: [] } as never).plan
    const priorStudy = bsci.terms.flatMap((t) => t.subjects)
    const r = generatePlan({ data, profile, course: 'MC-SOFTENG', courseYear: 2027, specialisation: 'mc-softeng-business', startYear: 2027, startPeriod: 'semester-1', priorStudy } as never)
    expect(checkCourse(r.plan, data).statuses.filter((s) => s.status === 'fail').map((s) => `${s.ruleId}: ${s.detail}`)).toEqual([])
    expect(r.plan.terms.flatMap((t) => t.subjects).filter((c) => priorStudy.includes(c))).toEqual([])
  })
  it('MC-DINFENG water: Year 1 subjects passed in the bachelor\'s are noted, not failed', async () => {
    const { generatePlan } = await import('../src/engine/generate')
    const { checkCourse } = await import('../src/engine/courseRules')
    const data = realData()
    const r = generatePlan({ data, profile, course: 'MC-DINFENG', courseYear: 2027, specialisation: 'mc-dinfeng-water', startYear: 2027, startPeriod: 'semester-1', priorStudy: ['GEOM20013', 'CVEN20001'] } as never)
    const codes = r.plan.terms.flatMap((t) => t.subjects)
    expect(codes).not.toContain('GEOM20013')
    expect(codes).not.toContain('CVEN20001')
    expect(r.notes.find((n) => n.key === 'passedBefore')?.params.codes).toBe('CVEN20001, GEOM20013')
    const year1 = checkCourse(r.plan, data).statuses.find((s) => s.ruleId === 'year1')
    expect(year1?.status).not.toBe('fail')
    expect(year1?.detailKey).toBe('passedBefore')
  })
})

// A JD student who failed the Summer Term subject every Year 1 subject builds on (LAWS50023, run
// only in summer): the retake goes in the very next summer, before the next semester, and the
// subjects after it follow, rather than the retake waiting a year and leaving them out.
describe('a failed summer-only subject retaken in the next summer', () => {
  it('a Juris Doctor student a year in places everything and meets every rule', async () => {
    const { generatePlan } = await import('../src/engine/generate')
    const { checkCourse } = await import('../src/engine/courseRules')
    const data = realData()
    const base = { data, course: 'MC-JURISD', courseYear: 2027, startYear: 2027, startPeriod: 'summer', load: 50, minors: [] }
    const p = { results: [], skills: { statistics: 2, writing: 5, lab: 2, exams: 1, teamwork: 1 }, interests: ['security', 'systems'], goal: 'balanced', workHours: 35 }
    const blank = generatePlan({ ...base, profile: p } as never).plan.terms
    const upTo = blank.indexOf(blank.filter((t) => t.period.startsWith('semester'))[1]!)
    const record = blank.slice(0, upTo + 1).filter((t) => t.subjects.length)
    const results = record.flatMap((t, ti) => t.subjects.map((code, ci) => ({ code, mark: ti === 0 && ci === 0 ? 42 : 75, year: t.year, period: t.period })))
    const r = generatePlan({ ...base, profile: { ...p, results }, startYear: 2028, startPeriod: 'semester-1' } as never)
    expect(r.unplaced.map((u) => u.code)).toEqual([])
    const failed = results[0]!.code
    expect(r.plan.terms[0]).toMatchObject({ year: 2028, period: 'summer' })
    expect(r.plan.terms[0]!.subjects).toContain(failed)
    expect(checkCourse(r.plan, data).statuses.filter((s) => s.status === 'fail').map((s) => s.ruleId)).toEqual([])
  }, 300000)
})

// The Handbook puts MC-IB's IBUS90001 in the final semester of study (`last` in the course file):
// no semester with subjects comes after it, part-time or full-time.
describe('a final-semester capstone', () => {
  it('MC-IB-200 plans IBUS90001 in the final semester and meets every rule', async () => {
    const { generatePlan } = await import('../src/engine/generate')
    const { checkCourse } = await import('../src/engine/courseRules')
    const data = realData()
    const profile = { results: [], skills: { statistics: 3, writing: 3, lab: 3, exams: 3, teamwork: 3 }, interests: [], goal: 'balanced', workHours: 0 }
    for (const load of [25, 50]) {
      const r = generatePlan({ data, profile, course: 'MC-IB-200', courseYear: 2027, startYear: 2027, startPeriod: 'semester-1', load, minors: [] } as never)
      const terms = r.plan.terms.filter((t) => t.subjects.length)
      expect(terms.at(-1)!.subjects, `load ${load}`).toContain('IBUS90001')
      expect(r.unplaced.map((u) => u.code), `load ${load}`).toEqual([])
      expect(checkCourse(r.plan, data).statuses.filter((s) => s.status === 'fail').map((s) => s.ruleId), `load ${load}`).toEqual([])
    }
  }, 300000)

  it('the course check reports a semester after the capstone', async () => {
    const { checkCourse } = await import('../src/engine/courseRules')
    const terms = [
      { year: 2027, period: 'semester-1', subjects: ['IBUS90001'] },
      { year: 2027, period: 'semester-2', subjects: ['IBUS90003'] },
    ]
    const r = checkCourse({ course: 'MC-IB-200', courseYear: 2027, completed: [], terms } as never, realData())
    expect(r.statuses.find((s) => s.ruleId === 'capstone')?.detailKey).not.toBe('done')
  })
})

// The summer added before a restart (a failed Summer Term subject retaken) is for students already
// under way: a new student's plan starts in the semester they chose.
describe('a new student starts in the chosen semester', () => {
  it('a new MC-IB-200 student is not put into a summer term before starting', async () => {
    const { generatePlan } = await import('../src/engine/generate')
    const data = realData()
    for (const load of [50, 25]) {
      const r = generatePlan({ data, profile: { results: [], skills: {}, interests: [], goal: 'balanced' } as never, course: 'MC-IB-200', courseYear: 2027, startYear: 2027, startPeriod: 'semester-1', load } as never)
      const first = r.plan.terms.find((t) => t.subjects.length)!
      expect(`${first.year} ${first.period}`, `load ${load}`).toBe('2027 semester-1')
    }
  }, 300000)
})

// A listed-only master's counts only the subjects its rules list: where a prerequisite has an
// option inside the course and one outside it (ECOM90017: ECON90063 or ECON40001), the plan takes
// the listed one.
describe('a listed-only course resolves prerequisites inside its lists', () => {
  it('MC-APPECON plans no subject outside the course', async () => {
    const { generatePlan } = await import('../src/engine/generate')
    const data = realData()
    for (const startPeriod of ['semester-1', 'semester-2'] as const) {
      for (const load of [50, 25]) {
        const r = generatePlan({ data, profile: { results: [], skills: {}, interests: [], goal: 'balanced' } as never, course: 'MC-APPECON', courseYear: 2027, startYear: 2027, startPeriod, load } as never)
        const codes = r.plan.terms.flatMap((t) => t.subjects)
        expect(codes.filter((c) => data.subjects[c]?.categories['MC-APPECON'] === undefined), `${startPeriod} ${load}`).toEqual([])
        expect(r.unplaced.map((u) => u.code), `${startPeriod} ${load}`).toEqual([])
      }
    }
  }, 300000)
})

// An elective every way into which needs a subject a compulsory one bars (ECOM90017: ECON90063
// and ECON40001 are both non-allowed with ECON30020) is passed over for one that can be taken.
describe('an elective whose prerequisites a compulsory subject bars is not picked', () => {
  it('MC-APPECON from semester-2 plans no non-allowed pair', async () => {
    const { generatePlan } = await import('../src/engine/generate')
    const { checkTerms } = await import('../src/engine/planCheck')
    const data = realData()
    for (const load of [50, 25]) {
      const r = generatePlan({ data, profile: { results: [], skills: {}, interests: [], goal: 'balanced' } as never, course: 'MC-APPECON', courseYear: 2027, startYear: 2027, startPeriod: 'semester-2', load } as never)
      expect(checkTerms(r.plan, data).filter((i) => i.kind === 'non-allowed'), `load ${load}`).toEqual([])
    }
  }, 300000)
})

// A career goal's route is undergraduate preparation for a graduate course (civil engineer: MAST10006,
// MAST10007). A student already in a master's doesn't take it: it once filled MC-NURSC's last
// semester and left the Year 2 core subject NURS90059 out.
describe("a career goal adds no undergraduate route to a master's", () => {
  it('MC-NURSC with a civil-engineer goal plans only its own subjects', async () => {
    const { generatePlan } = await import('../src/engine/generate')
    const { checkCourse } = await import('../src/engine/courseRules')
    const data = realData()
    const profile = { results: [], skills: { statistics: 4, writing: 2, lab: 5, presentation: 3 }, interests: ['urban-planning'], goal: 'challenge', career: 'civil-engineer', workHours: 25 } as never
    const r = generatePlan({ data, profile, course: 'MC-NURSC', courseYear: 2027, startYear: 2027, startPeriod: 'semester-1', load: 50 } as never)
    const codes = r.plan.terms.flatMap((t) => t.subjects)
    expect(codes.filter((c) => data.subjects[c]?.categories['MC-NURSC'] === undefined)).toEqual([])
    expect(r.unplaced.map((u) => u.code)).toEqual([])
    const check = checkCourse({ ...r.plan, course: 'MC-NURSC', courseYear: 2027 } as never, data)
    expect(check.statuses.filter((s) => s.status === 'fail').map((s) => s.ruleId)).toEqual([])
  }, 300000)
})

// A subject two "choose" lists share counts where the other list can't do without it: MKTG90049
// is both a Governance, Policy and Markets specialisation subject and an elective. With
// ACCT90031, ENST90032, MKTG90049 and PPMN90056 the first list takes the three it alone can use
// (PPMN90056 included) and leaves MKTG90049 for the electives; it once took MKTG90049 there and
// left PPMN90056 counting for nothing, 12.5 points short.
describe('a subject two lists share counts for the list that needs it', () => {
  it('MC-ENV-200 Governance, Policy and Markets one year in is complete', async () => {
    const { checkCourse } = await import('../src/engine/courseRules')
    const completed = ['MULT90004', 'PPMN90056', 'MKTG90049', 'SOCI90004', 'LING90002', 'ENST90005', 'ABPL90315', 'NRMT90007']
    const terms = [
      { year: 2028, period: 'semester-1', subjects: ['PPMN90031', 'ENST90032', 'DEVT90002', 'MGMT90031'] },
      { year: 2028, period: 'semester-2', subjects: ['MULT90005', 'MKTG90009', 'MGMT90030', 'ACCT90031'] },
    ]
    const r = checkCourse({ course: 'MC-ENV-200', courseYear: 2027, specialisation: 'mc-env-200-governance-policy-and-markets', minors: [], completed, terms } as never, realData())
    expect(r.statuses.filter((s) => s.status !== 'ok').map((s) => `${s.ruleId}: ${s.detail}`)).toEqual([])
  })
})

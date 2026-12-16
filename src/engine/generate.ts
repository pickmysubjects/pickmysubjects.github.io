import { forCourse } from './forCourse'
import { creditCodes, creditPoints, isCreditCode, withAssumedDone, withCredit } from './credit'
import { offeredIn, periodsFor, termKey } from './availability'
import { capExempt, categoryOf, matches, pointRules, sumPoints, withinCaps, type PointsRule, disciplineOf, checkCourse, componentNeeds, diplomaSplit, diplomaStream, findComponent, findCourse, findDiploma, lastCodes, notLast, inDiploma, heldMajorIds, majorTitles, minorTitles, planComponentIds, sharesAllowed, withBarredBreadth, withCountsAs } from './courseRules'
import { careerGoal } from './careerGoal'
import { admits, evaluateField, isGraduateCourse, referencedSubjects, type EvalContext, type Tri } from './expr'
import type { Note, Params, Plan, PlanTerm } from './plan'
import { nextEntry, standardTerms } from './plan'
import { DIPLOMA_ONLY, HEAVY_PICK_COST, exactWam, isFail, marksForConditions, passedCodes, recommend, type Profile } from './recommend'
import { checkTerms } from './planCheck'
import { balanceTerms, fixHeavyTerms } from './relieve'
import { skillsOf, termStress, weakSkills, type StressLevel } from './termStress'
import type { ComponentLimit, ComponentReq, Course, CourseRule, Dataset, Period, ReqExpr, ReqField, Subject } from './schema'
import { PERIODS } from './schema'
import { doneBefore, isYearLong, recordedLoads, secondHalfOf, termLoad, termShare } from './yearLong'

export interface GenerateInput {
  data: Dataset
  profile: Profile
  course: string
  courseYear: number
  major?: string
  /** An optional second major: its required subjects are planned like the first's. */
  major2?: string
  specialisation?: string
  /** Minor ids: planned like a second, smaller major. */
  minors?: string[]
  /** A concurrent diploma (code) and its stream: their subjects are planned on top of the degree's. */
  diploma?: string
  diplomaStream?: string
  startYear: number
  startPeriod: Period
  /** Points a semester the student chose (part-time: 25 or 37.5); missing: the course's standard load. */
  load?: number
  /** Upper bound on terms to plan. Defaults to what the remaining points need, capped at 10. */
  /** With useShortTerms: electives may also go in summer and winter when points are short. */
  fillShortTerms?: boolean
  maxTerms?: number
  /** Options of a "choose" group to pass over while others can fill it (a retry for a shorter plan). */
  avoid?: string[]
  /**
   * No major yet, but a field in mind: the majors still in the running. The first-year subjects
   * at least half of them need are planned, so none is closed off.
   */
  keepOpen?: string[]
  /** Internal: also offer summer and winter terms, for chain subjects that would otherwise fall a semester behind. */
  useShortTerms?: boolean
  /** The student's own changes to how subjects count (faculty-approved exceptions), by subject code. */
  countsAs?: Record<string, string>
  /**
   * Subjects passed in an earlier degree (a UniMelb bachelor's, for a master's plan). They meet
   * prerequisites and the Handbook's non-allowed lists, but never count towards this course's
   * rules, totals or WAM.
   */
  priorStudy?: string[]
  /**
   * Begun semesters the student changed and keeps as they are (an emptied one included): nothing
   * more is planned in them. Their subjects come in `profile.results` as `planned`.
   */
  fixedTerms?: { year: number; period: Period }[]
}

export interface GenerateResult {
  plan: Plan
  /** Required subjects that could not be placed, with a reason. */
  unplaced: { code: string; reason: string; reasonKey: string }[]
  /** Notes about choices the generator made (localisable). */
  notes: Note[]
}

/**
 * Greedy, explainable plan builder:
 * 1. collect required subjects (compulsory + major/specialisation, choosing
 *    "pick N points from" sets by recommendation score) and their prerequisites;
 * 2. place them term by term — prerequisites must be in earlier terms, the
 *    subject must be offered, and the subject with the longest chain of
 *    dependents / fewest offerings goes first;
 * 3. fill the rest of each term with recommended electives that serve the
 *    largest unmet course-rule deficit without breaking any cap.
 */
/**
 * Builds the plan; if required subjects don't fit (often a chain of subjects
 * that each run in one semester only), tries again with up to two extra
 * semesters, as a student would take longer rather than drop the major.
 */
export function generatePlan(given: GenerateInput): GenerateResult {
  // A new student (nothing dated on the record) starts in a period the course takes new students
  // in; a student who has already started is planned on from where they are.
  const course = findCourse(given.data, given.course, given.courseYear)
  const started = given.profile.results.some((r) => r.year && r.period)
  const entry = started ? { year: given.startYear, period: given.startPeriod } : nextEntry(course, { year: given.startYear, period: given.startPeriod })
  const moved = entry.year !== given.startYear || entry.period !== given.startPeriod
  const result = generateFrom({ ...given, startYear: entry.year, startPeriod: entry.period })
  // Asked for part-time in a course offered full-time only: planned full-time, and said so.
  if (course?.fullTimeOnly && given.load !== undefined && given.load < course.standardLoad) {
    result.notes.unshift(note('fullTimeOnly', {}, 'This course is offered full-time only, so the plan is full-time.'))
  }
  // Once more on the finished plan, as the plan page judges it: steps after the builder's own pass
  // (a longer or shorter plan, trimming) can leave a semester heavy that a safe swap still fixes,
  // and the page would then offer that swap on a plan just made for the student.
  for (const { a, b, kind } of fixHeavyTerms(result.plan, given.data, given.profile)) {
    if (kind === 'swap') result.notes.push(note('balanced', { a, b }, `Swapped ${a} and ${b} between semesters to spread the load.`))
    else result.notes.push(note('lighter', { a, b }, `Took ${b} instead of ${a}, which would have made that semester heavy.`))
  }
  if (moved) result.notes.unshift(note('entryMoved', { year: entry.year, period: entry.period }, `This degree takes new students only in some semesters, so the plan starts in ${entry.period} ${entry.year}.`))
  // More points than the degree's total: surplus electives were already trimmed (buildPlan), so
  // what's left is needed by a rule or as a prerequisite. Say why, so it doesn't look like a mistake.
  // Credit stood in as subjects while planning; the plan keeps it as credit, as the student entered it.
  result.plan.completed = result.plan.completed.filter((c) => !isCreditCode(c))
  if (given.profile.credit?.length) result.plan.credit = given.profile.credit
  if (course) {
    const pointsOf = (c: string) => given.data.subjects[c]?.points ?? 12.5
    const total = [...result.plan.completed, ...result.plan.terms.flatMap((t) => t.subjects)].reduce((sum, c) => sum + pointsOf(c), 0) + creditPoints(given.profile.credit)
    const extra = total - course.totalPoints
    if (extra > 0 && result.plan.terms.some((t) => t.subjects.length)) {
      result.notes.push(note('overTotal', { points: total, extra, total: course.totalPoints }, `This plan comes to ${total} points, ${extra} over the usual ${course.totalPoints}: some subjects already done don't count towards these rules, so every planned subject is needed.`))
    }
  }
  return result
}

/**
 * The dataset as this course and student plan it (course periods, assumed and credited subjects,
 * barred breadth, counts-as, diploma credit). The same inputs give the same object back, so the
 * per-dataset caches behind the stress check and subject roles carry over between plans: each new
 * copy started them empty, and a course whose overview reaches far (MC-BIOMENG) took ~12 s a plan.
 */
const PLANNING_DATA = new WeakMap<Dataset, Map<string, Dataset>>()
function planningData(raw: GenerateInput, assumed: string[]): Dataset {
  const key = JSON.stringify([raw.course, raw.courseYear, assumed, planComponentIds(raw), raw.countsAs ?? null, raw.profile.credit ?? null, raw.diploma ?? null, raw.diplomaStream ?? null])
  let cache = PLANNING_DATA.get(raw.data)
  if (!cache) PLANNING_DATA.set(raw.data, (cache = new Map()))
  let out = cache.get(key)
  if (!out) {
    out = withDiplomaCredit(withCredit(withCountsAs(withBarredBreadth(withAssumedDone(forCourse(raw.data, raw.course), assumed), raw.course, planComponentIds(raw)), raw.course, raw.countsAs), raw.profile.credit, raw.course), raw)
    cache.set(key, out)
  }
  return out
}

function generateFrom(raw: GenerateInput): GenerateResult {
  // Periods as this course's students see them (breadth-only periods for breadth subjects).
  // A subject the student's major won't let count as breadth is never picked to fill breadth.
  // Credit from elsewhere stands in as completed subjects, so every sum and cap counts it.
  // Prior study (an earlier degree) meets prerequisites the same way.
  const assumed = [...(findCourse(raw.data, raw.course, raw.courseYear)?.assumedDone ?? []), ...planComponentIds(raw).flatMap((id) => findComponent(raw.data, id)?.assumedDone ?? []), ...(raw.priorStudy ?? [])]
  const input = { ...raw, data: planningData(raw, assumed) }
  // Unplaced subjects weigh most; then course rules the plan fails (e.g. breadth
  // squeezed out by a heavy major + specialisation).
  // A listed-only course (a coursework master's) counts nothing outside its lists: a subject from
  // elsewhere (COMP20008 for a Group B option in MC-SOFTENG) is a fault, though the check only
  // calls the total "unknown" for it.
  const listedOnly = !!findCourse(raw.data, raw.course, raw.courseYear)?.listedOnly
  const outsideCount = (r: GenerateResult) => (listedOnly ? r.plan.terms.flatMap((t) => t.subjects).filter((c) => input.data.subjects[c]?.categories[raw.course] === undefined).length : 0)
  // Two planned (or done) subjects the Handbook doesn't allow together (ECON30020 with ECON90063,
  // the prerequisite a retry brought in) make a plan worse than a failing rule: the student
  // couldn't enrol at all, while an outside prerequisite (ECON40001) only costs a subject.
  const barredPairs = (r: GenerateResult) => {
    const codes = new Set([...r.plan.completed, ...(raw.priorStudy ?? []), ...r.plan.terms.flatMap((t) => t.subjects)])
    let n = 0
    for (const c of codes) for (const x of input.data.subjects[c]?.nonAllowed ?? []) if (codes.has(typeof x === 'string' ? x : (x as { code: string }).code)) n++
    return n
  }
  const shortfall = (r: GenerateResult) =>
    r.unplaced.length * 100 + checkCourse(r.plan, input.data).statuses.filter((st) => st.status === 'fail').length + outsideCount(r) + barredPairs(r) * 10
  let result = buildPlan(input)
  if (input.maxTerms !== undefined) return result
  if (shortfall(result) === 0) return finishEarlier(input, result, shortfall)
  // Before planning longer: a chain subject that also runs in summer or winter (CHEM10004 for a
  // mid-year start) can go there and keep the degree to its usual length.
  const viaShort = buildPlan({ ...input, useShortTerms: true })
  if (shortfall(viaShort) === 0) return finishEarlier(input, viaShort, shortfall)
  // One semester more at a time, up to the usual ten, while required subjects are still left out
  // (or a course rule still fails, for at most two full-time semesters' points more): a student
  // takes longer rather than drop part of the degree.
  const base = semesters(result)
  // A subject that runs only in summer or winter is placed after the semesters are filled, so in a
  // plan without short terms whatever needs it (with it or after it) never finds a semester, however
  // long the plan runs. When short terms already did better, the longer plans keep them.
  const roomInput = shortfall(viaShort) < shortfall(result) ? { ...input, useShortTerms: true } : input
  if (roomInput !== input) result = viaShort
  // "Two extra" is two full-time semesters' worth of points: a part-timer needs more semesters for
  // the same points (B-DES at 37.5 a semester: a major's chains plus 50 breadth points need a third).
  const course0Load = findCourse(input.data, input.course, input.courseYear)
  const extraForRules = Math.ceil((2 * (course0Load?.standardLoad ?? FULL_LOAD)) / loadOf(input, course0Load))
  for (let terms = base + 1; terms <= Math.max(maxTerms(input), base + extraForRules) && shortfall(result) > 0; terms++) {
    if (terms > base + extraForRules && result.unplaced.length === 0) break
    let longer = buildPlan({ ...roomInput, maxTerms: terms })
    // Short terms only tied at the usual length (both left the same subject out) can still be what
    // a longer plan needs: a summer/winter-only subject comes before a semester subject that needs
    // it, and only with short terms in the plan does the semester after it get filled (a winter
    // capstone, then the Semester 2 subject resting on it). Tried when the plain plan doesn't help.
    if (roomInput === input && shortfall(longer) >= shortfall(result)) longer = buildPlan({ ...input, useShortTerms: true, maxTerms: terms })
    if (shortfall(longer) >= shortfall(result)) continue
    const extra = terms - base
    longer.notes.push(note('extraTerms', { n: extra }, `Planned ${extra} extra semester(s) so every required subject fits.`))
    result = longer
  }
  // A coursework master's runs two to four semesters, so a chosen option that can only go late
  // (Semester 1 only, after a prerequisite) costs a whole semester: try once more passing over the
  // chosen options that landed in the extra semesters, at the usual length.
  if (findCourse(input.data, input.course, input.courseYear)?.listedOnly && semesters(result) > base) {
    // The other way through a course requirement with several paths (COMP20003 runs only in
    // Semester 2, COMP20007 in Semester 1: a whole chain moves with it), then the chosen options
    // that landed late or didn't fit, a few rounds each: the next option may not fit either.
    const planned = new Set(result.plan.terms.flatMap((t) => t.subjects))
    const course0 = findCourse(input.data, input.course, input.courseYear)
    const pathTries: string[][] = [[]]
    for (const rule of course0?.rules ?? []) {
      if (rule.kind !== 'requirement' || rule.paths.length < 2) continue
      const taken = rule.paths.flat().flatMap((q) => ('all' in q ? q.all : [])).filter((c) => planned.has(c))
      if (taken.length) pathTries.push(taken)
    }
    const late = result.plan.terms.slice(base).flatMap((t) => t.subjects)
    const chosen = new Set(result.notes.filter((n) => n.key === 'chose').map((n) => String(n.params.code)))
    // When no way fits the usual length, the shortest complete one found is still kept: one
    // semester over beats two (MC-APPECON 2027: its electives all run in Semester 2).
    let best = result
    const keep = (p: GenerateResult): void => {
      if (shortfall(p) === 0 && semesters(p) < semesters(best)) best = p
    }
    // The same choices given a semester or more of room, short of the best length so far.
    const withRoom = (avoid: string[]): void => {
      for (let n = base + 1; n < semesters(best); n++) {
        const roomy = buildPlan({ ...input, avoid: [...(input.avoid ?? []), ...avoid], maxTerms: n })
        if (shortfall(roomy) === 0) return keep(roomy)
      }
    }
    // Lightest first: the other path alone, then also the options that landed late.
    for (const lateToo of [false, true]) for (const pathAvoid of pathTries) {
      if (!lateToo && !pathAvoid.length) continue
      const avoid = [...pathAvoid, ...(lateToo ? late.filter((c) => chosen.has(c)) : [])]
      for (let round = 0; round < 4; round++) {
        const shorter = buildPlan({ ...input, avoid: [...(input.avoid ?? []), ...avoid] })
        if (shortfall(shorter) === 0 && semesters(shorter) <= base) return finishEarlier(input, shorter, shortfall)
        withRoom(avoid)
        const stuck = shorter.unplaced.map((u) => u.code).filter((c) => !avoid.includes(c))
        if (!stuck.length) break
        const picked = new Set(shorter.notes.filter((n) => n.key === 'chose').map((n) => String(n.params.code)))
        // A required subject left out (ENGM90013, Semester 1 only) needs a chosen option out of its
        // only semester: those there that also run in no other semester make room.
        const crowding = stuck
          .filter((c) => !picked.has(c))
          .flatMap((c) => {
            const own = periodsFor(input.data.subjects[c]!, input.startYear)
            return shorter.plan.terms
              .filter((t) => own.includes(t.period))
              .flatMap((t) => t.subjects)
              .filter((x) => picked.has(x) && !avoid.includes(x) && periodsFor(input.data.subjects[x]!, input.startYear).every((p) => own.includes(p)))
          })
        const next = [...stuck.filter((c) => picked.has(c)), ...crowding]
        if (!next.length) break
        avoid.push(...next)
      }
    }
    // A chosen option that didn't land late can still hold up a chain (a Semester 1 option taken
    // after its prerequisite leaves too few points for a capstone that needs 100): leaving each
    // out once in turn.
    for (const c of chosen) {
      const other = buildPlan({ ...input, avoid: [...(input.avoid ?? []), c] })
      if (shortfall(other) === 0 && semesters(other) <= base) return finishEarlier(input, other, shortfall)
      withRoom([c])
    }
    // Two at once, when no single one does it: the first Semester 1 that has to reach a capstone's
    // 100 points can need one option out of it (ECOM90020 for ECON90075) and another whose
    // prerequisite then has no room (ECOM90017 resting on ECON90063).
    const list = [...chosen]
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const other = buildPlan({ ...input, avoid: [...(input.avoid ?? []), list[i]!, list[j]!] })
        if (shortfall(other) === 0 && semesters(other) <= base) return finishEarlier(input, other, shortfall)
        withRoom([list[i]!, list[j]!])
      }
    }
    if (best !== result) {
      const extra = semesters(best) - base
      if (extra > 0 && !best.notes.some((n) => n.key === 'extraTerms')) best.notes.push(note('extraTerms', { n: extra }, `Planned ${extra} extra semester(s) so every required subject fits.`))
      return finishEarlier(input, best, shortfall)
    }
  }
  // A longer plan whose last semester holds only a subject or two: summer/winter may still save it.
  return shortfall(result) === 0 ? finishEarlier(input, result, shortfall) : result
}

/** Most semesters a full-time plan runs to; part-time, as many more as the lighter load needs. */
const MAX_TERMS = 10
const FULL_LOAD = 50

/** Points a semester a plan is built with: the student's (part-time) choice, never above the course's standard load. */
export function chosenLoad(load: number | undefined, course: Pick<Course, 'standardLoad' | 'fullTimeOnly'> | undefined): number {
  const standard = course?.standardLoad ?? FULL_LOAD
  // A course offered full-time only is planned full-time whatever load was asked for.
  if (course?.fullTimeOnly) return standard
  return load !== undefined && load > 0 ? Math.min(load, standard) : standard
}

const loadOf = (input: GenerateInput, course: Course | undefined): number => chosenLoad(input.load, course)

function maxTerms(input: GenerateInput): number {
  const load = loadOf(input, findCourse(input.data, input.course, input.courseYear))
  return Math.ceil((MAX_TERMS * FULL_LOAD) / load)
}
/** Points a choice option gives up for each prerequisite subject it adds to the plan. */
const EXTRA_SUBJECT_COST = HEAVY_PICK_COST

function semesters(r: GenerateResult): number {
  return r.plan.terms.filter((t) => t.period === 'semester-1' || t.period === 'semester-2').length
}

/**
 * A last semester holding a summer's worth or less (a failed subject to make up, say): try one
 * semester fewer with summer and winter terms, as students do, and keep it if every rule still
 * holds. Otherwise the longer plan stands.
 */
function finishEarlier(input: GenerateInput, result: GenerateResult, shortfall: (r: GenerateResult) => number): GenerateResult {
  const main = result.plan.terms.filter((t) => t.period === 'semester-1' || t.period === 'semester-2')
  const last = main.at(-1)
  if (!last || main.length < 2) return result
  const lastPoints = termLoad(result.plan.terms, result.plan.terms.indexOf(last), input.data)
  if (lastPoints > SHORT_TERM_POINTS) return result
  const shorter = buildPlan({ ...input, maxTerms: main.length - 1, useShortTerms: true, fillShortTerms: true })
  if (shortfall(shorter) > 0 || shorter.unplaced.length) return result
  // Unused summer/winter slots are dropped; only the ones the plan fills stay.
  shorter.plan.terms = shorter.plan.terms.filter((t) => t.subjects.length > 0 || (t.period !== 'summer' && t.period !== 'winter'))
  for (const t of shorter.plan.terms.filter((x) => (x.period === 'summer' || x.period === 'winter') && x.subjects.length)) {
    shorter.notes.push(note('finishEarlier', { year: t.year, period: t.period, codes: t.subjects.join(', ') }, `${t.subjects.join(', ')} in ${t.period} ${t.year}, so the degree finishes a semester earlier.`))
  }
  return shorter
}

/**
 * The course as the generator plans it: with a diploma, the diploma's points come on top of the
 * degree's (the usual extra year; cross-credit to finish sooner is the student's call).
 */
function plannedCourse(input: GenerateInput): Course | undefined {
  const course = findCourse(input.data, input.course, input.courseYear)
  const diploma = findDiploma(input.data, input.diploma)
  if (!course || !diploma) return course
  const totalPoints = course.totalPoints + diploma.totalPoints
  // The total, and caps on a level whatever the category (the diploma's subjects count there too), grow by its points.
  const rules = course.rules.map((r) =>
    r.kind !== 'points' || r.category !== undefined ? r : r.level === undefined && r.min !== undefined ? { ...r, min: totalPoints } : r.max !== undefined ? { ...r, max: r.max + diploma.totalPoints } : r,
  )
  return { ...course, totalPoints, rules }
}

/**
 * The data as the degree's electives are chosen with a diploma: subjects planned only for the
 * diploma count towards the degree's total, not its categories, so the degree's own rules are
 * met without them (they are the diploma's, apart from any cross-credit).
 */
function diplomaOnlyAsCore(input: GenerateInput, required: Set<string>): { input: GenerateInput; moved: string[] } {
  const diploma = findDiploma(input.data, input.diploma)
  if (!diploma) return { input, moved: [] }
  const stream = diplomaStream(input.data, diploma, input.diplomaStream)
  const course = findCourse(input.data, input.course, input.courseYear)
  const named = new Set([
    ...(course?.rules ?? []).flatMap((r) => (r.kind === 'compulsory' ? r.subjects : r.kind === 'requirement' ? r.paths.flat().flatMap((q) => ('all' in q ? q.all : q.choose.from)) : [])),
    ...planComponentIds(input).flatMap((id) => componentNeeds(findComponent(input.data, id)).flatMap((q) => ('all' in q ? q.all : q.choose.from))),
  ])
  const subjects = { ...input.data.subjects }
  const moved: string[] = []
  // Only what the diploma will hold: past its total (a 112.5-point stream route in a 100-point
  // diploma), the rest stays the degree's, in its own category, as the course check counts it.
  const held = new Set(diplomaSplit({ ...input, completed: [...input.profile.results.map((r) => r.code), ...required], terms: [] } as unknown as Plan, input.data, diploma, stream).mine)
  for (const code of required) {
    const s = subjects[code]
    if (s && !named.has(code) && held.has(code) && inDiploma(input.data, diploma, stream, code)) {
      subjects[code] = { ...s, categories: { ...s.categories, [input.course]: 'core' } }
      moved.push(code)
    }
  }
  // The diploma's other subjects aren't picked to fill the degree's electives: which of them the
  // diploma counts would then shift (another stream route), leaving its prerequisites as breadth.
  const done = new Set(input.profile.results.map((r) => r.code))
  for (const [code, s] of Object.entries(subjects)) {
    if (required.has(code) || named.has(code) || !inDiploma(input.data, diploma, stream, code)) continue
    // One already passed that the diploma won't hold (it's full) stays the degree's, in its own
    // category, as the course check counts it (a spare MAST10007 is breadth).
    if (done.has(code) && !held.has(code)) continue
    subjects[code] = { ...s, categories: { ...s.categories, [input.course]: DIPLOMA_ONLY } }
  }
  return { input: { ...input, data: { ...input.data, subjects } }, moved }
}

/**
 * With a diploma, its subjects the degree gives no credit for (B-AGR and level-2 MAST) still
 * count, for the diploma: they can be planned, as prerequisites too, but never as the degree's electives.
 */
function withDiplomaCredit(data: Dataset, input: GenerateInput): Dataset {
  const diploma = findDiploma(data, input.diploma)
  if (!diploma) return data
  const stream = diplomaStream(data, diploma, input.diplomaStream)
  const subjects = { ...data.subjects }
  for (const [code, s] of Object.entries(subjects)) {
    if (s.categories[input.course] === undefined && inDiploma(data, diploma, stream, code)) subjects[code] = { ...s, categories: { ...s.categories, [input.course]: DIPLOMA_ONLY } }
  }
  return { ...data, subjects }
}

/**
 * The degree's level minimums ("75 points at level 2") don't count the diploma's own subjects,
 * as the course check counts them: each minimum grows by the points they have at that level.
 */
function withDiplomaLevels(course: Course | undefined, moved: string[], data: Dataset): Course | undefined {
  if (!course || !moved.length) return course
  const at = (level: number) => moved.reduce((sum, c) => sum + (data.subjects[c]?.level === level ? (data.subjects[c]?.points ?? 12.5) : 0), 0)
  const rules = course.rules.map((r) => (r.kind === 'points' && r.category === undefined && r.level !== undefined && r.min !== undefined ? { ...r, min: r.min + at(r.level) } : r))
  return { ...course, rules }
}

function buildPlan(given: GenerateInput): GenerateResult {
  capsYear = given.courseYear
  let course = plannedCourse(given)
  const notes: Note[] = []
  const completed = [...passedCodes(given.profile.results, given.data.subjects), ...creditCodes(given.profile.credit)]
  // Prior study is done for prerequisites and non-allowed clashes, but not in `completed`, so it
  // never counts towards this course's rules or totals.
  // A specialisation's background (MC-SCIMAT's majors) counts as done too, as the plan check and
  // the first pass above count it: else its subjects were planned again and read as duplicates.
  const done = new Set([
    ...completed,
    ...(findCourse(given.data, given.course, given.courseYear)?.assumedDone ?? []),
    ...planComponentIds(given).flatMap((id) => findComponent(given.data, id)?.assumedDone ?? []),
    ...(given.priorStudy ?? []),
  ])
  const prior = given.priorStudy?.length ? { priorStudy: given.priorStudy } : {}
  const load = loadOf(given, course)

  // needs: subjects the generator added as prerequisites for each required subject.
  const needs = new Map<string, string[]>()
  const required = collectRequired(given, done, notes, needs)
  const asCore = diplomaOnlyAsCore(given, required)
  const input = asCore.input
  course = withDiplomaLevels(course, asCore.moved, given.data)
  const { data, profile } = input
  const groupOf = coGroups(required, done, data)
  const firstSemester = new Set(
    (course?.rules ?? []).flatMap((r) => (r.kind === 'compulsory' && r.firstSemester ? r.subjects : [])),
  )
  // Subjects normally done in the first year (a foundation year): only in the first two semesters.
  // Of a first-year choice, only the subjects that meet it: an option also picked for a later rule
  // (FNCE90065, a foundation selective that is also an elective) isn't held to the first year.
  // Picks are in rule order, so the first ones from the list are the ones this rule chose.
  const chosenFor = (q: { points: number; from: string[] }) => {
    const out: string[] = []
    let have = 0
    for (const c of [...done, ...required]) {
      if (have >= q.points || !q.from.includes(c) || out.includes(c)) continue
      out.push(c)
      have += data.subjects[c]?.points ?? 12.5
    }
    return out
  }
  const firstYear = new Set(
    (course?.rules ?? []).flatMap((r) =>
      r.kind === 'compulsory' && r.firstYear ? r.subjects : r.kind === 'requirement' && r.firstYear ? r.paths.flat().flatMap((q) => ('all' in q ? q.all : chosenFor(q.choose))) : [],
    ),
  )
  const early = new Set([...firstSemester, ...firstYear])
  // Compulsory subjects of a later course year (MC-SOFTENG Year 2 and 3): the Handbook's
  // recommended order, with "some flexibility": earlier years' subjects are placed first, but a
  // later one may come early when its chain needs it (SWEN90016 before a Semester 1-only SWEN90009).
  const yearOf = new Map((course?.rules ?? []).flatMap((r) => (r.kind === 'compulsory' && r.year ? r.subjects.map((c) => [c, r.year as number] as const) : [])))
  // A specialisation's subjects that must be done in a given course year: never earlier.
  const mustYear = new Map(
    planComponentIds(input)
      .flatMap((id) => {
        const comp = findComponent(data, id)
        return comp && comp.requirements !== 'unknown' ? comp.requirements : []
      })
      .flatMap((r) => (r.year ? ('all' in r ? r.all : r.choose.from).map((c) => [c, r.year as number] as const) : [])),
  )
  for (const [c, y] of mustYear) if (!yearOf.has(c)) yearOf.set(c, y)

  const remainingPoints = Math.max(
    0,
    (course?.totalPoints ?? 300) - completed.reduce((sum, c) => sum + (data.subjects[c]?.points ?? 12.5), 0),
  )
  // Nothing left to plan (the degree is all on the record): no semesters at all.
  const nothingLeft = remainingPoints === 0 && [...required].every((c) => done.has(c))
  const termCount = input.maxTerms ?? (nothingLeft ? 0 : Math.min(maxTerms(input), Math.max(1, Math.ceil(remainingPoints / load))))
  const terms = standardTerms(input.startYear, input.startPeriod, termCount)
  if (input.useShortTerms) {
    // Winter between Semester 1 and 2, summer between Semester 2 and the next Semester 1.
    for (let i = terms.length - 1; i > 0; i--) {
      const prev = terms[i - 1] as PlanTerm
      const between: PlanTerm = prev.period === 'semester-1' ? { year: prev.year, period: 'winter', subjects: [] } : { year: prev.year + 1, period: 'summer', subjects: [] }
      terms.splice(i, 0, between)
    }
  }
  // A course that takes new students in a summer or winter term (MC-JURISD starts in Summer Term)
  // begins there, even when the student did not ask for short terms.
  if ((input.startPeriod === 'summer' || input.startPeriod === 'winter') && course?.entryPeriods?.includes(input.startPeriod) && terms.length && !(terms[0]?.year === input.startYear && terms[0]?.period === input.startPeriod)) {
    terms.unshift({ year: input.startYear, period: input.startPeriod, subjects: [] })
  }
  // The summer (or winter) just before the first semester, when nothing on the record is in it or
  // later: a required subject still to do that runs only then (a failed Summer Term subject the
  // rest of the course builds on) whose prerequisites are already met is taken there, not a year later with its dependants behind it.
  const first0 = terms[0]
  if (first0 && (first0.period === 'semester-1' || first0.period === 'semester-2')) {
    const lead: PlanTerm = { year: first0.year, period: first0.period === 'semester-1' ? 'summer' : 'winter', subjects: [] }
    const leadKey = termKey(lead.year, lead.period)
    const recordAfter = profile.results.some((r) => r.year !== undefined && r.period !== undefined && termKey(r.year, r.period) >= leadKey)
    const wanted = [...required].some((c) => {
      const s = data.subjects[c]
      return !done.has(c) && !!s && semesterless(s) && offeredIn(s, lead.year, lead.period).status === 'ok' && canTake(c, lead, new Set(completed), data, input.course, [], majorsOf(input)) !== 'fail'
    })
    // Only for a student already under way: a new student starts in the period they chose, and
    // a summer- or winter-only subject goes in a short term after it (MC-IB's IBUS90004).
    const started = profile.results.some((r) => r.year !== undefined && r.period !== undefined)
    if (started && !recordAfter && wanted) terms.unshift(lead)
  }
  const isShort = (t: PlanTerm) => t.period === 'summer' || t.period === 'winter'
  // Points already on the record in a planned semester (a part-done one the plan carries on in).
  // Enrolled points, a fail included (a year-long result half in each of its semesters).
  const recorded = recordedLoads(profile.results, data)
  const fixed = new Set((input.fixedTerms ?? []).map((t) => `${t.year}|${t.period}`))
  const preload = (t: PlanTerm) => (fixed.has(`${t.year}|${t.period}`) ? Infinity : (recorded[`${t.year}|${t.period}`] ?? 0))

  // A required subject the course closes to its students (B-SCI's INFO30005, for a major only
  // pre-2018 starters may finish) can't be planned without an error: it's left out, with why.
  const closedList = new Set(findCourse(data, input.course, input.courseYear)?.closed ?? [])
  const closedRequired = [...required].filter((c) => !done.has(c) && closedList.has(c))
  const pending = [...required].filter((c) => !done.has(c) && !closedList.has(c))
  // Areas of the major/specialisation, used to break ties between equally scored electives.
  const focus = new Set([...required].filter((c) => !firstSemester.has(c)).map((c) => data.subjects[c]?.area))
  const opens = pathwayCounter(data, input.course, input.startYear)
  const depth = dependentDepth(pending, data, needs)

  const electives = new Set<string>()
  const fill = (term: PlanTerm, termIndex: number, relaxed = false, upTo = Infinity): void => {
    if (!course) return
    const before = doneBefore(completed, terms, termIndex, data)
    let used = preload(term) + termLoad(terms, termIndex, data)
    const cap = Math.min(isShort(term) ? SHORT_TERM_POINTS : load, used + upTo)
    while (used < cap) {
      const pick = pickElective({ input, course, term, before, placed: allPlaced(), completed, room: cap - used, secondRoom: secondRoom(termIndex), focus, reserved: pending, opens, progress: (termIndex + 1) / terms.length, relaxed })
      if (!pick) break
      term.subjects.push(pick.code)
      electives.add(pick.code)
      used += termShare(data.subjects[pick.code])
      // Picked for the career goal (another subject would have come first without it): the note
      // says so, with the career's names (the reader's language picks one).
      const goal = pick.career
      const towards = goal ? `; it helps toward ${goal.career}` : ''
      notes.push(note('added', { code: pick.code, year: term.year, period: term.period, rule: pick.ruleId, ...(goal ?? {}) }, `${pick.code} added in ${term.year} ${term.period} for: ${pick.why}${towards}.`))
    }
  }
  const allPlaced = (): string[] => terms.flatMap((t) => t.subjects)
  // Room left in the Semester 2 that finishes a year-long subject started in this term (none without one).
  const secondRoom = (termIndex: number): number => {
    const i = secondHalfOf(terms, termIndex)
    return i < 0 ? 0 : load - preload(terms[i] as PlanTerm) - termLoad(terms, i, data)
  }

  // The last term each required subject can start in and still leave room for what needs it.
  const latest = latestStart(pending, needs, terms, data)
  // A first-year subject whose chain can't reach it within the first year (a Semester 2-only
  // follow-on to a Semester 1-only subject, for a mid-year start) still has to be taken: as early
  // as it can be, rather than never.
  const soonest = earliestStart(pending, needs, terms, data)
  const inFirstYear = (i: number) => terms.slice(0, i).filter((t) => !isShort(t)).length < 2
  // A first-year subject failed on the record is retaken when it next runs, usually second year:
  // the first-year (and first-semester) timing was for the first attempt.
  // So is a subject after one in its chain (SCIE10007 waits for a retaken SCIE10010).
  const retake = new Set(profile.results.filter((r) => isFail(r) && !done.has(r.code)).map((r) => r.code))
  for (let grew = true; grew; ) {
    grew = false
    for (const c of pending) {
      const pre = data.subjects[c]?.prerequisites
      const refs = [...(needs.get(c) ?? []), ...(pre && pre !== 'none' && pre !== 'unknown' ? referencedSubjects(pre) : [])]
      if (!retake.has(c) && refs.some((n) => retake.has(n))) grew = !!retake.add(c)
    }
  }
  // Semesters the record already fills (a 2024 start planned in 2026) take nothing more, so a
  // subject's soonest start is no earlier than the first term with room.
  const firstRoom = Math.max(0, terms.findIndex((t) => preload(t) < load))
  const firstYearBound = (c: string) => firstYear.has(c) && !retake.has(c) && inFirstYear(Math.max(soonest.get(c) ?? 0, firstRoom))
  // Full course years done before term i (semesters only), and the year a subject is due in.
  const yearAt = (i: number) => Math.floor(terms.slice(0, i).filter((t) => !isShort(t)).length / 2) + 1
  const dueYear = (c: string) => (firstYear.has(c) ? 1 : (yearOf.get(c) ?? Infinity))
  let now = 0
  const urgency = (c: string) => ((latest.get(c) ?? Infinity) <= now ? 1 : 0)

  terms.forEach((term, termIndex) => {
    now = termIndex
    const before = doneBefore(completed, terms, termIndex, data)
    let used = preload(term) + termLoad(terms, termIndex, data)
    // A summer or winter term only takes a required subject that can't wait for the next semester,
    // or one that never runs in a semester (waiting for a later short term gains nothing).
    const limit = isShort(term) ? SHORT_TERM_POINTS : load

    // Required subjects first. Corequisites go in together or not at all; a one-way corequisite
    // (MIIM30016 needs MIIM30011 earlier or alongside) may join once it is placed this term.
    // Corequisites, and prerequisites that may be taken at the same time (FLTV10025 with FLTV10016).
    const alongsideOf = (c: string) => [...referencedSubjects(data.subjects[c]?.corequisites ?? 'none'), ...concurrentSubjects(data.subjects[c]?.prerequisites ?? 'none')]
    const fits = (c: string, group: string[]) =>
      !before.has(c) &&
      (needs.get(c) ?? []).every((n) => before.has(n) || group.includes(n) || (term.subjects.includes(n) && alongsideOf(c).includes(n))) &&
      canTake(c, term, before, data, input.course, group, majorsOf(input)) !== 'fail' &&
      // The plan's first semester, not its first term: a leading summer/winter comes before it.
      (!firstSemester.has(c) || retake.has(c) || terms.slice(0, termIndex).every(isShort)) &&
      (!firstYearBound(c) || inFirstYear(termIndex)) &&
      (mustYear.get(c) ?? 1) <= yearAt(termIndex)
    // Again after each pass: a subject placed this term can let its one-way corequisite partner in.
    for (let placedAny = true; placedAny; ) {
      placedAny = false
      const ready = pending
        .filter((c) => !term.subjects.includes(c) && fits(c, groupOf(c)) && (!isShort(term) || urgency(c) === 1 || (!!data.subjects[c] && semesterless(data.subjects[c]!))))
        .sort((a, b) => Number(firstYear.has(b)) - Number(firstYear.has(a)) || urgency(b) - urgency(a) || Math.min(dueYear(a), yearAt(termIndex) + 1) - Math.min(dueYear(b), yearAt(termIndex) + 1) || priority(b, early, depth, data, term.year) - priority(a, early, depth, data, term.year))
      for (const code of ready) {
        if (term.subjects.includes(code)) continue
        const group = groupOf(code).filter((c) => !before.has(c) && !term.subjects.includes(c))
        if (!group.every((c) => fits(c, group))) continue
        const pts = group.reduce((sum, c) => sum + termShare(data.subjects[c]), 0)
        // A subject (or corequisites taken together) bigger than a part-time load, a 37.5-point
        // studio say, can never fit under it: it goes alone in an otherwise empty semester, as the
        // student would have to take it (up to the course's full-time load).
        const alone = used === 0 && !isShort(term) && pts <= chosenLoad(undefined, course)
        if (used + pts > limit && !alone) continue
        // A year-long subject's second half needs room in Semester 2 as well.
        const later = group.filter((c) => isYearLong(data.subjects[c])).reduce((sum, c) => sum + termShare(data.subjects[c]), 0)
        if (later > 0 && later > secondRoom(termIndex)) continue
        if (course && !group.every((c) => progressionAllows(c, course, [...before], data))) continue
        term.subjects.push(...group)
        used += pts
        placedAny = true
        // Sort again after every placement: a subject this one lets in (a one-way corequisite)
        // may be more urgent than the rest of the list and must get the room first.
        break
      }
    }

    // Then electives aimed at the most pressing unmet requirement.
    if (!isShort(term)) fill(term, termIndex)
  })
  const late = pending.filter((c) => firstYear.has(c) && !firstYearBound(c))
  if (late.length) notes.push(note('firstYearLate', { codes: late.join(', ') }, `${late.join(', ')} can't fit in your first year from this start (the subjects before them run in one semester only), so they're planned as early as they can be.`))
  // Trying to finish a semester earlier: electives also go in summer and winter, earliest first,
  // until the course total is reached.
  if (input.fillShortTerms && course) {
    const total = () => [...completed, ...allPlaced()].reduce((sum, c) => sum + (data.subjects[c]?.points ?? 12.5), 0)
    terms.forEach((t, i) => {
      // Only what's missing: a summer subject is extra study, not a place to park electives.
      if (isShort(t) && total() < course.totalPoints) fill(t, i, false, course.totalPoints - total())
    })
  }
  // Summer and winter terms nothing needed are dropped again.
  for (let i = terms.length - 1; i >= 0; i--) if (isShort(terms[i] as PlanTerm) && (terms[i] as PlanTerm).subjects.length === 0) terms.splice(i, 1)
  for (const t of terms.filter(isShort)) {
    for (const code of t.subjects) {
      notes.push(note('shortTermChain', { code, year: t.year, period: t.period }, `${code} is planned in ${t.period} ${t.year}, so the subjects after it don't fall a semester behind.`))
    }
  }

  // Greedy filling can over-serve one requirement (e.g. science) and starve
  // another (e.g. breadth); swap electives where that's safe, then top up.
  if (course) {
    repair(terms, { input, course, completed, electives, notes, focus, reserved: pending, opens })
    terms.forEach((t, i) => isShort(t) || fill(t, i))
    // Anything still short: better a full term than an empty slot kept for a minimum that can't be met.
    terms.forEach((t, i) => isShort(t) || fill(t, i, true))
  }
  // Required subjects that only run in summer or winter: give them a short term of their own.
  placeShortTerms(terms, pending, completed, data, input.course, course, notes, majorsOf(input))
  // A summer or winter subject on top of full semesters goes past the course total: drop the
  // latest electives no rule needs, so the degree isn't longer than it has to be.
  if (course) {
    const total = () => [...completed, ...allPlaced()].reduce((sum, c) => sum + (data.subjects[c]?.points ?? 12.5), 0)
    const draftOf = (): Plan => ({ course: input.course, courseYear: input.courseYear, major: input.major, major2: input.major2, specialisation: input.specialisation, minors: input.minors, diploma: input.diploma, diplomaStream: input.diplomaStream, completed, ...prior, terms })
    const failing = () => checkCourse(draftOf(), data).statuses.filter((st) => st.status === 'fail').length
    const errorCount = () => checkTerms(draftOf(), data).filter((x) => x.severity === 'error').length
    for (let i = terms.length - 1; i >= 0 && total() > course.totalPoints; i--) {
      const term = terms[i] as PlanTerm
      for (const code of [...term.subjects].reverse()) {
        const points = data.subjects[code]?.points ?? 12.5
        if (!electives.has(code) || total() - points < course.totalPoints) continue
        const before = failing()
        // Errors compared before and after, like the rules: one the plan already had (unrelated to
        // this subject) mustn't stop every surplus elective from going.
        const errorsBefore = errorCount()
        term.subjects.splice(term.subjects.indexOf(code), 1)
        if (failing() > before || errorCount() > errorsBefore) term.subjects.push(code)
        else {
          electives.delete(code)
          // Its "added in …" note would no longer be true.
          for (let n = notes.length - 1; n >= 0; n--) if (notes[n]?.key === 'added' && notes[n]?.params.code === code) notes.splice(n, 1)
        }
      }
    }
  }

  // Trimming can empty the last semesters: the degree ends with the last one that has subjects.
  // A semester holding the second half of a year-long subject has no codes of its own but isn't empty.
  while (terms.length > 1 && (terms.at(-1) as PlanTerm).subjects.length === 0 && termLoad(terms, terms.length - 1, data) === 0) terms.pop()

  // Subjects the Handbook puts in the final semester of study (`last`), before the load is spread:
  // a swap judged while one sits early can't see the rule it would break (MC-MGMTMKT-150 lost its
  // capstone selective that way). One with anything planned after it moves into the final semester, or trades places with a subject there, when that
  // keeps every prerequisite, offering and other rule as it was.
  if (course) {
    const lastSet = [...new Set([
      ...course.rules.flatMap(lastCodes),
      ...planComponentIds(input).flatMap((id) => {
        const comp = findComponent(data, id)
        return comp && comp.requirements !== 'unknown' ? comp.requirements.flatMap((r) => ('all' in r && r.last ? r.all : [])) : []
      }),
    ])]
    const draftOf = (): Plan => ({ course: input.course, courseYear: input.courseYear, major: input.major, major2: input.major2, specialisation: input.specialisation, minors: input.minors, diploma: input.diploma, diplomaStream: input.diplomaStream, completed, ...prior, terms })
    const failing = () => checkCourse(draftOf(), data).statuses.filter((st) => st.status === 'fail').length
    const errorCount = () => checkTerms(draftOf(), data).filter((x) => x.severity === 'error').length
    for (const code of notLast(lastSet, draftOf())) {
      if (isYearLong(data.subjects[code])) continue
      const from = terms.find((t) => t.subjects.includes(code)) as PlanTerm
      const end = terms.reduce((at, t, i) => (t.subjects.length ? i : at), -1)
      const to = terms[end] as PlanTerm
      const failsBefore = failing()
      const errorsBefore = errorCount()
      const earlyBefore = notLast(lastSet, draftOf()).length
      const better = () => notLast(lastSet, draftOf()).length < earlyBefore && failing() <= failsBefore && errorCount() <= errorsBefore
      // Straight into the final semester when there's room.
      from.subjects.splice(from.subjects.indexOf(code), 1)
      to.subjects.push(code)
      if (preload(to) + termLoad(terms, end, data) <= load && better()) continue
      to.subjects.pop()
      // Otherwise trade places with one of the final semester's subjects.
      let swapped = false
      for (const other of [...to.subjects]) {
        if (isYearLong(data.subjects[other])) continue
        to.subjects.splice(to.subjects.indexOf(other), 1, code)
        from.subjects.push(other)
        if (better()) {
          swapped = true
          break
        }
        from.subjects.pop()
        to.subjects.splice(to.subjects.indexOf(code), 1, other)
      }
      if (!swapped) from.subjects.push(code)
    }
    // Notes say where each subject now sits.
    for (const n of notes) {
      const where = typeof n.params.code === 'string' && 'year' in n.params ? terms.find((t) => t.subjects.includes(n.params.code as string)) : undefined
      if (!where || (n.params.year === where.year && n.params.period === where.period)) continue
      n.text = n.text.replace(`${n.params.year} ${n.params.period}`, `${where.year} ${where.period}`)
      Object.assign(n.params, { year: where.year, period: where.period })
    }
  }
  // Spread the load, so the hard subjects don't all land in one semester.
  const draft: Plan = { course: input.course, courseYear: input.courseYear, major: input.major, major2: input.major2, specialisation: input.specialisation, minors: input.minors, diploma: input.diploma, diplomaStream: input.diplomaStream, completed, ...prior, terms }
  for (const { a, b } of balanceTerms(draft, data, input.profile)) {
    notes.push(note('balanced', { a, b }, `Swapped ${a} and ${b} between semesters to spread the load.`))
  }
  // A subject swapped out for a lighter one was only one way to meet a requirement; the swap is
  // checked to keep every requirement met, so it isn't "left out" any more.
  const replaced = new Set<string>()
  const swappedTo = new Map<string, string>()
  for (const { a, b, kind } of fixHeavyTerms(draft, data, input.profile)) {
    if (kind === 'replace') {
      replaced.add(a)
      swappedTo.set(a, b)
    }
    if (kind === 'swap') notes.push(note('balanced', { a, b }, `Swapped ${a} and ${b} between semesters to spread the load.`))
    else notes.push(note('lighter', { a, b }, `Took ${b} instead of ${a}, which would have made that semester heavy.`))
  }
  // Keep "added in …" notes true to where each subject now sits, and to what replaced it.
  for (const n of notes) {
    if (n.key === 'added' && typeof n.params.code === 'string') {
      const now = swappedTo.get(n.params.code)
      if (now) {
        n.text = n.text.replace(n.params.code, now).replace(/; it helps toward .*\.$/, '.')
        n.params.code = now
        // The career goal chose the subject that was replaced, not this one.
        for (const k of Object.keys(n.params)) if (k === 'career' || k.startsWith('career_')) delete n.params[k]
      }
    }
    const where = typeof n.params.code === 'string' && 'year' in n.params ? terms.find((t) => t.subjects.includes(n.params.code as string)) : undefined
    if (!where) continue
    const was = `${n.params.year} ${n.params.period}`
    Object.assign(n.params, { year: where.year, period: where.period })
    n.text = n.text.replace(was, `${where.year} ${where.period}`)
  }
  const placed = allPlaced()
  // A subject failed on the record and planned again is a retake, not something new.
  const failedBefore = new Set(profile.results.filter((r) => isFail(r) && !done.has(r.code)).map((r) => r.code))
  for (const code of placed.filter((c) => failedBefore.has(c))) {
    const at = notes.findIndex((n) => n.key === 'prereqAdded' && n.params.code === code)
    const why = at >= 0 ? (notes[at]!.params.for as string) : undefined
    const retake = why
      ? note('retakeFor', { code, for: why }, `Retake ${code} (not passed last time): ${why} needs it.`)
      : note('retake', { code }, `Retake ${code} (not passed last time).`)
    if (at >= 0) notes.splice(at, 1, retake)
    else notes.push(retake)
  }
  // A required subject whose mark condition the record already fails ("75 in MUSI10221" with a
  // 60): it's still the way the degree goes, so it stays planned, with a warning to talk to the
  // coordinator (or retake) first.
  const marks = marksForConditions(profile.results, data)
  if (Object.keys(marks).length) {
    const wam = exactWam(profile.results, data)
    terms.forEach((t, i) => {
      const before = doneBefore(completed, terms, i, data)
      for (const code of t.subjects.filter((c) => required.has(c))) {
        const pre = data.subjects[code]?.prerequisites ?? 'none'
        const ctx = { completed: before, sameTerm: new Set([...before, ...t.subjects]), subjects: data.subjects, admittedCourse: input.course, ...majorsOf(input) }
        if (evaluateField(pre, { ...ctx, marks, wam }).status === 'fail' && evaluateField(pre, ctx).status !== 'fail') {
          notes.push(note('markUnmet', { code }, `${code} needs a mark your record doesn't reach yet; check with the coordinator before enrolling.`))
        }
      }
    })
  }

  const unplaced = [
    ...closedRequired.map((code) => ({ code, reasonKey: 'closedToCourse', reason: "it isn't open to students in this course" })),
    ...pending.filter((c) => !placed.includes(c) && !replaced.has(c)).map((code) => ({ code, ...explainUnplaced(code, data, input.startYear) })),
  ]

  const plan: Plan = {
    course: input.course,
    courseYear: input.courseYear,
    major: input.major,
    major2: input.major2,
    specialisation: input.specialisation,
    minors: input.minors,
    ...(input.diploma ? { diploma: input.diploma, diplomaStream: input.diplomaStream } : {}),
    completed,
    ...(retake.size ? { retakes: [...retake] } : {}),
    ...prior,
    terms,
  }
  return { plan, unplaced, notes }
}

/** What conditions naming a major or minor are checked against. */
type Held = Pick<EvalContext, 'majors' | 'minors'>

/** Titles of the student's major, specialisation and minors, for conditions that name them. */
function majorsOf(input: GenerateInput): Held {
  return { majors: majorTitles(input.data, heldMajorIds(input)), minors: minorTitles(input.data, input.minors) }
}

/** The majors a career goal is read against (its accreditation route, when one of them leads there). */
function goalMajors(input: GenerateInput): string[] {
  return heldMajorIds(input).filter((id): id is string => !!id)
}

function note(key: string, params: Params, text: string): Note {
  return { key, params, text }
}

function collectRequired(input: GenerateInput, done: Set<string>, notes: Note[], needs: Map<string, string[]>, avoid: ReadonlySet<string> = new Set()): Set<string> {
  const { data } = input
  const notesFrom = notes.length
  // The path chosen for each requirement with several, and the fixed subjects it brought in.
  const chosen: { key: string; fixed: string[] }[] = []
  const course = findCourse(data, input.course, input.courseYear)
  // What fills the course's own rules: subjects actually passed. Background the course or a
  // specialisation assumes (MC-SCIMAT's major) and an earlier degree meet prerequisites, as `done`
  // has them, but count towards no rule here, as the course check counts them: a route needing
  // MAST20030 isn't met by a MAST20030 only assumed, so the route without it is the one to plan.
  const passedHere = new Set(passedCodes(input.profile.results, data.subjects))
  const counts = (c: string) => done.has(c) && (passedHere.has(c) || !assumedHere.has(c))
  const assumedHere = new Set([
    ...(course?.assumedDone ?? []),
    ...planComponentIds(input).flatMap((id) => findComponent(data, id)?.assumedDone ?? []),
    ...(input.priorStudy ?? []),
  ])
  const counted = new Set([...done].filter(counts))
  const required = new Set<string>()
  // A compulsory subject (the course's, or a major's or specialisation's) the Handbook doesn't
  // allow alongside one already passed (here or in an earlier degree) can't be planned: the course
  // coordinator decides the replacement, so the student is told instead.
  const barredByDone = (c: string): boolean => {
    const other = done.has(c) ? undefined : [...done].find((d) => clashes(c, new Set([d]), new Set(), data))
    if (other && !notes.some((n) => n.key === 'compulsoryNonAllowed' && n.params.code === c)) notes.push(note('compulsoryNonAllowed', { code: c, other }, `${c} is compulsory but can't be taken with ${other}, which you've passed; ask the course coordinator what to take instead.`))
    return !!other
  }
  for (const rule of course?.rules ?? []) {
    if (rule.kind !== 'compulsory') continue
    for (const c of rule.subjects) if (!barredByDone(c)) required.add(c)
  }
  // Compulsory subjects already passed in an earlier degree can't be taken again and don't count
  // here: credit (advanced standing) or a shorter entry program is the University's call.
  const prior = new Set(input.priorStudy ?? [])
  const passedBefore = [...new Set((course?.rules ?? []).flatMap((r) => (r.kind === 'compulsory' ? r.subjects : [])).filter((c) => prior.has(c)))]
  if (passedBefore.length && !notes.some((n) => n.key === 'passedBefore')) {
    const codes = passedBefore.join(', ')
    notes.push(note('passedBefore', { codes }, `${codes} were passed in your bachelor's, so you can't take them again; ask the University about credit (advanced standing) or a shorter entry program.`))
  }

  const groups: { title: string; req: Extract<ComponentReq, { choose: unknown }>; used: Set<string>; owner?: string; limits?: (ComponentLimit & { taken: number })[]; firstYear?: boolean }[] = []
  // Each component's claimed subjects, for courses where a subject counts towards one major or minor only.
  const claimed: { id: string; used: Set<string> }[] = []
  const diploma = findDiploma(data, input.diploma)
  const stream = diploma ? diplomaStream(data, diploma, input.diplomaStream) : undefined
  for (const id of new Set([...planComponentIds(input), stream?.id])) {
    const component = findComponent(data, id)
    if (id && !component) notes.push(note('componentMissing', { id }, `${id} isn't in the dataset, so its subjects weren't added.`))
    if (component?.requirements === 'unknown') notes.push(note('componentUnknown', { title: component.title }, `${component.title}'s structure isn't curated yet.`))
    // Same allocation as the course check: a subject fills one requirement only.
    const used = new Set<string>()
    if (component) claimed.push({ id: component.id, used })
    // A major with routes follows the one the student's record points to.
    // A route that only background could fill (MC-SCIMAT's "One foundational subject" when the
    // foundational subjects are all assumed) can't be planned: the routes the plan can meet first.
    const plannable = (reqs: ComponentReq[]) =>
      reqs.every((q) =>
        'all' in q
          ? !q.all.some((c) => assumedHere.has(c) && !counted.has(c))
          : q.choose.from.filter((c) => !assumedHere.has(c) || counted.has(c)).reduce((a, c) => a + (data.subjects[c]?.points ?? 12.5), 0) >= q.choose.points,
      )
    const open = component?.routes?.filter((r) => plannable(r.requirements))
    const needs = componentNeeds(component && open?.length ? { ...component, routes: open } : component, counted)
    // The component's caps on its choices ("no more than 25 points of level-1 electives"), with
    // the route's own, shared by all its "choose" groups as the course check counts them.
    const route = component?.routes?.find((r) => r.requirements === needs)
    const limits = [...(component?.limits ?? []), ...(route?.limits ?? [])].map((l) => ({ ...l, taken: 0 }))
    for (const req of needs) {
      if ('all' in req) req.all.forEach((c) => !barredByDone(c) && (required.add(c), used.add(c)))
      else groups.push({ title: component?.title ?? id ?? '', req, used, owner: component?.id, limits })
    }
  }
  // What the components a subject can't count twice with have claimed (filled in as they go).
  /** Whether a subject can't count for both of these components (by the course, or at a level either names). */
  function apartAt(x: string, y: string, code: string): boolean {
    if (!sharesAllowed(course, x, y)) return true
    const lv = [...(findComponent(data, x)?.noShareLevels ?? []), ...(findComponent(data, y)?.noShareLevels ?? [])]
    return lv.includes(data.subjects[code]?.level ?? Number(code[4]))
  }
  function partnersOf(id: string): Pick<Set<string>, 'has'>[] {
    // Whole components the course doesn't let share, or only the levels either names (a 2027
    // specialisation's level-3 subjects can't be the major's), as the course check allocates them.
    const levels = (x: string) => findComponent(data, x)?.noShareLevels ?? []
    return claimed.flatMap((o) => {
      if (o.id === id) return []
      if (!sharesAllowed(course, id, o.id)) return [o.used]
      const lv = new Set([...levels(id), ...levels(o.id)])
      return lv.size ? [{ has: (c: string) => o.used.has(c) && lv.has(data.subjects[c]?.level ?? Number(c[4])) }] : []
    })
  }

  // Also what the required subjects' own prerequisites name, two steps down: Actuarial's
  // ACTL subjects build on MAST20004/MAST20005, the mathematics path's subjects.
  const named = new Set<string>()
  let frontier = [...required]
  for (let depth = 0; depth < 2; depth++) {
    const next: string[] = []
    for (const c of frontier) {
      const s = data.subjects[c]
      for (const r of s ? [...referencedSubjects(s.prerequisites), ...referencedSubjects(s.corequisites)] : []) if (!named.has(r)) (named.add(r), next.push(r))
    }
    frontier = next
  }

  // A diploma's chains first, so a course path whose subject they rule out isn't chosen (B-COM's
  // ECON10005 with the mathematics a diploma stream builds on).
  const ahead = new Set(required)
  if (diploma) closePrereqs(input, ahead, done, [], new Map())
  // A course requirement with several paths (B-COM's standard or mathematics quantitative path):
  // the path that shares most with what's done or already required, else the first one listed.
  for (const rule of [...(course?.rules ?? []), ...(diploma?.rules ?? [])]) {
    if (rule.kind === 'compulsory' && diploma?.rules.includes(rule)) rule.subjects.forEach((c) => required.add(c))
    if (rule.kind !== 'requirement') continue
    const codesOf = (path: ComponentReq[]) => path.flatMap((r) => ('all' in r ? r.all : r.choose.from))
    // A path with a subject that can't be taken alongside one already required is out.
    // So is one that, chosen before, clashed with what the plan went on to add.
    const usable = rule.paths.filter(
      (p, i) =>
        !avoid.has(`${rule.id}:${i}`) &&
        !(p.flatMap((r) => ('all' in r ? r.all : [])).some((c) => clashes(c, done, ahead, data))) &&
        // A retry for a shorter plan passes over this path (its subject ran only late).
        !codesOf(p).some((c) => input.avoid?.includes(c)),
    )
    const score = (path: ComponentReq[]) => {
      const codes = codesOf(path)
      return codes.filter((c) => counted.has(c) || required.has(c)).length * 10 + codes.filter((c) => named.has(c)).length
    }
    // With every path passed over, a retry's skipped subjects come back before a clash would.
    const clashFree = rule.paths.filter((p) => !p.flatMap((r) => ('all' in r ? r.all : [])).some((c) => clashes(c, done, ahead, data)))
    const path = (usable.length ? usable : clashFree.length ? clashFree : rule.paths).reduce((best, p) => (score(p) > score(best) ? p : best))
    if (rule.paths.length > 1) chosen.push({ key: `${rule.id}:${rule.paths.indexOf(path)}`, fixed: path.flatMap((r) => ('all' in r ? r.all : [])) })
    const used = new Set<string>()
    for (const req of path) {
      if ('all' in req) req.all.forEach((c) => !barredByDone(c) && (required.add(c), used.add(c)))
      else groups.push({ title: rule.description, req, used, ...(rule.firstYear ? { firstYear: true } : {}) })
    }
  }

  if (!input.major && input.keepOpen?.length) {
    const count = new Map<string, number>()
    // Each major's own required subjects with their prerequisites, as if it were chosen.
    for (const id of input.keepOpen) {
      for (const c of collectRequired({ ...input, major: id, keepOpen: undefined }, done, [], new Map())) {
        if (data.subjects[c]?.level === 1 && !done.has(c)) count.set(c, (count.get(c) ?? 0) + 1)
      }
    }
    const common = [...count].filter(([, n]) => n * 2 >= input.keepOpen!.length).map(([c]) => c).sort()
    common.forEach((c) => required.add(c))
    if (common.length) notes.push(note('keptOpen', { codes: common.join(', '), n: input.keepOpen.length }, `Planned ${common.join(', ')}, which most of the ${input.keepOpen.length} majors you're deciding between start from.`))
  }

  // A career goal's route. The major's accreditation route comes now: its subjects are planned
  // like the major's own, often filling its choices (a "one of" list: the first still running,
  // unless one is already in). A graduate course's prerequisites come after the major's subjects
  // are settled (addRoute below), so the major always comes first. A student already in a
  // graduate course is past that route: its undergraduate prerequisites are not for them.
  const goal = input.profile.career && !isGraduateCourse(input.course) ? careerGoal(data, input.profile.career, goalMajors(input)) : null
  const route = goal?.route
  const graduateRoute = !!route && route !== goal?.major?.accreditation
  const running = (c: string) => !!data.subjects[c] && data.subjects[c]!.discontinuedFrom === undefined
  /**
   * The route's subjects the plan doesn't have yet, each with what it needs first, as long as that
   * clashes with nothing planned and keeps the degree within its caps (a commerce student's level-1
   * breadth can't take four first-year science subjects for an engineering master's). What doesn't
   * fit stays in the plan page's reminder, and the degree's rules hold.
   */
  const addRoute = (withCaps: boolean): void => {
    if (!route) return
    const components = planComponentIds(input)
    for (const r of [...route.required, ...route.requiredBreadth]) {
      const all = (Array.isArray(r) ? r : [r]).filter(running)
      if (all.some((c) => done.has(c) || required.has(c))) continue
      // Not one the degree's own components rule out (ACTL20005 against a specialisation's FNCE30001,
      // which its FNCE30010 builds on): the components come first, the career route is extra.
      const coming = new Set(required)
      closePrereqs(input, coming, done, [], new Map())
      const fits = (c: string): boolean => {
        if (!withCaps || !course) return true
        const trial = new Set([...coming, c])
        closePrereqs(input, trial, done, [], new Map())
        const taken = [...done, ...coming]
        for (const x of trial) {
          if (coming.has(x) || !data.subjects[x]) continue
          if (!withinCaps(data.subjects[x]!, taken, course, data, components)) return false
          taken.push(x)
        }
        return true
      }
      const pick = all.find((c) => (coming.has(c) || !clashes(c, done, coming, data)) && fits(c))
      if (pick) required.add(pick)
    }
  }
  if (!graduateRoute) addRoute(true)

  // "Choose N points from" groups, once every fixed subject is known. Ties in
  // score go to subjects that run in the least crowded teaching period.
  // Every option is scored as if its prerequisites were met: the plan adds them (closePrereqs),
  // and an empty list here left out every option that needs something first (most of a major's).
  const score = new Map(recommend(data, input.profile, { course: input.course, eligibleWith: Object.keys(data.subjects), year: input.startYear, goalComponents: goalMajors(input) }).map((r) => [r.code, r.score]))
  // A load's points per semester: how much a first-year choice can hold in each first-year semester.
  const perSemester = Math.max(12.5, loadOf(input, course))
  // What the first year's compulsory one-semester subjects already take there (MC-GMCOM-200 part-time
  // from Semester 1: MECM90039, 25 points, fills Semester 1, so the foundation elective must be one
  // that also runs in Semester 2).
  const pointsOf = (c: string) => data.subjects[c]?.points ?? 12.5
  const onlyIn = (c: string) => {
    const x = data.subjects[c]
    const ps = x ? periodsFor(x, input.startYear).filter((p) => p === 'semester-1' || p === 'semester-2') : []
    return ps.length === 1 ? ps[0]! : null
  }
  const compulsoryFirstYear = new Map<string, number>()
  for (const r of course?.rules ?? [])
    if (r.kind === 'compulsory' && r.firstYear)
      for (const c of r.subjects) {
        const p = done.has(c) ? null : onlyIn(c)
        if (p) compulsoryFirstYear.set(p, (compulsoryFirstYear.get(p) ?? 0) + pointsOf(c))
      }
  for (const { title, req, used, owner, limits = [], firstYear } of groups) {
    // A choice that must be done in the first year is spread over that year's two semesters: three
    // Semester 1-only foundation subjects can't all fit in a part-time first year (25 a semester)
    // when the list has Semester 2 ones too (038AB-200).
    const firstYearIn = new Map<string, number>(firstYear ? compulsoryFirstYear : [])
    const oneSemester = onlyIn
    const yearFull = (c: string) => {
      const p = firstYear ? oneSemester(c) : null
      return p !== null && (firstYearIn.get(p) ?? 0) + pointsOf(c) > perSemester
    }
    // Asked here, not when the group was listed: every component's compulsory subjects are claimed by now.
    const others = owner ? partnersOf(owner) : []
    // An option another component's choice could also use, where the two can't share it, comes
    // after the rest: left to that component (Mathematical Physics leaves MAST30026 to the Pure
    // Mathematics spec), as the course check gives a contested subject to the one with no other.
    const contested = new Set(groups.flatMap((g) => (g.owner && owner && g.owner !== owner ? g.req.choose.from.filter((c) => apartAt(owner, g.owner!, c)) : [])))
    // Claimed by a component this one can't share subjects with (B-ARTS: one major or minor each).
    const taken = (c: string) => used.has(c) || others.some((o) => o.has(c))
    // Whether counting `c` keeps within the component's caps; if so, counts it against them.
    const fits = (c: string, points: number) => {
      const pools = limits.filter((l) => l.from.includes(c))
      if (pools.some((l) => l.taken + points > l.max)) return false
      pools.forEach((l) => (l.taken += points))
      return true
    }
    let have = 0
    // What the plan brings in anyway as prerequisites of what's required so far fills the choice
    // too (a diploma's level-3 picks resting on its own level-1 and level-2 electives).
    const coming = new Set(required)
    closePrereqs(input, coming, done, [], new Map())
    for (const c of req.choose.from) {
      if (have >= req.choose.points) break
      if ((counted.has(c) || (coming.has(c) && !done.has(c))) && !taken(c) && fits(c, data.subjects[c]?.points ?? 12.5)) {
        if (!done.has(c)) required.add(c)
        used.add(c)
        // A subject we have no data for counts as a standard 12.5 points, as the course check counts it.
        have += data.subjects[c]?.points ?? 12.5
      }
    }
    const crowd = periodCrowding(required, data, input.startYear)
    const busy = (c: string) => {
      const s = data.subjects[c]
      const ps = s ? periodsFor(s, input.startYear) : []
      return ps.length ? Math.min(...ps.map((p) => crowd.get(p) ?? 0)) : Infinity
    }
    // A summer- or winter-only option comes last: the plan is laid out in semesters.
    // Not running in any year we know of (ITAL30012 lists no 2026 periods) comes last of all;
    // summer- or winter-only just before it.
    const notRunning = (x: Subject) => x.offerings !== 'unknown' && Object.values(x.offerings).flat().length === 0
    // So does one whose own prerequisite or corequisite (not yet done) runs only then: POPH90145
    // (Semester 2) can be taken only with POPH90144, a July subject, so it needs a winter term too.
    const needsShort = (x: Subject) =>
      [...referencedSubjects(x.prerequisites), ...referencedSubjects(x.corequisites)].some((r) => !done.has(r) && !!data.subjects[r] && semesterless(data.subjects[r]!))
    const off = (c: string) => { const x = data.subjects[c]; return !x ? 0 : notRunning(x) ? 2 : semesterless(x) || needsShort(x) ? 1 : 0 }
    // An option the required subjects build on comes first: picking another would add it anyway.
    // An option only a by-hand condition can open ("excellent results", coordinator approval),
    // whatever else is done, comes after the ones the plan can show are open.
    const everything = new Set(Object.keys(data.subjects))
    const byHand = (c: string) => {
      const sub = data.subjects[c]
      if (!sub || sub.prerequisites === 'none' || sub.prerequisites === 'unknown') return 0
      // The final-stretch timing condition isn't by hand: the plan meets it by placing the subject late.
      const field = stripTiming(sub.prerequisites)
      return evaluateField(field, { completed: everything, subjects: data.subjects, admittedCourse: input.course, ...majorsOf(input) }).status === 'unknown' ? 1 : 0
    }
    // An option whose prerequisites would bring in three or more subjects not otherwise planned (a
    // finance elective resting on three more maths subjects) after the ones that don't.
    const addsOf = new Map<string, number>()
    const adds = (c: string) => {
      let n = addsOf.get(c)
      if (n === undefined) {
        const sub = data.subjects[c]
        n = !sub || sub.prerequisites === 'none' || sub.prerequisites === 'unknown' ? 0 : resolvePrereqs(sub.prerequisites, done, required, data, input.course, c, majorsOf(input)).filter((x) => !required.has(x)).length
        addsOf.set(c, n)
      }
      return n
    }
    // Or whose chain, all the way down, brings in four or more (one subject resting on three more):
    // a student's interest still wins over a chain of three, as over three direct prerequisites.
    const chainOf = new Map<string, number>()
    const chain = (c: string) => {
      let n = chainOf.get(c)
      if (n === undefined) {
        const withIt = new Set([...coming, c])
        closePrereqs(input, withIt, done, [], new Map())
        n = withIt.size - coming.size - (coming.has(c) ? 0 : 1)
        chainOf.set(c, n)
      }
      return n
    }
    // A coursework master's runs two to four semesters: even one subject brought in first can add
    // a semester, so any option needing something more comes after the ones that don't.
    // Any subject it brings in from outside the course's own lists counts for nothing towards it:
    // such an option comes last of all.
    const outside = (c: string) => {
      const sub = data.subjects[c]
      if (!sub || sub.prerequisites === 'none' || sub.prerequisites === 'unknown') return 0
      return resolvePrereqs(sub.prerequisites, done, required, data, input.course, c, majorsOf(input)).filter((x) => !required.has(x) && data.subjects[x]?.categories[input.course] === undefined).length
    }
    // An option every way into which needs a subject barred by a required or done one (ECOM90017
    // when the compulsory ECON30020 rules out both ECON90063 and ECON40001) can't honestly be
    // taken: it comes after every option that can.
    const comingAll = new Set([...required, ...[...required].flatMap((r) => certainNeeds(data.subjects[r]?.prerequisites))])
    const barred = (c: string) => {
      const sub = data.subjects[c]
      if (!sub || sub.prerequisites === 'none' || sub.prerequisites === 'unknown') return 0
      return resolvePrereqs(sub.prerequisites, done, required, data, input.course, c, majorsOf(input)).some((x) => !required.has(x) && clashes(x, done, comingAll, data)) ? 1 : 0
    }
    const extra = (c: string) => (course?.listedOnly ? adds(c) + 100 * outside(c) : adds(c) >= 3 ? adds(c) : adds(c) > 0 && chain(c) >= 4 ? chain(c) : 0)
    // Each subject an option brings in first takes an elective's place (and, in a full plan, can
    // push a cap over): it has to fit clearly better than an option that needs nothing more.
    const fit = (c: string) => (score.get(c) ?? -1) - EXTRA_SUBJECT_COST * adds(c)
    // Each key is pure while sorting (done and required stay put), so it is worked out once per
    // option rather than on every comparison: the comparator asked again for the same options.
    const once = (f: (c: string) => number) => {
      const seen = new Map<string, number>()
      return (c: string) => {
        let v = seen.get(c)
        if (v === undefined) seen.set(c, (v = f(c)))
        return v
      }
    }
    const [barredK, offK, byHandK, extraK, fitK] = [once(barred), once(off), once(byHand), once(extra), once(fit)]
    const order = [...req.choose.from].sort(
      (a, b) => barredK(a) - barredK(b) || offK(a) - offK(b) || Number(contested.has(a)) - Number(contested.has(b)) || byHandK(a) - byHandK(b) || Number(named.has(b)) - Number(named.has(a)) || extraK(a) - extraK(b) || fitK(b) - fitK(a) || busy(a) - busy(b),
    )
    // Options within the course's caps first (B-ARTS: 125 points from one discipline, the record
    // included); only when none is left does an option over a cap fill the choice.
    const components = planComponentIds(input)
    // A diploma's own subjects count for the diploma, not the degree: its caps don't apply.
    const dip = findDiploma(data, input.diploma)
    const dipStream = dip ? diplomaStream(data, dip, input.diplomaStream) : undefined
    const forDiploma = (c: string) => !!dip && inDiploma(data, dip, dipStream, c)
    const overCap = (c: string) => !!course && !!data.subjects[c] && !forDiploma(c) && !withinCaps(data.subjects[c]!, [...done, ...required], course, data, components)
    for (const strict of [true, false]) for (const c of order) {
      if (have >= req.choose.points) break
      if (done.has(c) || required.has(c)) continue
      if (strict && overCap(c)) continue
      if (strict && input.avoid?.includes(c)) continue
      if (strict && yearFull(c)) continue
      // Nor one bigger in a semester than the whole load: MC-CLIND's 75-point year-long clinical
      // subject is 37.5 a semester, past a part-time 25, where its 25 + 50 part-time pair fits.
      if (strict && termShare(data.subjects[c]) > loadOf(input, course)) continue
      if (!runsDuringPlan(data.subjects[c], input.startYear)) continue
      // Nor one whose prerequisites nothing that runs can meet (ACCT30001 needs ACCT20008,
      // which isn't running): it would only end up unplaced.
      if (!prereqsCanRun(c, input.startYear, data, input.course, majorsOf(input))) continue
      // Nor one closed to this course's students (B-SCI's COMP10003).
      if (closedTo(c, input.course, data, majorsOf(input))) continue
      // An option that can't be taken alongside a subject already required (COMP20003 and a
      // major's ENGR30004) leaves the other options to fill the choice.
      if (clashes(c, done, required, data)) continue
      // Nor one whose own certain prerequisites can't be taken alongside them (MAST30025 needs
      // MAST20005, which a commerce degree's ECON10005 rules out).
      if (certainNeeds(data.subjects[c]?.prerequisites, input.course).some((p) => !done.has(p) && !required.has(p) && clashes(p, done, required, data))) continue
      // Nor one past the component's cap on that kind of choice (B-MUS: 25 points of level 1).
      if (!fits(c, data.subjects[c]?.points ?? 12.5)) continue
      required.add(c)
      used.add(c)
      const sem = firstYear ? oneSemester(c) : null
      if (sem) firstYearIn.set(sem, (firstYearIn.get(sem) ?? 0) + pointsOf(c))
      have += data.subjects[c]?.points ?? 12.5
      notes.push(note('chose', { code: c, title }, `Chose ${c} for ${title} (best match among its options).`))
    }
  }

  if (graduateRoute) addRoute(true)
  closePrereqs(input, required, done, notes, needs)
  if (diploma) {
    // The diploma's points (and its level minimums) beyond what its stream and rules name: the
    // best-matching subjects of its pool, those with nothing more to take first.
    const pts = (c: string) => data.subjects[c]?.points ?? 12.5
    const mine = () => [...new Set([...required, ...done])].filter((c) => inDiploma(data, diploma, stream, c))
    const levelRules = diploma.rules.filter((r): r is Extract<CourseRule, { kind: 'points' }> => r.kind === 'points' && r.min !== undefined && r.category === undefined)
    const short = (r: { level?: number; min?: number }) => (r.min ?? 0) - mine().filter((c) => r.level === undefined || data.subjects[c]?.level === r.level).reduce((sum, c) => sum + pts(c), 0)
    // Caps on a level (Music: at most 50 points of level 1): a subject that would go over is skipped.
    const capRules = diploma.rules.filter((r): r is Extract<CourseRule, { kind: 'points' }> => r.kind === 'points' && r.max !== undefined && r.category === undefined && r.level !== undefined)
    const fits = (c: string) => capRules.every((r) => data.subjects[c]?.level !== r.level || mine().filter((x) => data.subjects[x]?.level === r.level).reduce((sum, x) => sum + pts(x), 0) + pts(c) <= r.max!)
    const pool = Object.values(data.subjects).filter((s) => s.level <= 3 && inDiploma(data, diploma, stream, s.code) && !s.campus)
    for (const rule of [...levelRules].sort((a, b) => (b.level ?? 0) - (a.level ?? 0))) {
      const order = pool
        .filter((s) => (rule.level === undefined || s.level === rule.level) && !done.has(s.code) && !required.has(s.code))
        .filter((s) => runsDuringPlan(s, input.startYear) && prereqsCanRun(s.code, input.startYear, data, input.course, majorsOf(input)) && !clashes(s.code, done, required, data) && !closedTo(s.code, input.course, data, majorsOf(input)))
        .map((s) => ({ s, adds: s.prerequisites === 'none' || s.prerequisites === 'unknown' ? 0 : resolvePrereqs(s.prerequisites, done, required, data, input.course, s.code, majorsOf(input)).filter((x) => !required.has(x) && !done.has(x)).length }))
        .sort((a, b) => a.adds - b.adds || (score.get(b.s.code) ?? -1) - (score.get(a.s.code) ?? -1) || a.s.code.localeCompare(b.s.code))
      for (const { s } of order) {
        if (short(rule) <= 0) break
        // Picks earlier in this loop (and their prerequisites) may be non-allowed with this one.
        if (required.has(s.code) || !fits(s.code) || clashes(s.code, done, required, data)) continue
        required.add(s.code)
        notes.push(note('chose', { code: s.code, title: diploma.title }, `Chose ${s.code} for ${diploma.title} (best match among its options).`))
        closePrereqs(input, required, done, notes, needs)
      }
    }
  }
  // A path's fixed subject that clashes with one the plan added later (a specialisation's
  // MAST20005 against the standard path's ECON10005): plan again without that path.
  const clash = chosen.find(({ key, fixed }) => !avoid.has(key) && fixed.some((c) => clashes(c, done, new Set([...required].filter((x) => x !== c)), data)))
  if (clash) {
    const again = collectRequired(input, done, [], new Map(), new Set([...avoid, clash.key]))
    const stillClashes = [...again].some((c) => clashes(c, done, new Set([...again].filter((x) => x !== c)), data))
    if (!stillClashes) {
      notes.splice(notesFrom)
      needs.clear()
      return collectRequired(input, done, notes, needs, new Set([...avoid, clash.key]))
    }
  }
  return required
}

/**
 * Close over prerequisites so required subjects can actually be taken. Corequisites are
 * required too, but taken in the same semester (see coGroups), so they aren't ordered first.
 */
function closePrereqs(input: GenerateInput, required: Set<string>, done: Set<string>, notes: Note[], needs: Map<string, string[]>): void {
  const { data } = input
  const queue = [...required]
  while (queue.length > 0) {
    const code = queue.pop() as string
    const s = data.subjects[code]
    // A subject already passed needs nothing more first (a failed alternative isn't retaken for it).
    if (done.has(code)) continue
    // Nothing is added for a subject the course closes: it's left out of the plan (see buildPlan).
    if (!s || data.courses.some((c) => c.code === input.course && c.closed.includes(code))) continue
    const pre = s.prerequisites !== 'none' && s.prerequisites !== 'unknown' ? resolvePrereqs(s.prerequisites, done, required, data, input.course, code, majorsOf(input)) : []
    const co = s.corequisites !== 'none' && s.corequisites !== 'unknown' ? resolvePrereqs(s.corequisites, done, required, data, input.course, code, majorsOf(input)) : []
    // A corequisite that names this subject back (VETS30016 and VETS30029) goes in the same
    // term; a one-way one ("25 points of GEOL, can be concurrent") may also come earlier.
    const mutual = (c: string) => referencedSubjects(data.subjects[c]?.corequisites ?? 'none').includes(code)
    // A prerequisite our data doesn't have can't be placed (nothing is known about when it runs):
    // it's left to the plan check, which says to check the Handbook.
    for (const need of [...pre, ...co].filter((c) => data.subjects[c])) {
      if ((pre.includes(need) || !mutual(need)) && !needs.get(code)?.includes(need)) needs.set(code, [...(needs.get(code) ?? []), need])
      if (!required.has(need) && !done.has(need)) {
        required.add(need)
        queue.push(need)
        notes.push(note('prereqAdded', { code: need, for: code }, `Added ${need} because ${code} needs it.`))
      }
    }
  }
}

/**
 * Subjects the expression relies on that aren't completed yet — already-required
 * ones included, so they can be ordered first — preferring the branch that adds
 * the fewest new subjects.
 */
/** A requirement met by school results rather than a university subject. */
// "Study score of 25 in …", "VCE Units 3 and 4 Physics or equivalent", "Excellent results in VCE Units 3/4 …".
// Not "VCE Algorithmics students may …", which is a different kind of note.
const SCHOOL_RESULT = /study score|^(?:excellent results? in )?VCE Units? 3/i

function resolvePrereqs(expr: ReqExpr, done: Set<string>, required: Set<string>, data: Dataset, course: string, forCode = '', held: Held = {}): string[] {
  if ('subject' in expr) return done.has(expr.subject) ? [] : [expr.subject]
  if ('all' in expr) return [...new Set(expr.all.flatMap((e) => resolvePrereqs(e, done, required, data, course, forCode, held)))]
  if ('any' in expr) {
    // Fewest additions wins. A subject we have no data for (often a graduate
    // alternative) costs the most; assuming a manual condition (a VCE score, a
    // competency test) is cheaper than that but dearer than a subject we can place,
    // so the plan stays on the safe side and the plan check flags the assumption.
    // The exception is a school result (a VCE study score or equivalent): that's how
    // most students meet a first-year requirement, so it is assumed before adding a
    // bridging subject like MAST10012. The plan check still asks the student to confirm.
    // A subject taught only at a far campus (Dookie) is a last resort among placeable ones, and
    // one that gives no credit in this course (another degree's first-year subject) nearly so.
    const MANUAL = 50
    const SCHOOL = 0.5
    // What the required subjects certainly need too (named outright or in an "all of"): an option
    // non-allowed with one of those clashes as surely as with a required subject (ABPL10004
    // against the ARCH10004 a landscape subject needs).
    const coming = new Set([...required, ...[...required].flatMap((r) => certainNeeds(data.subjects[r]?.prerequisites))])
    // A listed-only course (most coursework master's) counts only subjects its rules list: an option
    // outside those lists is taken only when no listed one can be met (ECON90063 over ECON40001).
    const listedOnly = !!data.courses.find((c) => c.code === course)?.listedOnly
    const outside = (c: string) => (listedOnly && !required.has(c) && data.subjects[c]?.categories[course] === undefined ? 500 : 0)
    const cost = (o: string[]) =>
      o.reduce(
        (sum, c) =>
          sum + outside(c) + (closedTo(c, course, data, held) ? 10_000 : required.has(c) ? 0 : clashes(c, done, coming, data) ? 10_000 : !data.subjects[c] || needsMissing(c, data) ? 100 : data.subjects[c]!.campus ? 40 : noCredit(data.subjects[c]!, course, data) ? 30 : semesterless(data.subjects[c]!) ? 20 : 1),
        0,
      )
    let best: string[] | null = null
    let bestCost = Infinity
    let bestShared = false
    // Of equal cost, an option another required subject also builds on serves both, and can't
    // later clash with what that one needs (BCMB20002 for both ANSC30001 and BCMB30002).
    const others = [...required].filter((r) => r !== forCode)
    const shared = (o: string[]) =>
      o.some((x) => others.some((r) => { const p = data.subjects[r]?.prerequisites; return !!p && p !== 'none' && p !== 'unknown' && referencedSubjects(p).includes(x) }))
    const firstYear = data.subjects[forCode]?.level === 1
    // What an option assumes rather than plans: manual conditions anywhere inside it.
    const assumed = (e: ReqExpr): number =>
      'manual' in e
        ? SCHOOL_RESULT.test(e.manual) ? SCHOOL : MANUAL
        : 'school' in e
          ? SCHOOL
          : 'placement' in e || 'permission' in e || 'average' in e || 'wam' in e
            ? MANUAL
            : 'all' in e
              ? e.all.reduce((sum, x) => sum + assumed(x), 0)
              : 0
    for (const e of expr.any) {
      // An option that needs admission to another course isn't open to this student at all.
      if (needsOtherAdmission(e, course)) continue
      const o = 'manual' in e ? [] : resolvePrereqs(e, done, required, data, course, forCode, held)
      // "Physics 1 needs Physics 2 or a VCE score; Physics 2 needs Physics 1 or a VCE score":
      // an option that itself needs this subject first would leave both waiting on each other.
      if (forCode && o.some((c) => needsFirst(c, forCode, data))) continue
      // For a first-year subject, waiting on another subject (even one already in the plan)
      // costs a semester, so the school result most students have wins over it.
      const c = cost(o) + assumed(e) + (firstYear ? o.length : 0)
      // Of equal cost, needing nothing first (admission to the course already meets it: COMP90042 for
      // MC-IT) beats any subject, shared or not; it never has to wait a semester.
      const free = (x: string[] | null) => x !== null && x.length === 0
      if (c < bestCost || (c === bestCost && !free(best) && (free(o) || (!bestShared && o.length > 0 && shared(o))))) [best, bestCost, bestShared] = [o, c, o.length > 0 && shared(o)]
    }
    return best ?? []
  }
  if ('points' in expr) return pickForPoints(expr.points, done, required, data, course, held, forCode)
  return [] // admission / manual can't be resolved to specific subjects
}

/**
 * Whether `code` needs `target` first, through its prerequisites or corequisites (a few steps deep).
 * Naming `target` only as a corequisite doesn't count: the two can be taken in the same semester
 * (a thesis Part 1 and its "enrol in one of these" methods subject name each other that way).
 */
function needsFirst(code: string, target: string, data: Dataset, depth = 4): boolean {
  if (depth === 0) return false
  const s = data.subjects[code]
  if (!s) return false
  const pre = referencedSubjects(s.prerequisites)
  const refs = [...pre, ...referencedSubjects(s.corequisites)]
  return pre.includes(target) || refs.some((r) => r !== code && r !== target && needsFirst(r, target, data, depth - 1))
}

/** Would adding this subject break a non-allowed pair with one already completed or required? */
function needsOtherAdmission(e: ReqExpr, course: string): boolean {
  if ('admission' in e) return !admits(course, e.admission, e.note)
  // "Admission into … Master of IT" written out: a graduate route, not one for this student.
  if ('manual' in e) return /\badmission into|\bselection of\b/i.test(e.manual) && !new RegExp(`\\b${course.replace(/-\d+$/, '')}\\b`).test(e.manual)
  // A graduate subject (COMP90038) is never an undergraduate's way in; a master's student's it is.
  if ('subject' in e) return !isGraduateCourse(course) && /^[A-Z]{4}9/.test(e.subject)
  if ('all' in e) return e.all.some((x) => needsOtherAdmission(x, course))
  if ('any' in e) return e.any.every((x) => needsOtherAdmission(x, course))
  return false
}

/**
 * A subject students of this course can't ever take: its prerequisites fail even with every
 * other subject done (e.g. "admission into the Bachelor of Biomedicine" only).
 */
const closedCache = new WeakMap<Dataset, Map<string, boolean>>()
/** Runs only in summer or winter: the planner lays out semesters, so it rarely finds a place. */
function semesterless(s: Subject): boolean {
  if (s.offerings === 'unknown') return false
  const periods = Object.values(s.offerings).flat()
  return periods.length > 0 && !periods.some((p) => p === 'semester-1' || p === 'semester-2')
}

/** Its prerequisites can only be met through a subject we have no data for (AGRI10046 needs AGRI10045). */
// Asked for every option of every choose-N list, again on each retry: once per dataset and subject
// (each answer copied all ~6,000 subject codes; an MC-SOFTENG plan took ~5 s on this alone).
const missingCache = new WeakMap<Dataset, Map<string, boolean>>()
function needsMissing(code: string, data: Dataset): boolean {
  const s = data.subjects[code]
  if (!s || s.prerequisites === 'none' || s.prerequisites === 'unknown') return false
  let cache = missingCache.get(data)
  if (!cache) missingCache.set(data, (cache = new Map()))
  let out = cache.get(code)
  if (out === undefined) {
    const known = new Set(Object.keys(data.subjects).filter((c) => c !== code))
    cache.set(code, (out = evaluateField(s.prerequisites, { completed: known, subjects: data.subjects }).status === 'fail'))
  }
  return out
}

function closedTo(code: string, course: string, data: Dataset, held: Held = {}): boolean {
  // Closed to this course's students outright (B-COM's ACCT10002).
  if (data.courses.some((c) => c.code === course && c.closed.includes(code))) return true
  const s = data.subjects[code]
  if (!s || s.prerequisites === 'none' || s.prerequisites === 'unknown') return false
  const cache = closedCache.get(data) ?? new Map<string, boolean>()
  closedCache.set(data, cache)
  const key = `${course}:${held.majors?.join('|') ?? '?'}:${held.minors?.join('|') ?? '?'}:${code}`
  if (!cache.has(key)) {
    // Everything counts as done, including prerequisites we have no file for, except subjects
    // themselves closed to this course: only a condition no subject open to the student can meet
    // (admission to another course, here or one step down) closes it. BIOM20001 rests on
    // Biomedicine-only subjects, so it is closed too.
    cache.set(key, false) // a cycle reads as open
    const open = [...Object.keys(data.subjects), ...referencedSubjects(s.prerequisites)].filter((c) => c !== code && !(referencedSubjects(s.prerequisites).includes(c) && closedTo(c, course, data, held)))
    cache.set(key, evaluateField(s.prerequisites, { completed: new Set(open), subjects: data.subjects, admittedCourse: course, ...held }).status === 'fail')
  }
  return cache.get(key) as boolean
}

/**
 * Subjects a prerequisite certainly calls for: named outright or in an "all of", never one option
 * of several. Given the course, an "any of" counts what every option open to its students needs
 * (COMP20007: COMP10002 on both routes, the other one being admission to a master's degree).
 */
function certainNeeds(p: Subject['prerequisites'] | undefined, course?: string): string[] {
  if (!p || p === 'none' || p === 'unknown') return []
  const walk = (e: ReqExpr): string[] => {
    if ('subject' in e) return [e.subject]
    if ('all' in e) return e.all.flatMap(walk)
    if ('any' in e && course !== undefined) {
      const open = e.any.filter((x) => !needsOtherAdmission(x, course))
      if (!open.length) return []
      const [first, ...rest] = open.map((x) => new Set(walk(x)))
      return [...first!].filter((c) => rest.every((r) => r.has(c)))
    }
    return []
  }
  return walk(p)
}

function clashes(code: string, done: Set<string>, required: Set<string>, data: Dataset): boolean {
  const mine = data.subjects[code]?.nonAllowed
  for (const other of [...done, ...required]) {
    if (mine && mine !== 'unknown' && mine.includes(other)) return true
    const theirs = data.subjects[other]?.nonAllowed
    if (theirs && theirs !== 'unknown' && theirs.includes(code)) return true
  }
  return false
}

/**
 * Subjects to add for an "N points of X" prerequisite: the lowest-level matching
 * subjects that run most often, until the threshold is met.
 */
let chainDepth = 0
/** The course year of the plan being built, for the caps prerequisite filling checks (set by buildPlan). */
let capsYear = Number.MAX_SAFE_INTEGER

function pickForPoints(
  req: { min: number; level?: number; area?: string; levels?: number[]; areas?: string[]; from?: string[] },
  done: Set<string>,
  required: Set<string>,
  data: Dataset,
  course: string,
  held: Held = {},
  /** The subject asking: it never counts towards its own prerequisite points. */
  forCode = '',
): string[] {
  const levels = req.levels ?? (req.level !== undefined ? [req.level] : undefined)
  const areas = req.areas ?? (req.area !== undefined ? [req.area] : undefined)
  // Points of any study, or of a level only ("200 points before this capstone", "25 points of
  // level 2"): the degree's own points get there, and the subject is placed once they have.
  // Adding subjects for it only piles up first-years.
  if (req.from === undefined && areas === undefined) return []
  const fits = (s: Subject) =>
    (req.from === undefined || req.from.includes(s.code)) &&
    (levels === undefined || levels.includes(s.level)) &&
    (areas === undefined || areas.includes(s.area))
  // What's done or already required counts first: "200 points of study" before a capstone is
  // mostly the major itself, not a pile of extra first-year subjects.
  let have = [...new Set([...done, ...required])].filter((c) => c !== forCode).reduce((sum, c) => {
    const s = data.subjects[c]
    return s && fits(s) ? sum + s.points : sum
  }, 0)
  const runs = (s: Subject) => (s.offerings === 'unknown' ? 0 : Math.max(0, ...Object.values(s.offerings).map((p) => p.length)))
  // Lowest level first, so the requirement can be met early.
  // A named list (often dozens of codes) is looked up directly rather than scanned for across
  // every subject; the sort below is a total order (codes are unique), so the result is the same.
  const pool =
    req.from !== undefined
      ? [...new Set(req.from)].flatMap((c) => (Object.hasOwn(data.subjects, c) ? [data.subjects[c]!] : []))
      : [...new Set(areas)].flatMap((a) => subjectsByArea(data).get(a) ?? [])
  const candidates = pool
    .filter(
      (s) =>
        fits(s) &&
        !done.has(s.code) &&
        !required.has(s.code) &&
        // Not a far-campus subject (Dookie), nor one that gives no credit in this course.
        runs(s) > 0 &&
        !s.campus &&
        !noCredit(s, course, data) &&
        !clashes(s.code, done, required, data) &&
        !closedTo(s.code, course, data, held),
    )
  // What a candidate brings with it, its whole chain down (CHEM20011 brings CHEM10004, which
  // brings CHEM10003).
  const chains = new Map<string, string[]>()
  const chainOf = (s: Subject): string[] => {
    const known = chains.get(s.code)
    if (known) return known
    // Only from the outermost pick: resolving a chain can ask for points again.
    if (chainDepth > 0) return []
    chainDepth++
    const pre: string[] = []
    const queue = [s.code]
    while (queue.length) {
      const x = data.subjects[queue.pop() as string]
      if (!x || x.prerequisites === 'none' || x.prerequisites === 'unknown') continue
      for (const c of resolvePrereqs(x.prerequisites, done, required, data, course, x.code, held)) {
        if (required.has(c) || done.has(c) || pre.includes(c) || c === s.code) continue
        pre.push(c)
        queue.push(c)
      }
    }
    chainDepth--
    chains.set(s.code, pre)
    return pre
  }
  // Above level 1, one that brings fewer subjects with it first (ERTH20001, open to anyone, before
  // BIOL20001 and its level-1 biology).
  const adds = (s: Subject) => (s.level > 1 ? chainOf(s).length : 0)
  candidates.sort((a, b) => a.level - b.level || adds(a) - adds(b) || runs(b) - runs(a) || a.code.localeCompare(b.code))
  const picks: string[] = []
  // Within the course's caps first (level-1 points from one area, say); over one only when
  // nothing else is left.
  // The rules of the student's own course year (B-SCI's level-1 breadth cap differs between years).
  const capCourse = findCourse(data, course, capsYear)
  // The subject and what it brings with it (BIOL20001's level-1 biology on top of a full level 1).
  const fitsCaps = (s: Subject) => {
    if (!capCourse) return true
    const pre = chainOf(s)
    const taken = [...done, ...required, ...picks, ...pulled]
    for (const c of [...pre, s.code]) {
      const x = data.subjects[c]
      if (!x || taken.includes(c)) continue
      if (!withinCaps(x, taken, capCourse, data)) return false
      taken.push(c)
    }
    pending = pre
    return true
  }
  // Prerequisites earlier picks bring with them, so the caps see them too.
  const pulled: string[] = []
  let pending: string[] = []
  for (const strict of [true, false]) {
    for (const s of candidates) {
      if (have >= req.min) break
      if (picks.includes(s.code) || (strict && !fitsCaps(s))) continue
      // Nor one non-allowed with a pick made just before it (two versions of the same subject).
      if (picks.length && clashes(s.code, done, new Set([...required, ...picks]), data)) continue
      picks.push(s.code)
      if (strict) pulled.push(...pending)
      have += s.points
    }
  }
  return picks
}

/** Subjects by area, per dataset (worked out once; read-only). */
const byAreaCache = new WeakMap<Dataset, Map<string, Subject[]>>()
function subjectsByArea(data: Dataset): Map<string, Subject[]> {
  let out = byAreaCache.get(data)
  if (!out) {
    out = new Map()
    for (const s of Object.values(data.subjects)) out.set(s.area, [...(out.get(s.area) ?? []), s])
    byAreaCache.set(data, out)
  }
  return out
}

/** Courses whose subjects carry categories, per dataset (worked out once). */
const categorisedCache = new WeakMap<Dataset, Set<string>>()
/** In a course whose subjects are categorised, one with no category there counts for nothing. */
function noCredit(s: Subject, course: string, data: Dataset): boolean {
  let courses = categorisedCache.get(data)
  if (!courses) categorisedCache.set(data, (courses = new Set(Object.values(data.subjects).flatMap((x) => Object.keys(x.categories)))))
  return s.categories[course] === undefined && courses.has(course)
}

/** False only when we know the subject doesn't run in any of the next few years. */
/** Whether some set of subjects that run (or whose timetable we don't know) meets its prerequisites. */
// Asked for many subjects on every pass: the running subjects (per dataset and start year) and each
// answer are worked out once; both depend only on the (unchanging) dataset and the arguments.
const runningCache = new WeakMap<Dataset, Map<number, string[]>>()
const canRunCache = new WeakMap<Dataset, Map<string, boolean>>()
function prereqsCanRun(code: string, startYear: number, data: Dataset, course: string, held: Held = {}): boolean {
  const s = data.subjects[code]
  if (!s || s.prerequisites === 'none' || s.prerequisites === 'unknown') return true
  let answers = canRunCache.get(data)
  if (!answers) canRunCache.set(data, (answers = new Map()))
  const key = JSON.stringify([code, startYear, course, held.majors ?? null, held.minors ?? null])
  const known = answers.get(key)
  if (known !== undefined) return known
  let byYear = runningCache.get(data)
  if (!byYear) runningCache.set(data, (byYear = new Map()))
  let base = byYear.get(startYear)
  if (!base) byYear.set(startYear, (base = Object.keys(data.subjects).filter((c) => runsDuringPlan(data.subjects[c], startYear))))
  // Same members, in the same order, as filtering every subject code and then the referenced ones.
  const running = new Set(base.filter((c) => c !== code))
  for (const c of referencedSubjects(s.prerequisites)) if (c !== code && runsDuringPlan(data.subjects[c], startYear)) running.add(c)
  const out = evaluateField(s.prerequisites, { completed: running, subjects: data.subjects, admittedCourse: course, ...held }).status !== 'fail'
  answers.set(key, out)
  return out
}

function runsDuringPlan(s: Subject | undefined, startYear: number): boolean {
  if (!s || s.offerings === 'unknown') return true
  // A year it might run counts too: "not available in 2026" says nothing about 2027.
  return [0, 1, 2, 3].some((d) => PERIODS.some((p) => offeredIn(s, startYear + d, p).status !== 'fail'))
}

/** How many required subjects can only be taken in each teaching period. */
function periodCrowding(required: Set<string>, data: Dataset, year: number): Map<Period, number> {
  const crowd = new Map<Period, number>()
  for (const c of required) {
    const s = data.subjects[c]
    const ps = s ? periodsFor(s, year) : []
    if (ps.length === 1) crowd.set(ps[0] as Period, (crowd.get(ps[0] as Period) ?? 0) + 1)
  }
  return crowd
}

/**
 * Required subjects that name each other as corequisites ("must also be enrolled in"), as groups
 * to place in the same term: VETS30016, VETS30029, VETS30030 and VETS30031 go in together.
 */
function coGroups(required: Set<string>, done: Set<string>, data: Dataset): (code: string) => string[] {
  const parent = new Map<string, string>()
  const find = (c: string): string => {
    const p = parent.get(c) ?? c
    if (p === c) return c
    const root = find(p)
    parent.set(c, root)
    return root
  }
  for (const c of required) {
    const s = data.subjects[c]
    if (!s || done.has(c)) continue
    for (const x of referencedSubjects(s.corequisites)) {
      const back = referencedSubjects(data.subjects[x]?.corequisites ?? 'none').includes(c)
      if (back && required.has(x) && !done.has(x)) parent.set(find(x), find(c))
    }
  }
  const groups = new Map<string, string[]>()
  for (const c of required) groups.set(find(c), [...(groups.get(find(c)) ?? []), c])
  return (code) => groups.get(find(code)) ?? [code]
}

function canTake(code: string, term: PlanTerm, before: Set<string>, data: Dataset, course: string, alongside: string[] = [], held: Held = {}): Tri {
  const s = data.subjects[code]
  if (!s) return 'unknown'
  if (offeredIn(s, term.year, term.period).status === 'fail') return 'fail'
  // Corequisites, and prerequisites that may be taken concurrently, may be in the same term: the
  // ones planned there count.
  const sameTerm = new Set([...before, ...term.subjects, ...alongside])
  const pre = evaluateField(s.prerequisites, { completed: before, sameTerm, subjects: data.subjects, admittedCourse: course, ...held })
  const co = evaluateField(s.corequisites, { completed: sameTerm, subjects: data.subjects, admittedCourse: course, ...held })
  if (pre.status === 'fail' || co.status === 'fail') return 'fail'
  return pre.status === 'unknown' || co.status === 'unknown' ? 'unknown' : 'ok'
}

function priority(code: string, first: Set<string>, depth: Map<string, number>, data: Dataset, year: number): number {
  const s = data.subjects[code]
  const scarcity = s ? 4 - Math.min(4, periodsFor(s, year).length) : 0
  return (first.has(code) ? 1000 : 0) + (depth.get(code) ?? 0) * 10 + scarcity * 3 - (s?.level ?? 3)
}

/** Longest chain of required subjects that depend on each subject. */
/**
 * Latest term index each subject can start in, working back from the plan's end: a subject
 * must come before everything that needs it, in a term it is offered. A chain that can't fit
 * at all gets -1, so it is urgent from the start.
 */
function latestStart(codes: string[], needs: Map<string, string[]>, terms: PlanTerm[], data: Dataset): Map<string, number> {
  const set = new Set(codes)
  const deps = new Map<string, string[]>()
  for (const c of codes) for (const p of needs.get(c) ?? []) if (set.has(p)) deps.set(p, [...(deps.get(p) ?? []), c])
  const memo = new Map<string, number>()
  const visit = (c: string, stack: Set<string>): number => {
    const known = memo.get(c)
    if (known !== undefined) return known
    if (stack.has(c)) return terms.length - 1 // guard against cyclic data
    stack.add(c)
    const limit = Math.min(terms.length, ...(deps.get(c) ?? []).map((d) => visit(d, stack)))
    stack.delete(c)
    const s = data.subjects[c]
    let i = limit - 1
    // A year-long subject is finished only after its Semester 2, which must come before what needs it.
    const finishes = (at: number) => (isYearLong(s) ? secondHalfOf(terms, at) : at)
    while (i >= 0 && s && (offeredIn(s, terms[i]!.year, terms[i]!.period).status === 'fail' || finishes(i) < 0 || finishes(i) >= limit)) i--
    memo.set(c, i)
    return i
  }
  codes.forEach((c) => visit(c, new Set()))
  return memo
}

/**
 * Earliest term index each subject could start in: after everything it needs (a year-long one
 * after its Semester 2), in a term it is offered. Terms past the end count as the plan's length.
 */
function earliestStart(codes: string[], needs: Map<string, string[]>, terms: PlanTerm[], data: Dataset): Map<string, number> {
  const set = new Set(codes)
  const memo = new Map<string, number>()
  const visit = (c: string, stack: Set<string>): number => {
    const known = memo.get(c)
    if (known !== undefined) return known
    if (stack.has(c)) return 0 // guard against cyclic data
    stack.add(c)
    const together = concurrentSubjects(data.subjects[c]?.prerequisites ?? 'none')
    const after = Math.max(-1, ...(needs.get(c) ?? []).filter((n) => set.has(n)).map((n) => {
      const at = visit(n, stack)
      if (together.includes(n)) return at - 1
      return isYearLong(data.subjects[n]) ? Math.max(at, secondHalfOf(terms, at)) : at
    }))
    stack.delete(c)
    const s = data.subjects[c]
    let i = after + 1
    while (i < terms.length && s && offeredIn(s, terms[i]!.year, terms[i]!.period).status === 'fail') i++
    memo.set(c, i)
    return i
  }
  codes.forEach((c) => visit(c, new Set()))
  return memo
}

function dependentDepth(codes: string[], data: Dataset, needs: Map<string, string[]>): Map<string, number> {
  const set = new Set(codes)
  const deps = new Map<string, string[]>()
  for (const c of codes) {
    const s = data.subjects[c]
    const refs = s ? [s.prerequisites, s.corequisites].flatMap((f) => (f !== 'none' && f !== 'unknown' ? referenced(f) : [])) : []
    for (const p of new Set([...refs, ...(needs.get(c) ?? [])])) if (set.has(p)) deps.set(p, [...(deps.get(p) ?? []), c])
  }
  const memo = new Map<string, number>()
  const visit = (c: string, stack: Set<string>): number => {
    if (memo.has(c)) return memo.get(c) as number
    if (stack.has(c)) return 0 // guard against cyclic data
    stack.add(c)
    const d = Math.max(0, ...(deps.get(c) ?? []).map((x) => 1 + visit(x, stack)))
    stack.delete(c)
    memo.set(c, d)
    return d
  }
  codes.forEach((c) => visit(c, new Set()))
  return memo
}

/** Subjects a requirement lets be taken in the same term ("may be taken concurrently"). */
function concurrentSubjects(field: Subject['prerequisites']): string[] {
  if (field === 'none' || field === 'unknown') return []
  const walk = (e: ReqExpr): string[] => ('subject' in e ? (e.concurrent ? [e.subject] : []) : 'all' in e ? e.all.flatMap(walk) : 'any' in e ? e.any.flatMap(walk) : [])
  return walk(field)
}

function referenced(expr: ReqExpr): string[] {
  if ('subject' in expr) return [expr.subject]
  if ('all' in expr) return expr.all.flatMap(referenced)
  if ('any' in expr) return expr.any.flatMap(referenced)
  return []
}

/** Most points in a summer or winter term without counting as an overload. */
const SHORT_TERM_POINTS = 25

/**
 * A required subject the semesters couldn't take but a summer or winter term can (FRST30001
 * runs only in summer, say): put it in the earliest such term where its prerequisites are done,
 * it runs, the course's progression allows it and the term has room, adding the term if needed.
 */
function placeShortTerms(terms: PlanTerm[], pending: string[], completed: string[], data: Dataset, courseCode: string, course: Course | undefined, notes: Note[], held: Held = {}): void {
  const placed = () => new Set(terms.flatMap((t) => t.subjects))
  const first = terms[0]
  const last = terms.at(-1)
  if (!first || !last) return
  for (const code of pending) {
    if (placed().has(code)) continue
    const s = data.subjects[code]
    if (!s) continue
    for (let year = first.year; year <= last.year; year++) {
      const done = (() => {
        for (const period of ['summer', 'winter'] as const) {
          const key = termKey(year, period)
          if (key < termKey(first.year, first.period) || key > termKey(last.year, last.period)) continue
          if (offeredIn(s, year, period).status !== 'ok') continue
          const existing = terms.find((t) => t.year === year && t.period === period)
          const used = (existing?.subjects ?? []).reduce((sum, c) => sum + (data.subjects[c]?.points ?? 12.5), 0)
          if (used + s.points > SHORT_TERM_POINTS) continue
          // Year-long subjects begun in this year's Semester 1 are not finished by winter.
          const running = (c: string) => period === 'winter' && isYearLong(data.subjects[c]) && terms.some((t) => t.year === year && t.period === 'semester-1' && t.subjects.includes(c))
          const before = [...completed, ...terms.filter((t) => termKey(t.year, t.period) < key).flatMap((t) => t.subjects)].filter((c) => !running(c))
          const term = existing ?? { year, period, subjects: [] }
          if (canTake(code, term, new Set(before), data, courseCode, [], held) === 'fail') continue
          if (course && !progressionAllows(code, course, before, data)) continue
          if (existing) existing.subjects.push(code)
          else {
            const at = terms.findIndex((t) => termKey(t.year, t.period) > key)
            terms.splice(at < 0 ? terms.length : at, 0, { ...term, subjects: [code] })
          }
          notes.push(note('shortTerm', { code, year, period }, `${code} runs only outside semesters, so it's planned in ${year} ${period}.`))
          return true
        }
        return false
      })()
      if (done) break
    }
  }
}

/**
 * "No more than 75 points short of degree completion" (a final project, COMP90082): the most
 * points that may still be left, this subject included, when it is taken; else undefined.
 */
export function finalStretch(s: Subject | undefined): number | undefined {
  if (!s || s.prerequisites === 'none' || s.prerequisites === 'unknown') return undefined
  const m = /no more than (\d+(?:\.\d+)?) points short of (?:degree|course) completion/i.exec(JSON.stringify(s.prerequisites))
  return m ? Number(m[1]) : undefined
}

/** The requirement without its final-stretch timing conditions (met by where the plan puts it). */
function stripTiming(field: ReqField): ReqField {
  if (field === 'none' || field === 'unknown') return field
  const walk = (e: ReqExpr): ReqExpr | null => {
    if (onlyTiming(e)) return null
    if ('all' in e) { const kept = e.all.map(walk).filter((x): x is ReqExpr => x !== null); return kept.length ? { all: kept } : null }
    if ('any' in e) { const kept = e.any.map(walk); return kept.some((x) => x === null) ? null : { any: kept as ReqExpr[] } }
    return e
  }
  return walk(field) ?? 'none'
}

/** Whether a manual condition is only that timing one, which the plan meets by placing it late. */
function onlyTiming(e: ReqExpr): boolean {
  if ('manual' in e) return /^\s*no more than \d+(?:\.\d+)? points short of (?:degree|course) completion\.?\s*$/i.test(e.manual)
  return false
}

function progressionAllows(code: string, course: Course, taken: string[], data: Dataset): boolean {
  const s = data.subjects[code]
  if (!s) return true
  const stretch = finalStretch(s)
  if (stretch !== undefined) {
    const done = taken.reduce((sum, c) => sum + (data.subjects[c]?.points ?? 12.5), 0)
    if (course.totalPoints - done > stretch) return false
  }
  for (const rule of course.rules) {
    if (rule.kind !== 'progression' || s.level !== rule.beforeLevel) continue
    const pts = taken.reduce((sum, c) => {
      const t = data.subjects[c]
      return t && t.level === rule.level ? sum + t.points : sum
    }, 0)
    if (pts < rule.minPoints) return false
  }
  return true
}

interface PickCtx {
  input: GenerateInput
  course: Course
  term: PlanTerm
  before: Set<string>
  placed: string[]
  completed: string[]
  room: number
  /** Room in the Semester 2 that would finish a year-long pick (0 when there is none). */
  secondRoom: number
  focus: Set<string | undefined>
  /** Required subjects still to place: never picked as electives, and their non-allowed partners are off limits. */
  reserved: string[]
  opens: PathwayCounter
  /** Share of the plan done by the end of this term (0–1]. */
  progress: number
  /** Final top-up: fill a term even if some other minimum can no longer be met. */
  relaxed?: boolean
}

function pickElective(ctx: PickCtx): { code: string; why: string; ruleId: string; career?: Params } | null {
  const { input, course, term } = ctx
  const data = input.data
  // Required subjects not placed yet still count: they will use their share of
  // each requirement and cap, so electives shouldn't take it first. The overall total too:
  // electives only ever fill what the required subjects leave of the degree's points, so a
  // required subject pushed to a later semester isn't crowded out by electives past the total.
  const all = [...new Set([...ctx.completed, ...ctx.placed, ...ctx.reserved])]
  // With a diploma, what the course check will give the diploma doesn't count towards the degree's
  // level minimums (a stream's level-2 French isn't the commerce degree's level 2): counted as the
  // check splits them, so the two never disagree.
  const dip = findDiploma(input.data, input.diploma)
  const forDiploma = dip
    ? new Set(diplomaSplit({ ...input, completed: ctx.completed, terms: [{ year: term.year, period: term.period, subjects: [...ctx.placed, ...ctx.reserved] }] } as Plan, data, dip, diplomaStream(data, dip, input.diplomaStream)).mine)
    : new Set<string>()
  const degreeOnly = all.filter((c) => !forDiploma.has(c))
  const deficits = pointRules(course)
    .filter((r) => r.min !== undefined)
    .map((r) => ({ rule: r, gap: (r.min as number) - sumPoints(r.level !== undefined ? degreeOnly : all, data, course.code, r) }))
    .filter((d) => d.gap > 0)
    // A requirement that has fallen behind an even pace goes first, so ones that
    // need a chain (level-1 breadth is capped, so level 2 needs a start) begin early.
    .map((d) => ({ ...d, behind: specificity(d.rule) > 0 && (d.rule.min as number) - d.gap < (d.rule.min as number) * ctx.progress }))
    .sort((a, b) => Number(b.behind) - Number(a.behind) || specificity(b.rule) - specificity(a.rule) || b.gap - a.gap)
  if (deficits.length === 0) return null

  // Year level follows the points already completed, so mid-degree students are placed correctly.
  const yearLevel = Math.min(3, Math.floor(sumPoints([...ctx.before], data, course.code, {}) / 100) + 1)
  for (const { rule, gap } of deficits) {
    // A listed-only course (a coursework master's) has no year levels to climb: any subject it lists.
    const levels: (number | undefined)[] = rule.level !== undefined ? [rule.level] : course.listedOnly ? [undefined] : [yearLevel, ...[1, 2, 3].filter((l) => l !== yearLevel)]
    for (const level of levels) {
      if (level !== undefined && level > yearLevel) continue
      // When level 1 can't cover the rest of this requirement (e.g. breadth: at most
      // 25 of its 50 points at level 1), a level-1 pick must lead on to a higher level.
      const cap = pointRules(course).find((r) => r.max !== undefined && r.level === 1 && r.category === rule.category)
      const levelOneRoom = cap ? (cap.max as number) - sumPoints(all, data, course.code, { level: 1, category: rule.category }) : Infinity
      const needsPath = level === 1 && gap > levelOneRoom
      const recs = recommend(data, input.profile, {
        course: course.code,
        ...majorsOf(input),
        goalComponents: goalMajors(input),
        category: rule.category,
        level,
        term: { year: term.year, period: term.period },
        // A specialisation's assumed background (MC-SCIMAT's major) is done too: filling the total
        // with one of its subjects plans it twice (MAST30013 for Operations Research).
        planned: [...ctx.placed, ...ctx.reserved, ...(input.priorStudy ?? []), ...(course.assumedDone ?? []), ...planComponentIds(input).flatMap((id) => findComponent(data, id)?.assumedDone ?? [])],
        eligibleWith: [...ctx.before],
      })
      const loadsUp = (c: string) => heavierWith(term.subjects, c, data, input.profile, input.course)
      const valid = (code: string): boolean => {
        const s = data.subjects[code]
        if (!s || termShare(s) > ctx.room) return false
        // A listed-only course (a coursework master's) counts nothing it doesn't name.
        if (course.listedOnly && s.categories[course.code] === undefined) return false
        if (isYearLong(s) && termShare(s) > ctx.secondRoom) return false
        if (offeredIn(s, term.year, term.period).status !== 'ok') return false
        if (!withinCaps(s, all, course, data, planComponentIds(input))) return false
        if (!ctx.relaxed && !leavesRoomForOthers(s, all, course, data)) return false
        if (!progressionAllows(s.code, course, [...ctx.before], data)) return false
        // A corequisite must already be in the plan (this term or earlier).
        const co = evaluateField(s.corequisites, { completed: new Set([...ctx.before, ...term.subjects]), subjects: data.subjects, admittedCourse: course.code, ...majorsOf(input) })
        return co.status !== 'fail'
      }
      const rank = (list: typeof recs) => rankElectives(list, ctx.focus, data, (c) => ctx.opens(c, rule.category), input.profile, needsPath, loadsUp)
      const pick = rank(recs).find((r) => valid(r.code))
      if (pick) return { code: pick.code, why: rule.description.toLowerCase(), ruleId: rule.id, career: careerDecided(pick, recs, rank, valid) }
    }
  }
  return null
}

/** The career goal's part in a suggestion's score (0 when it has none). */
function careerEffect(r: { factors?: { key: string; effect: number }[] }): number {
  return (r.factors ?? []).filter((f) => f.key === 'career').reduce((sum, f) => sum + f.effect, 0)
}

/**
 * The career goal's names when it is what chose this pick: ranked without the goal's nudge, another
 * subject would have come first. Otherwise (the pick wins anyway, or has no nudge) nothing.
 */
function careerDecided<T extends { code: string; score: number; factors?: { key: string; effect: number; params: Params }[] }>(pick: T, recs: T[], rank: (list: T[]) => T[], valid: (code: string) => boolean): Params | undefined {
  const factor = pick.factors?.find((f) => f.key === 'career')
  if (!factor || careerEffect(pick) <= 0) return undefined
  const plain = rank(recs.map((r) => (careerEffect(r) ? { ...r, score: r.score - careerEffect(r) } : r))).find((r) => valid(r.code))
  return plain && plain.code !== pick.code ? factor.params : undefined
}

/**
 * Order elective candidates: prerequisites confirmed met before ones we can't
 * confirm (not curated yet — the plan check flags those, and a sparse dataset
 * still yields a plan); then by score; on a tie, subjects in the major's own
 * areas first, so an empty profile doesn't fall back to alphabetical order;
 * then subjects that lead on to higher-level ones serving the same requirement
 * (a level-1 breadth subject with a level-2 follow-on beats a dead end, since
 * level-1 breadth is capped). Known-unmet candidates were already dropped by recommend().
 */
const STRESS_RANK: Record<StressLevel, number> = { ok: 0, heavy: 1, veryHeavy: 2 }

/** Whether adding this subject to these makes the semester heavier than it is. */
function heavierWith(subjects: string[], code: string, data: Dataset, profile: Profile, course: string): boolean {
  const before = termStress(subjects, data, profile, { course }).level
  const after = termStress([...subjects, code], data, profile, { course }).level
  return STRESS_RANK[after] > STRESS_RANK[before]
}

function rankElectives<T extends { code: string; score: number; eligibility: Tri }>(
  recs: T[],
  focus: Set<string | undefined>,
  data: Dataset,
  opens: (code: string) => number,
  profile: Profile,
  needsPath = false,
  loadsUp: (code: string) => boolean = () => false,
): T[] {
  const tier = (r: T) => (r.eligibility === 'ok' ? 0 : r.eligibility === 'unknown' ? 1 : 2)
  // A choice that would make its semester heavy gives up a few points, so a close
  // alternative wins but a clearly better fit (the student's own interest) still doesn't lose.
  const heavy = new Map<string, boolean>()
  const fit = (r: T) => {
    if (!heavy.has(r.code)) heavy.set(r.code, loadsUp(r.code))
    // Protecting a WAM: a subject that makes its semester heavier costs twice as much; out to
    // challenge themselves: half.
    const cost = HEAVY_PICK_COST * (profile.goal === 'wam' || profile.goal === 'easy' ? 2 : profile.goal === 'challenge' ? 0.5 : 1)
    return r.score - (heavy.get(r.code) ? cost : 0)
  }
  // A free choice leaning on the student's weak spot only when nothing else fits: stacked
  // with the compulsory subjects on the same skill, it's what makes a semester too much.
  const weak = weakSkills(data, profile)
  const onWeak = (r: T) => {
    const s = data.subjects[r.code]
    return s && skillsOf(s, data).some((k) => weak.has(k)) ? 1 : 0
  }
  const near = (r: T) => (focus.has(data.subjects[r.code]?.area) ? 0 : 1)
  // needsPath: a dead end would make the requirement impossible, so it's left out
  // (a later term may offer a subject that leads on).
  const path = (r: T) => (needsPath && opens(r.code) === 0 ? 1 : 0)
  return recs
    .filter((r) => tier(r) < 2 && path(r) === 0)
    .sort(
      (a, b) =>
        tier(a) - tier(b) ||
        path(a) - path(b) ||
        onWeak(a) - onWeak(b) ||
        fit(b) - fit(a) ||
        near(a) - near(b) ||
        opens(b.code) - opens(a.code),
    )
}

type PathwayCounter = (code: string, category: string | undefined) => number

/** How many higher-level subjects (optionally of one category) list this one in their prerequisites. */
function pathwayCounter(data: Dataset, course: string, startYear: number): PathwayCounter {
  const dependents = new Map<string, Subject[]>()
  for (const s of Object.values(data.subjects)) {
    if (s.prerequisites === 'none' || s.prerequisites === 'unknown') continue
    // A follow-on subject that isn't running isn't a path anywhere.
    if (!runsDuringPlan(s, startYear)) continue
    for (const c of new Set(referenced(s.prerequisites))) dependents.set(c, [...(dependents.get(c) ?? []), s])
  }
  return (code, category) => {
    const level = data.subjects[code]?.level ?? 0
    return (dependents.get(code) ?? []).filter(
      (d) => d.level > level && (category === undefined || categoryOf(d, course) === category),
    ).length
  }
}


function specificity(r: PointsRule): number {
  return (r.level !== undefined ? 1 : 0) + (r.category !== undefined ? 1 : 0)
}



/**
 * Taking a subject uses up points that another minimum might need. Only allow it
 * if every minimum it does *not* count towards can still be met in the points left.
 */
function leavesRoomForOthers(s: Subject, taken: string[], course: Course, data: Dataset): boolean {
  const left = course.totalPoints - sumPoints(taken, data, course.code, {}) - s.points
  for (const r of pointRules(course)) {
    if (r.min === undefined || matches(s, course.code, r)) continue
    const gap = r.min - sumPoints(taken, data, course.code, r)
    if (gap > left) return false
  }
  return true
}

interface RepairCtx {
  input: GenerateInput
  course: Course
  completed: string[]
  electives: Set<string>
  notes: Note[]
  focus: Set<string | undefined>
  reserved: string[]
  opens: PathwayCounter
}

/**
 * For each unmet minimum, look (latest term first) for an elective that only
 * serves requirements with slack and that no later subject depends on, and
 * swap it for a recommended subject that serves the unmet minimum.
 */
function repair(terms: PlanTerm[], ctx: RepairCtx): void {
  const { input, course, completed, electives, notes } = ctx
  const data = input.data
  for (let guard = 0; guard < 50; guard++) {
    const all = [...completed, ...terms.flatMap((t) => t.subjects)]
    const unmet = pointRules(course)
      .filter((r) => r.min !== undefined && (r.min as number) - sumPoints(all, data, course.code, r) > 0)
      .filter((r) => r.level !== undefined || r.category !== undefined) // a total shortfall is fixed by filling, not swapping
      .sort((a, b) => specificity(b) - specificity(a))
    if (unmet.length === 0 || !unmet.some((r) => trySwap(r, terms, all, ctx))) return
  }
  notes.push(note('repairStopped', {}, 'Stopped rebalancing electives after many swaps; review the plan manually.'))
}

function trySwap(r: PointsRule, terms: PlanTerm[], all: string[], ctx: RepairCtx): boolean {
  const { input, course, completed, electives, notes } = ctx
  const data = input.data
  for (let ti = terms.length - 1; ti >= 0; ti--) {
    const term = terms[ti] as PlanTerm
    for (const e of term.subjects) {
      const es = data.subjects[e]
      if (!electives.has(e) || !es || matches(es, course.code, r)) continue
      const others = all.filter((c) => c !== e)
      const laterNeedsIt =
        terms
          .slice(ti)
          .flatMap((t) => t.subjects)
          .some((c) => c !== e && dependsOn(data.subjects[c], e)) || pointsNeedIt(e, ti, terms, completed, input)
      if (laterNeedsIt) continue

      const before = [...doneBefore(completed, terms, ti, data)]
      const candidates = recommend(data, input.profile, {
        course: course.code,
        ...majorsOf(input),
        goalComponents: goalMajors(input),
        category: r.category,
        level: r.level,
        term: { year: term.year, period: term.period },
        planned: [...all, ...ctx.reserved, ...(input.priorStudy ?? [])],
        eligibleWith: before,
      })
      const rest = term.subjects.filter((c) => c !== e)
      const loadsUp = (c: string) => heavierWith(rest, c, data, input.profile, input.course)
      for (const rec of rankElectives(candidates, ctx.focus, data, (c) => ctx.opens(c, r.category), input.profile, false, loadsUp)) {
        const s = data.subjects[rec.code]
        if (!s || s.points > es.points) continue
        // Only like for like: a year-long subject would move half its points into Semester 2.
        if (isYearLong(s) !== isYearLong(es)) continue
        if (offeredIn(s, term.year, term.period).status !== 'ok') continue
        if (!withinCaps(s, others, course, data, planComponentIds(input))) continue
        if (!progressionAllows(s.code, course, before, data)) continue
        // Its corequisites must be in the plan by then, as when an elective is first picked.
        const co = evaluateField(s.corequisites, { completed: new Set([...before, ...term.subjects.filter((c) => c !== e)]), subjects: data.subjects, admittedCourse: course.code, ...majorsOf(input) })
        if (co.status === 'fail') continue
        // The swap must not break any minimum that is currently met.
        const after = [...others, s.code]
        const keepsMinimums = pointRules(course).every(
          (q) =>
            q.min === undefined ||
            sumPoints(all, data, course.code, q) < q.min ||
            sumPoints(after, data, course.code, q) >= q.min,
        )
        if (!keepsMinimums) continue
        // Taking out a level-1 subject can leave a later one without the level-1 points it needs
        // to move up a level (the course's progression rule): a swap that does that is undone.
        const stuck = () => terms.slice(ti + 1).reduce((n, t, k) => n + t.subjects.filter((c) => !progressionAllows(c, course, [...doneBefore(completed, terms, ti + 1 + k, data)], data)).length, 0)
        const stuckBefore = stuck()
        term.subjects[term.subjects.indexOf(e)] = s.code
        if (stuck() > stuckBefore) {
          term.subjects[term.subjects.indexOf(s.code)] = e
          continue
        }
        electives.delete(e)
        electives.add(s.code)
        notes.push(note('swapped', { from: e, to: s.code, year: term.year, period: term.period, rule: r.id }, `Swapped ${e} for ${s.code} in ${term.year} ${term.period} to meet: ${r.description.toLowerCase()}.`))
        return true
      }
    }
  }
  return false
}

/**
 * Would removing `code` from term `from` break a later subject's prerequisites
 * (e.g. "25 points of level-2 MAST") that hold with it? dependsOn only sees named subjects.
 */
function pointsNeedIt(code: string, from: number, terms: PlanTerm[], completed: string[], input: GenerateInput): boolean {
  const data = input.data
  for (let j = from + 1; j < terms.length; j++) {
    const before = [...doneBefore(completed, terms, j, data)]
    const without = new Set(before.filter((c) => c !== code))
    for (const c of terms[j]?.subjects ?? []) {
      const pre = data.subjects[c]?.prerequisites
      if (!pre || pre === 'none' || pre === 'unknown') continue
      const ctx = { subjects: data.subjects, admittedCourse: input.course, ...majorsOf(input) }
      const withIt = evaluateField(pre, { ...ctx, completed: new Set(before) }).status
      if (withIt !== 'fail' && evaluateField(pre, { ...ctx, completed: without }).status === 'fail') return true
    }
  }
  return false
}

function dependsOn(s: Subject | undefined, code: string): boolean {
  if (!s) return false
  const refs = (f: Subject['prerequisites']) => (f === 'none' || f === 'unknown' ? [] : referenced(f))
  return refs(s.prerequisites).includes(code) || refs(s.corequisites).includes(code)
}

function explainUnplaced(code: string, data: Dataset, year: number): { reason: string; reasonKey: string } {
  const s = data.subjects[code]
  if (!s) return { reasonKey: 'notInDataset', reason: 'not in the dataset yet' }
  if (s.offerings === 'unknown') return { reasonKey: 'offeringsUnknown', reason: 'its teaching periods are not curated yet' }
  if (periodsFor(s, year).length === 0) return { reasonKey: 'notOffered', reason: 'not offered in the planned years' }
  return { reasonKey: 'noRoom', reason: 'its prerequisites or the study load left no room before the plan ended' }
}
